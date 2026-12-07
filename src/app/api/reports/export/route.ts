import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, buildPlantWhereFilter } from "@/lib/auth-helpers";
import { serverError } from "@/lib/api-error";
import { buildWorkbook } from "@/lib/reports/excelExport";
import { taipeiDateRange } from "@/lib/taipeiTime";

const VALID_MODULES = ["hazard", "contractor", "incident", "training", "personnel"] as const;
type ModuleName = (typeof VALID_MODULES)[number];

/** 單次匯出總列數上限，防止超大區間請求耗盡伺服器記憶體 */
const MAX_EXPORT_ROWS = 20_000;

export async function GET(req: NextRequest) {
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;

  const { searchParams } = req.nextUrl;
  const start = searchParams.get("start") ?? "";
  const end = searchParams.get("end") ?? "";

  const dateRange = taipeiDateRange(start, end);
  if (!dateRange) {
    return NextResponse.json(
      { success: false, error: "請提供有效的起訖日期（格式 YYYY-MM-DD，且起始日不可晚於結束日）" },
      { status: 400 }
    );
  }

  const requested = (searchParams.get("modules") ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter((m): m is ModuleName => (VALID_MODULES as readonly string[]).includes(m));

  if (requested.length === 0) {
    return NextResponse.json(
      { success: false, error: "請至少選擇一個要匯出的模組" },
      { status: 400 }
    );
  }

  const requestedPlantId = searchParams.get("plantId");
  let plantFilter: { plantId?: string };
  try {
    plantFilter = buildPlantWhereFilter(
      authCtx,
      !requestedPlantId || requestedPlantId === "ALL" ? null : requestedPlantId
    );
  } catch (error) {
    console.error("[API:reports/export] 廠區權限條件建立失敗", error);
    return NextResponse.json(
      { success: false, error: "帳號的廠區設定有誤，請聯繫總處管理員", code: "PLANT_SCOPE_ERROR" },
      { status: 403 }
    );
  }

  const startMonth = start.slice(0, 7);
  const endMonth = end.slice(0, 7);
  const includeVoided = authCtx.isHeadquarters && searchParams.get("includeVoided") === "1";
  const voidFilter = includeVoided ? {} : { voidedAt: null };
  const want = (m: ModuleName) => requested.includes(m);

  try {
    // 先檢查總筆數，避免一次把數十萬筆搬進記憶體造成 OOM
    const [hc, cc, ic, tc, pc] = await Promise.all([
      want("hazard")
        ? prisma.hazardInspection.count({ where: { ...plantFilter, ...voidFilter, inspectionDate: dateRange } })
        : Promise.resolve(0),
      want("contractor")
        ? prisma.contractorViolation.count({ where: { ...plantFilter, ...voidFilter, violationDate: dateRange } })
        : Promise.resolve(0),
      want("incident")
        ? prisma.occupationalIncident.count({ where: { ...plantFilter, ...voidFilter, incidentDate: dateRange } })
        : Promise.resolve(0),
      want("training")
        ? prisma.safetyTrainingRecord.count({ where: { ...plantFilter, ...voidFilter, trainingDate: dateRange } })
        : Promise.resolve(0),
      want("personnel")
        ? prisma.monthlyHSEPersonnel.count({ where: { ...plantFilter, ...voidFilter, reportMonth: { gte: startMonth, lte: endMonth } } })
        : Promise.resolve(0),
    ]);

    const totalCount = hc + cc + ic + tc + pc;
    if (totalCount > MAX_EXPORT_ROWS) {
      return NextResponse.json(
        {
          success: false,
          error: `符合條件的紀錄共 ${totalCount.toLocaleString("zh-TW")} 筆，超過單次匯出上限（${MAX_EXPORT_ROWS.toLocaleString("zh-TW")} 筆）。請縮短日期區間或分廠匯出。`,
          code: "EXPORT_LIMIT_EXCEEDED",
        },
        { status: 413 }
      );
    }

    const [hazard, contractor, incident, training, personnel] = await Promise.all([
      want("hazard")
        ? prisma.hazardInspection.findMany({
            where: { ...plantFilter, ...voidFilter, inspectionDate: dateRange },
            orderBy: { inspectionDate: "asc" },
          })
        : Promise.resolve([]),
      want("contractor")
        ? prisma.contractorViolation.findMany({
            where: { ...plantFilter, ...voidFilter, violationDate: dateRange },
            orderBy: { violationDate: "asc" },
          })
        : Promise.resolve([]),
      want("incident")
        ? prisma.occupationalIncident.findMany({
            where: { ...plantFilter, ...voidFilter, incidentDate: dateRange },
            orderBy: { incidentDate: "asc" },
          })
        : Promise.resolve([]),
      want("training")
        ? prisma.safetyTrainingRecord.findMany({
            where: { ...plantFilter, ...voidFilter, trainingDate: dateRange },
            orderBy: { trainingDate: "asc" },
          })
        : Promise.resolve([]),
      want("personnel")
        ? prisma.monthlyHSEPersonnel.findMany({
            where: { ...plantFilter, ...voidFilter, reportMonth: { gte: startMonth, lte: endMonth } },
            orderBy: [{ reportMonth: "asc" }, { plantId: "asc" }],
          })
        : Promise.resolve([]),
    ]);

    const plantLabel = plantFilter.plantId ?? "全公司（所有可檢視廠區）";

    if (searchParams.get("format") === "xlsx") {
      const selected: Record<string, Record<string, unknown>[]> = {};
      if (want("hazard")) selected.hazard = hazard as unknown as Record<string, unknown>[];
      if (want("contractor")) selected.contractor = contractor as unknown as Record<string, unknown>[];
      if (want("incident")) selected.incident = incident as unknown as Record<string, unknown>[];
      if (want("training")) selected.training = training as unknown as Record<string, unknown>[];
      if (want("personnel")) selected.personnel = personnel as unknown as Record<string, unknown>[];

      const buffer = await buildWorkbook(selected, {
        rangeLabel: `${start} ～ ${end}`,
        plantLabel,
        generatedBy: authCtx.email,
      });

      const safePlant = plantLabel.replace(/[\\/:*?"<>|]/g, "");
      const filename = `職安資料_${safePlant}_${start}_${end}.xlsx`;
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="export.xlsx"; filename*=UTF-8''${encodeURIComponent(filename)}`,
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json({
      success: true,
      meta: {
        start,
        end,
        modules: requested,
        plantId: plantFilter.plantId ?? "ALL",
        generatedBy: authCtx.email,
        generatedAt: new Date().toISOString(),
        counts: {
          hazard: hazard.length,
          contractor: contractor.length,
          incident: incident.length,
          training: training.length,
          personnel: personnel.length,
        },
      },
      data: { hazard, contractor, incident, training, personnel },
    });
  } catch (error: unknown) {
    return serverError("reports/export", error);
  }
}
