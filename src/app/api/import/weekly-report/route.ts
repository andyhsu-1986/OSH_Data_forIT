import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, writeAuditLog } from "@/lib/auth-helpers";
import { serverError } from "@/lib/api-error";
import { ALL_PLANTS } from "@/lib/plants";
import { taipeiYearRange } from "@/lib/taipeiTime";
import { parseWeeklyReport, summarise, type ParsedSheet } from "@/lib/weekly-report/parse";

/** 單檔上限。實測週報約 230～270 KB，5 MB 已遠超實務所需並能限制記憶體佔用 */
const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;

  if (!authCtx.isHeadquarters) {
    return NextResponse.json(
      { success: false, error: "權限不足：週報匯入僅限總處管理員使用" },
      { status: 403 }
    );
  }

  try {
    const contentLength = Number(req.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_BYTES + 1024 * 1024) {
      return NextResponse.json({ success: false, error: "上傳內容超過上限（5 MB）" }, { status: 413 });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const plantId = String(formData.get("plantId") ?? "").trim();
    const year = Number(formData.get("year"));
    const mode = String(formData.get("mode") ?? "preview");

    if (!file) {
      return NextResponse.json({ success: false, error: "未選擇檔案" }, { status: 400 });
    }
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      return NextResponse.json(
        {
          success: false,
          error: file.name.toLowerCase().endsWith(".xls")
            ? "不支援舊版 .xls，請用 Excel 另存為 .xlsx 後再上傳"
            : "週報必須是 .xlsx 格式",
        },
        { status: 400 }
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ success: false, error: "檔案超過 5 MB" }, { status: 400 });
    }

    if (!plantId || !ALL_PLANTS.includes(plantId)) {
      return NextResponse.json(
        { success: false, error: `請先指定廠別（必須是系統的 ${ALL_PLANTS.length} 個廠區之一）` },
        { status: 400 }
      );
    }
    if (!Number.isInteger(year) || year < 2020 || year > 2100) {
      return NextResponse.json({ success: false, error: "年度不正確" }, { status: 400 });
    }

    let result;
    try {
      result = await parseWeeklyReport(await file.arrayBuffer(), plantId, year);
    } catch (parseErr: unknown) {
      const msg = parseErr instanceof Error ? parseErr.message : "週報檔案解析失敗";
      return NextResponse.json({ success: false, error: msg }, { status: 400 });
    }
    const summary = summarise(result);

    if (mode === "preview") {
      const existing = await countExisting(plantId, year);
      return NextResponse.json({
        success: true,
        data: {
          fileName: file.name,
          plantId,
          year,
          summary,
          existing,
          sheets: result.sheets.map((s) => ({
            sheetName: s.sheetName,
            form: s.form,
            total: s.rows.length,
            skipped: s.skipped.length,
            problems: s.rows
              .filter((r) => r.issues.length > 0)
              .slice(0, 20)
              .map((r) => ({ rowNumber: r.rowNumber, issues: r.issues })),
          })),
          skippedSheets: result.skippedSheets,
          unknownSheets: result.unknownSheets,
          noHeaderSheets: result.noHeaderSheets,
        },
      });
    }

    if (mode !== "commit") {
      return NextResponse.json({ success: false, error: "mode 只能是 preview 或 commit" }, { status: 400 });
    }

    const allowDuplicate = formData.get("allowDuplicate") === "yes";
    const commitOutcome = await writeRowsWithLock(
      result.sheets,
      authCtx.email,
      plantId,
      year,
      allowDuplicate
    );

    if (commitOutcome.conflict) {
      const ex = commitOutcome.existing;
      return NextResponse.json(
        {
          success: false,
          error: `${plantId} 的 ${year} 年度已有資料（安衛缺失 ${ex.hazard} 筆、承攬違規 ${ex.contractor} 筆、教育訓練 ${ex.training} 筆）。重複匯入會產生重複紀錄且無法刪除。`,
          code: "ALREADY_IMPORTED",
        },
        { status: 409 }
      );
    }

    const written = commitOutcome.written;

    void writeAuditLog({
      action: "CREATE",
      entity: "WeeklyReportImport",
      entityId: `${plantId}-${year}`,
      performedBy: authCtx.email,
      after: { fileName: file.name, plantId, year, written, blocked: summary.blocked },
      ip: req.headers.get("x-forwarded-for"),
    });

    return NextResponse.json({ success: true, data: { written, blocked: summary.blocked } });
  } catch (error: unknown) {
    return serverError("import/weekly-report/POST", error);
  }
}

async function countExisting(plantId: string, year: number) {
  const range = taipeiYearRange(year);
  const [hazard, contractor, training] = await Promise.all([
    prisma.hazardInspection.count({ where: { plantId, voidedAt: null, inspectionDate: range } }),
    prisma.contractorViolation.count({ where: { plantId, voidedAt: null, violationDate: range } }),
    prisma.safetyTrainingRecord.count({ where: { plantId, voidedAt: null, trainingDate: range } }),
  ]);
  return { hazard, contractor, training };
}

/**
 * 在同一筆交易中取得 PostgreSQL transaction-level advisory lock，
 * 先檢查同廠同年是否已有資料（防止併發雙擊 commit 造成雙倍匯入），再整批寫入。
 */
async function writeRowsWithLock(
  sheets: ParsedSheet[],
  submittedBy: string,
  plantId: string,
  year: number,
  allowDuplicate: boolean
): Promise<
  | { conflict: true; existing: { hazard: number; contractor: number; training: number } }
  | { conflict: false; written: { hazard: number; contractor: number; training: number } }
> {
  const written = { hazard: 0, contractor: 0, training: 0 };

  const buckets: Record<string, Record<string, unknown>[]> = { hazard: [], contractor: [], training: [] };
  for (const sheet of sheets) {
    for (const row of sheet.rows) {
      if (row.issues.some((i) => i.severity === "error")) continue;
      buckets[sheet.form].push({ ...row.record, submittedBy });
    }
  }

  const range = taipeiYearRange(year);
  const lockKey = `weekly-import:${plantId}:${year}`;

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

      if (!allowDuplicate) {
        const [hazard, contractor, training] = await Promise.all([
          tx.hazardInspection.count({ where: { plantId, deletedAt: null, voidedAt: null, inspectionDate: range } }),
          tx.contractorViolation.count({ where: { plantId, deletedAt: null, voidedAt: null, violationDate: range } }),
          tx.safetyTrainingRecord.count({ where: { plantId, deletedAt: null, voidedAt: null, trainingDate: range } }),
        ]);
        if (hazard + contractor + training > 0) {
          return { conflict: true as const, existing: { hazard, contractor, training } };
        }
      }

      if (buckets.hazard.length > 0) {
        written.hazard = (await tx.hazardInspection.createMany({ data: buckets.hazard as never })).count;
      }
      if (buckets.contractor.length > 0) {
        written.contractor = (await tx.contractorViolation.createMany({ data: buckets.contractor as never })).count;
      }
      if (buckets.training.length > 0) {
        written.training = (await tx.safetyTrainingRecord.createMany({ data: buckets.training as never })).count;
      }
      return { conflict: false as const, written };
    },
    { timeout: 120_000 }
  );
}

export async function GET() {
  return NextResponse.json({ success: false, error: "不支援 GET" }, { status: 405 });
}
