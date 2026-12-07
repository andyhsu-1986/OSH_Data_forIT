import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { requireAuth, writeAuditLog } from "@/lib/auth-helpers";
import { serverError } from "@/lib/api-error";
import { ALL_PLANTS, getPlantRegion } from "@/lib/plants";
import { taipeiYearRange, taipeiTodayYmd } from "@/lib/taipeiTime";
import { buildWorkbook, sanitizeSpreadsheetText } from "@/lib/reports/excelExport";
import { buildZipBuffer, type ZipEntryInput } from "@/lib/reports/zip";

/**
 * GET /api/reports/annual-archive?year=2025
 *
 * 總處專用「一鍵年度 43 廠封存檔（.zip）」：
 * 一次產出：
 * - 00_封存筆數檢核表_<year>.xlsx（列出 43 廠各模組筆數，標註零紀錄廠區）
 * - 01_全集團彙總_<year>.xlsx
 * - 各廠明細/<編號>_<廠區名稱>_<year>.xlsx（43 廠各一份獨立活頁簿）
 * 取代過去每年一月手動切換 43 次下載的作業。
 */
export async function GET(req: NextRequest) {
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;

  if (!authCtx.isHeadquarters) {
    return NextResponse.json(
      { success: false, error: "權限不足：年度全廠封存打包僅限總處管理員使用" },
      { status: 403 }
    );
  }

  const rawYear = req.nextUrl.searchParams.get("year");
  const year = Number(rawYear ?? new Date().getFullYear());
  if (!Number.isInteger(year) || year < 2020 || year > 2100) {
    return NextResponse.json({ success: false, error: "年度參數不正確" }, { status: 400 });
  }

  try {
    const range = taipeiYearRange(year);
    const startMonth = `${year}-01`;
    const endMonth = `${year}-12`;

    const [hazards, contractors, incidents, trainings, personnels] = await Promise.all([
      prisma.hazardInspection.findMany({ where: { voidedAt: null, inspectionDate: range }, orderBy: { inspectionDate: "asc" } }),
      prisma.contractorViolation.findMany({ where: { voidedAt: null, violationDate: range }, orderBy: { violationDate: "asc" } }),
      prisma.occupationalIncident.findMany({ where: { voidedAt: null, incidentDate: range }, orderBy: { incidentDate: "asc" } }),
      prisma.safetyTrainingRecord.findMany({ where: { voidedAt: null, trainingDate: range }, orderBy: { trainingDate: "asc" } }),
      prisma.monthlyHSEPersonnel.findMany({
        where: { voidedAt: null, reportMonth: { gte: startMonth, lte: endMonth } },
        orderBy: [{ reportMonth: "asc" }, { plantId: "asc" }],
      }),
    ]);

    const plantSet = new Set<string>(ALL_PLANTS);
    for (const r of [...hazards, ...contractors, ...incidents, ...trainings, ...personnels]) {
      if (r.plantId) plantSet.add(r.plantId);
    }
    const plants = Array.from(plantSet);

    const byPlant = <T extends { plantId: string }>(rows: T[]) => {
      const m = new Map<string, T[]>();
      for (const r of rows) {
        const list = m.get(r.plantId) ?? [];
        list.push(r);
        m.set(r.plantId, list);
      }
      return m;
    };

    const hMap = byPlant(hazards);
    const cMap = byPlant(contractors);
    const iMap = byPlant(incidents);
    const tMap = byPlant(trainings);
    const pMap = byPlant(personnels);

    const rangeLabel = `${year}-01-01 ～ ${year}-12-31（台北時間 UTC+8）`;
    const entries: ZipEntryInput[] = [];

    // 1. 00_封存筆數檢核表
    const summaryWb = new ExcelJS.Workbook();
    summaryWb.creator = "職業安全衛生資訊管理平台";
    summaryWb.created = new Date();
    const sws = summaryWb.addWorksheet("年度封存檢核表");
    sws.columns = [
      { header: "序號", key: "idx", width: 8 },
      { header: "區域", key: "region", width: 10 },
      { header: "廠區", key: "plantId", width: 18 },
      { header: "安衛檢查缺失", key: "hazard", width: 14 },
      { header: "承攬商違規", key: "contractor", width: 12 },
      { header: "職災與虛驚", key: "incident", width: 12 },
      { header: "教育訓練", key: "training", width: 12 },
      { header: "人力配置月報", key: "personnel", width: 14 },
      { header: "合計筆數", key: "total", width: 12 },
      { header: "備註", key: "note", width: 22 },
    ];
    sws.getRow(1).font = { bold: true };
    sws.views = [{ state: "frozen", ySplit: 1 }];

    plants.forEach((plantId, idx) => {
      const hc = hMap.get(plantId)?.length ?? 0;
      const cc = cMap.get(plantId)?.length ?? 0;
      const ic = iMap.get(plantId)?.length ?? 0;
      const tc = tMap.get(plantId)?.length ?? 0;
      const pc = pMap.get(plantId)?.length ?? 0;
      const total = hc + cc + ic + tc + pc;
      sws.addRow({
        idx: idx + 1,
        region: getPlantRegion(plantId) ?? "其他",
        plantId: sanitizeSpreadsheetText(plantId),
        hazard: hc,
        contractor: cc,
        incident: ic,
        training: tc,
        personnel: pc,
        total,
        note: total === 0 ? "本年度無有效紀錄（空檔）" : "",
      });
    });

    entries.push({
      name: `00_封存筆數檢核表_${year}.xlsx`,
      data: (await summaryWb.xlsx.writeBuffer()) as ArrayBuffer,
    });

    // 2. 01_全集團彙總
    const groupBuf = await buildWorkbook(
      {
        hazard: hazards as unknown as Record<string, unknown>[],
        contractor: contractors as unknown as Record<string, unknown>[],
        incident: incidents as unknown as Record<string, unknown>[],
        training: trainings as unknown as Record<string, unknown>[],
        personnel: personnels as unknown as Record<string, unknown>[],
      },
      { rangeLabel, plantLabel: `全公司（${plants.length} 廠彙總）`, generatedBy: authCtx.email }
    );
    entries.push({ name: `01_全集團彙總_${year}.xlsx`, data: groupBuf });

    // 3. 各廠獨立 Excel 檔
    const safeName = (s: string) => s.replace(/[\\/:*?"<>|]/g, "");
    for (let idx = 0; idx < plants.length; idx++) {
      const plantId = plants[idx];
      const plantBuf = await buildWorkbook(
        {
          hazard: (hMap.get(plantId) ?? []) as unknown as Record<string, unknown>[],
          contractor: (cMap.get(plantId) ?? []) as unknown as Record<string, unknown>[],
          incident: (iMap.get(plantId) ?? []) as unknown as Record<string, unknown>[],
          training: (tMap.get(plantId) ?? []) as unknown as Record<string, unknown>[],
          personnel: (pMap.get(plantId) ?? []) as unknown as Record<string, unknown>[],
        },
        { rangeLabel, plantLabel: plantId, generatedBy: authCtx.email }
      );
      const num = String(idx + 1).padStart(2, "0");
      entries.push({
        name: `各廠明細/${num}_${safeName(plantId)}_${year}.xlsx`,
        data: plantBuf,
      });
    }

    const zipBytes = buildZipBuffer(entries);
    const stamp = taipeiTodayYmd().replace(/-/g, "");
    const filename = `職安年度封存_${year}_${stamp}.zip`;

    void writeAuditLog({
      action: "SYSTEM",
      entity: "AnnualArchive",
      entityId: String(year),
      performedBy: authCtx.email,
      after: {
        year,
        plants: plants.length,
        totalRows: hazards.length + contractors.length + incidents.length + trainings.length + personnels.length,
      },
      ip: req.headers.get("x-forwarded-for"),
    });

    return new NextResponse(Buffer.from(zipBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="annual-archive-${year}.zip"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error: unknown) {
    return serverError("reports/annual-archive/GET", error);
  }
}
