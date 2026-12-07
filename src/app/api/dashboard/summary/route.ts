import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, buildPlantWhereFilter } from "@/lib/auth-helpers";
import { getPlantDivision } from "@/lib/plants";
import { serverError } from "@/lib/api-error";
import {
  effectiveIncidentLostDays,
  isDisablingForRate,
  rate,
} from "@/lib/metrics";
import { classifyImprovementLevel, QUADRANT_MIN_SAMPLE } from "@/lib/improvementLevel";
import {
  getDashboardRegionLabel,
  parseDashboardRegion,
  resolveDashboardPlantScope,
} from "@/lib/dashboardScope";
import {
  taipeiDateStart,
  taipeiMonthKey,
  taipeiTodayStart,
  taipeiYearOf,
  taipeiYearRange,
  toTaipeiCalendar,
} from "@/lib/taipeiTime";
import {
  aggregateContractorRisk,
  buildWeeklyComplianceMatrix,
  computeMatchedFrSr,
  type WeeklyModuleName,
} from "@/lib/dashboardAnalytics";
import { getISOWeek } from "@/data/formOptions";
import { getISOWeekYear, getTaipeiISOWeekInfo } from "@/lib/yearOptions";
import {
  getLastSettledMonthKey,
  getOverdueMonthlyReportTarget,
  shiftMonthKey,
} from "@/lib/monthlyReportWindow";

/**
 * GET /api/dashboard/summary
 *
 * 數據看板的唯一資料來源。
 * - 除「同期比較」對照前月／去年同期外，所有統計均嚴格對齊選定年度 1/1～12/31（台北時間 UTC+8）
 * - 所有業務查詢自動排除已作廢（voidedAt: null）與已軟刪紀錄
 * - FR／SR 依法規納入死亡事故（件數 +1、損失日數法定 6,000 日）並採配對工時口徑
 * - 支援總處篩選「所有廠區 / 台灣區 / 台灣水泥 / 台灣預拌 / 大陸區」
 * - 總處限定 43 廠本週零通報矩陣（僅當年度顯示，採正確跨年 ISO 週年）與跨廠承攬商排行
 */

interface ImprovementAccumulator {
  classified: number;
  noAction: number;
  specific: number;
  A: number;
  B: number;
  C: number;
  D: number;
}

interface PlantAccumulator {
  plantId: string;
  improvement: ImprovementAccumulator;
  hazardTotal: number;
  hazardClosed: number;
  hazardOverdue: number;
  incidentTotal: number;
  disablingCount: number;
  fatalityCount: number;
  disabledDays: number;
  violationCount: number;
  trainingManHours: number;
  workManHours: number;
  requiredCount: number | null;
  actualCount: number | null;
  latestReportMonth: string | null;
}

interface MonthAccumulator {
  month: string;
  hazardCount: number;
  incidentCount: number;
  disablingCount: number;
  fatalityCount: number;
  disabledDays: number;
  violationCount: number;
  trainingManHours: number;
  workManHours: number;
  fr: number | null;
  sr: number | null;
}

function emptyPlant(plantId: string): PlantAccumulator {
  return {
    plantId,
    improvement: { classified: 0, noAction: 0, specific: 0, A: 0, B: 0, C: 0, D: 0 },
    hazardTotal: 0,
    hazardClosed: 0,
    hazardOverdue: 0,
    incidentTotal: 0,
    disablingCount: 0,
    fatalityCount: 0,
    disabledDays: 0,
    violationCount: 0,
    trainingManHours: 0,
    workManHours: 0,
    requiredCount: null,
    actualCount: null,
    latestReportMonth: null,
  };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : +(((s[mid - 1] + s[mid]) / 2).toFixed(1));
}

function summarizeImprovement(accs: PlantAccumulator[]) {
  const sum = (pick: (im: ImprovementAccumulator) => number) =>
    accs.reduce((s, a) => s + pick(a.improvement), 0);
  const classified = sum((im) => im.classified);
  const high = sum((im) => im.C) + sum((im) => im.D);
  return {
    classifiedCount: classified,
    noActionCount: sum((im) => im.noAction),
    goldRatio: classified > 0 ? +((high / classified) * 100).toFixed(1) : null,
    specificRate:
      classified > 0 ? +((sum((im) => im.specific) / classified) * 100).toFixed(1) : null,
    byLevel: {
      A: sum((im) => im.A),
      B: sum((im) => im.B),
      C: sum((im) => im.C),
      D: sum((im) => im.D),
    },
  };
}

function buildImprovementQuadrant(accs: PlantAccumulator[]) {
  const plants = accs
    .filter((a) => a.improvement.classified > 0 || a.improvement.noAction > 0)
    .map((a) => {
      const im = a.improvement;
      const high = im.C + im.D;
      return {
        plantId: a.plantId,
        region: getPlantDivision(a.plantId) ?? "未分類",
        inspectionCount: a.hazardTotal,
        classifiedCount: im.classified,
        noActionCount: im.noAction,
        goldRatio: im.classified > 0 ? +((high / im.classified) * 100).toFixed(1) : null,
        specificRate: im.classified > 0 ? +((im.specific / im.classified) * 100).toFixed(1) : null,
        byLevel: { A: im.A, B: im.B, C: im.C, D: im.D },
        belowMinSample: im.classified < QUADRANT_MIN_SAMPLE,
      };
    })
    .sort((a, b) => (b.goldRatio ?? -1) - (a.goldRatio ?? -1));

  const eligible = plants.filter((p) => !p.belowMinSample && p.goldRatio !== null);

  return {
    minSampleSize: QUADRANT_MIN_SAMPLE,
    overall: summarizeImprovement(accs),
    axis: {
      countMedian: median(eligible.map((p) => p.inspectionCount)),
      goldMedian: median(eligible.map((p) => p.goldRatio as number)),
    },
    plants,
  };
}

function formatYmd(year: number, month: number, day: number): string {
  return `${year}/${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}`;
}

/** 依指定範圍內各筆職災與月報工時，計算配對口徑 FR／SR */
function computeMatchedRateForSlice(
  sliceIncidents: Array<{ plantId: string; incidentLevel: string; disabledDays: number | null }>,
  slicePersonnel: Array<{ plantId: string; totalWorkManHours: number | null }>,
  scopedPlantCount: number
) {
  const perPlant = new Map<
    string,
    { plantId: string; disablingCount: number; fatalityCount: number; disabledDays: number; workManHours: number }
  >();
  const touch = (plantId: string) => {
    let row = perPlant.get(plantId);
    if (!row) {
      row = { plantId, disablingCount: 0, fatalityCount: 0, disabledDays: 0, workManHours: 0 };
      perPlant.set(plantId, row);
    }
    return row;
  };

  for (const i of sliceIncidents) {
    if (!isDisablingForRate(i.incidentLevel)) continue;
    const row = touch(i.plantId);
    if (i.incidentLevel === "死亡") row.fatalityCount++;
    else row.disablingCount++;
    row.disabledDays += effectiveIncidentLostDays(i.incidentLevel, i.disabledDays);
  }
  for (const p of slicePersonnel) {
    const hrs = p.totalWorkManHours ?? 0;
    if (hrs > 0) touch(p.plantId).workManHours += hrs;
  }

  return computeMatchedFrSr(Array.from(perPlant.values()), scopedPlantCount);
}

export async function GET(req: NextRequest) {
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;

  const { searchParams } = req.nextUrl;
  const requestedPlantId = searchParams.get("plantId") ?? "ALL";
  const requestedRegion = parseDashboardRegion(searchParams.get("region"));
  const now = new Date();
  const taipeiNow = toTaipeiCalendar(now);
  const year = parseInt(searchParams.get("year") ?? String(taipeiNow.year), 10);

  if (!requestedRegion) {
    return NextResponse.json({ success: false, error: "區域參數不正確" }, { status: 400 });
  }

  if (!Number.isFinite(year) || year < 2000 || year > 2100) {
    return NextResponse.json({ success: false, error: "年份參數不正確" }, { status: 400 });
  }

  let basePlantFilter: { plantId?: string };
  try {
    basePlantFilter = buildPlantWhereFilter(
      authCtx,
      requestedPlantId === "ALL" ? null : requestedPlantId
    );
  } catch (error) {
    console.error("[API:dashboard/summary] 廠區權限條件建立失敗", error);
    return NextResponse.json(
      { success: false, error: "帳號的廠區設定有誤，請聯繫總處管理員", code: "PLANT_SCOPE_ERROR" },
      { status: 403 }
    );
  }

  const { plantFilter, scopedPlants } = resolveDashboardPlantScope(
    basePlantFilter,
    requestedRegion
  );
  const effectiveRegion =
    authCtx.isHeadquarters && requestedPlantId === "ALL" ? requestedRegion : "ALL";

  // 兩年度台北時間邊界（去年 1/1 00:00+08:00 ～ 明年 1/1 00:00+08:00；去年僅供同期比較使用）
  const prevStart = taipeiYearRange(year - 1).gte;
  const yearEnd = taipeiYearRange(year).lt;
  const today = taipeiTodayStart(now);

  const isCurrentYear = year === taipeiNow.year;
  const maxMonthNo = isCurrentYear ? taipeiNow.month : 12;

  // 同期比較基準月：預設採「最近已結算月份」（如 12 月預設比 11 月），亦支援使用者以 ?compareMonth=1..12 切換
  const defaultCompareKey = getLastSettledMonthKey(year, now);
  const rawCompareMonth = searchParams.get("compareMonth");
  let compareMonthNo = Number(defaultCompareKey.slice(5, 7));
  if (rawCompareMonth !== null && rawCompareMonth !== "") {
    const parsedCm = parseInt(rawCompareMonth, 10);
    if (!Number.isInteger(parsedCm) || parsedCm < 1 || parsedCm > 12) {
      return NextResponse.json({ success: false, error: "比較月份參數不正確" }, { status: 400 });
    }
    compareMonthNo = Math.min(parsedCm, maxMonthNo);
  }
  const compareMonthKey = `${year}-${String(compareMonthNo).padStart(2, "0")}`;
  const prevMonthKey = shiftMonthKey(compareMonthKey, -1);
  const lastYearSameMonthKey = shiftMonthKey(compareMonthKey, -12);

  // 人力配置月報催報目標月份（方案 A：僅催已結算的上個月，絕不在月初誤催未結束的當月）
  const targetReportMonth = getOverdueMonthlyReportTarget(year, now);

  // 計算當週 ISO 週年與週次（修正跨年週錯位；僅在檢視當年度時回傳週報齊全度矩陣）
  const { isoYear: currentIsoYear, isoWeek: currentWeek } = getTaipeiISOWeekInfo(now);
  const includeWeeklyCompliance = authCtx.isHeadquarters && year === currentIsoYear;

  try {
    const [hazards, incidents, violations, trainings, personnel, weekConfirmations] =
      await Promise.all([
        prisma.hazardInspection.findMany({
          where: { ...plantFilter, voidedAt: null, inspectionDate: { gte: prevStart, lt: yearEnd } },
          select: {
            id: true,
            plantId: true,
            inspectionDate: true,
            status: true,
            hazardType: true,
            hazardLevel: true,
            hazardDescription: true,
            responsibleDept: true,
            responsiblePerson: true,
            targetCompletionDate: true,
            correctiveAction: true,
            preventiveAction: true,
            reportYear: true,
            reportWeek: true,
          },
        }),
        prisma.occupationalIncident.findMany({
          where: { ...plantFilter, voidedAt: null, incidentDate: { gte: prevStart, lt: yearEnd } },
          select: {
            plantId: true,
            incidentDate: true,
            incidentLevel: true,
            disabledDays: true,
            hazardCategory: true,
            reportYear: true,
            reportWeek: true,
          },
        }),
        prisma.contractorViolation.findMany({
          where: { ...plantFilter, voidedAt: null, violationDate: { gte: prevStart, lt: yearEnd } },
          select: {
            plantId: true,
            violationDate: true,
            contractorName: true,
            actionTaken: true,
            fineAmount: true,
            reportYear: true,
            reportWeek: true,
          },
        }),
        prisma.safetyTrainingRecord.findMany({
          where: { ...plantFilter, voidedAt: null, trainingDate: { gte: prevStart, lt: yearEnd } },
          select: {
            plantId: true,
            trainingDate: true,
            totalManHours: true,
            attendeeCount: true,
            reportYear: true,
            reportWeek: true,
          },
        }),
        prisma.monthlyHSEPersonnel.findMany({
          where: {
            ...plantFilter,
            voidedAt: null,
            reportMonth: { gte: `${year - 1}-01`, lte: `${year}-12` },
          },
          select: {
            plantId: true,
            reportMonth: true,
            requiredCount: true,
            actualCount: true,
            totalWorkManHours: true,
          },
        }),
        includeWeeklyCompliance
          ? prisma.weeklyReportConfirmation.findMany({
              where: {
                ...plantFilter,
                reportYear: currentIsoYear,
                reportWeek: currentWeek,
              },
              select: { plantId: true, module: true },
            })
          : Promise.resolve([]),
      ]);

    const inYear = <T extends Record<string, unknown>>(rows: T[], dateField: keyof T, targetYear: number) =>
      rows.filter((r) => taipeiYearOf(r[dateField] as string | Date) === targetYear);

    const hazardsY = inYear(hazards, "inspectionDate", year);
    const incidentsY = inYear(incidents, "incidentDate", year);
    const violationsY = inYear(violations, "violationDate", year);
    const trainingsY = inYear(trainings, "trainingDate", year);
    const personnelY = personnel.filter((p) => p.reportMonth.startsWith(`${year}-`));

    // 1. 各廠績效彙整（嚴格 1/1～12/31 選定年度）
    const plantMap = new Map<string, PlantAccumulator>();
    for (const p of scopedPlants) plantMap.set(p, emptyPlant(p));
    const ensurePlant = (plantId: string) => {
      let acc = plantMap.get(plantId);
      if (!acc) {
        acc = emptyPlant(plantId);
        plantMap.set(plantId, acc);
      }
      return acc;
    };

    const deptCount = new Map<string, number>();
    const overdueRowsY: Array<(typeof hazardsY)[number]> = [];

    for (const h of hazardsY) {
      const acc = ensurePlant(h.plantId);
      acc.hazardTotal++;
      if (h.status === "已結案") {
        acc.hazardClosed++;
      } else if (h.targetCompletionDate && new Date(h.targetCompletionDate) < today) {
        acc.hazardOverdue++;
        overdueRowsY.push(h);
      }

      const dept = (h.responsibleDept ?? "").trim();
      if (dept) deptCount.set(dept, (deptCount.get(dept) ?? 0) + 1);

      const action = h.correctiveAction?.trim() ?? "";
      if (!action) {
        acc.improvement.noAction++;
      } else {
        const verdict = classifyImprovementLevel(action, h.preventiveAction);
        acc.improvement.classified++;
        acc.improvement[verdict.level]++;
        if (verdict.specific) acc.improvement.specific++;
      }
    }

    overdueRowsY.sort(
      (a, b) => new Date(a.targetCompletionDate!).getTime() - new Date(b.targetCompletionDate!).getTime()
    );

    for (const i of incidentsY) {
      const acc = ensurePlant(i.plantId);
      acc.incidentTotal++;
      if (i.incidentLevel === "失能") {
        acc.disablingCount++;
        acc.disabledDays += effectiveIncidentLostDays(i.incidentLevel, i.disabledDays);
      } else if (i.incidentLevel === "死亡") {
        acc.fatalityCount++;
        acc.disabledDays += effectiveIncidentLostDays(i.incidentLevel, i.disabledDays);
      }
    }
    for (const v of violationsY) ensurePlant(v.plantId).violationCount++;
    for (const t of trainingsY) ensurePlant(t.plantId).trainingManHours += t.totalManHours ?? 0;

    const latestPersonnelPerPlant = new Map<string, (typeof personnelY)[number]>();
    for (const p of personnelY) {
      const acc = ensurePlant(p.plantId);
      acc.workManHours += p.totalWorkManHours ?? 0;
      const prev = latestPersonnelPerPlant.get(p.plantId);
      if (!prev || p.reportMonth > prev.reportMonth) latestPersonnelPerPlant.set(p.plantId, p);
    }
    for (const [plantId, row] of latestPersonnelPerPlant) {
      const acc = ensurePlant(plantId);
      acc.requiredCount = row.requiredCount;
      acc.actualCount = row.actualCount;
      acc.latestReportMonth = row.reportMonth;
    }

    const plantMetrics = Array.from(plantMap.values()).map((acc) => ({
      plantId: acc.plantId,
      region: getPlantDivision(acc.plantId) ?? "未分類",
      inspectionCount: acc.hazardTotal,
      rectificationRate:
        acc.hazardTotal > 0 ? +((acc.hazardClosed / acc.hazardTotal) * 100).toFixed(1) : null,
      overdueCount: acc.hazardOverdue,
      currentYearOverdueCount: acc.hazardOverdue,
      incidentCount: acc.incidentTotal,
      disablingCount: acc.disablingCount,
      fatalityCount: acc.fatalityCount,
      disabledDays: acc.disabledDays,
      violationCount: acc.violationCount,
      trainingManHours: +acc.trainingManHours.toFixed(1),
      workManHours: acc.workManHours,
      fr: rate(acc.disablingCount + acc.fatalityCount, acc.workManHours),
      sr: rate(acc.disabledDays, acc.workManHours),
      requiredCount: acc.requiredCount,
      actualCount: acc.actualCount,
      latestReportMonth: acc.latestReportMonth,
      isCompliant:
        acc.requiredCount === null || acc.actualCount === null
          ? null
          : acc.actualCount >= acc.requiredCount,
      hasData:
        acc.hazardTotal > 0 ||
        acc.incidentTotal > 0 ||
        acc.violationCount > 0 ||
        acc.trainingManHours > 0 ||
        acc.latestReportMonth !== null,
    }));

    // 2. 全域彙總與配對工時口徑 FR/SR（含死亡事故）
    const hazardClosed = hazardsY.filter((h) => h.status === "已結案").length;
    const hazardPending = hazardsY.filter((h) => h.status === "待改善").length;
    const hazardInProg = hazardsY.filter((h) => h.status === "改善中").length;
    const hazardTotal = hazardsY.length;
    const hazardOverdueYear = overdueRowsY.length;

    const incidentNearMiss = incidentsY.filter((i) => i.incidentLevel === "虛驚").length;
    const incidentLightInjury = incidentsY.filter((i) => i.incidentLevel === "輕傷").length;
    const incidentDisabling = incidentsY.filter((i) => i.incidentLevel === "失能").length;
    const incidentFatality = incidentsY.filter((i) => i.incidentLevel === "死亡").length;
    const totalDisabledDays = incidentsY.reduce(
      (s, i) => s + effectiveIncidentLostDays(i.incidentLevel, i.disabledDays),
      0
    );
    const totalWorkManHours = personnelY.reduce((s, p) => s + (p.totalWorkManHours ?? 0), 0);

    const matchedMetrics = computeMatchedFrSr(
      Array.from(plantMap.values()).map((a) => ({
        plantId: a.plantId,
        disablingCount: a.disablingCount,
        fatalityCount: a.fatalityCount,
        disabledDays: a.disabledDays,
        workManHours: a.workManHours,
      })),
      scopedPlants.length
    );

    const fr = matchedMetrics.matchedFr;
    const sr = matchedMetrics.matchedSr;
    const rawFr = rate(incidentDisabling + incidentFatality, totalWorkManHours);
    const rawSr = rate(totalDisabledDays, totalWorkManHours);

    // 3. 逐月趨勢（台北時間月鍵 + 配對工時口徑 + 死亡計入 FR/SR）
    const monthMap = new Map<string, MonthAccumulator>();
    const availableMonths: string[] = [];
    for (let m = 1; m <= maxMonthNo; m++) {
      const key = `${year}-${String(m).padStart(2, "0")}`;
      availableMonths.push(key);
      monthMap.set(key, {
        month: key,
        hazardCount: 0,
        incidentCount: 0,
        disablingCount: 0,
        fatalityCount: 0,
        disabledDays: 0,
        violationCount: 0,
        trainingManHours: 0,
        workManHours: 0,
        fr: null,
        sr: null,
      });
    }

    const incidentsByMonth = new Map<string, typeof incidentsY>();
    const personnelByMonth = new Map<string, typeof personnelY>();

    for (const h of hazardsY) {
      const b = monthMap.get(taipeiMonthKey(h.inspectionDate));
      if (b) b.hazardCount++;
    }
    for (const v of violationsY) {
      const b = monthMap.get(taipeiMonthKey(v.violationDate));
      if (b) b.violationCount++;
    }
    for (const t of trainingsY) {
      const b = monthMap.get(taipeiMonthKey(t.trainingDate));
      if (b) b.trainingManHours += t.totalManHours ?? 0;
    }
    for (const i of incidentsY) {
      const mk = taipeiMonthKey(i.incidentDate);
      const b = monthMap.get(mk);
      if (!b) continue;
      b.incidentCount++;
      if (i.incidentLevel === "失能") {
        b.disablingCount++;
        b.disabledDays += effectiveIncidentLostDays(i.incidentLevel, i.disabledDays);
      } else if (i.incidentLevel === "死亡") {
        b.fatalityCount++;
        b.disabledDays += effectiveIncidentLostDays(i.incidentLevel, i.disabledDays);
      }
      const list = incidentsByMonth.get(mk) ?? [];
      list.push(i);
      incidentsByMonth.set(mk, list);
    }
    for (const p of personnelY) {
      const b = monthMap.get(p.reportMonth);
      if (!b) continue;
      b.workManHours += p.totalWorkManHours ?? 0;
      const list = personnelByMonth.get(p.reportMonth) ?? [];
      list.push(p);
      personnelByMonth.set(p.reportMonth, list);
    }
    for (const [mk, b] of monthMap) {
      const matched = computeMatchedRateForSlice(
        incidentsByMonth.get(mk) ?? [],
        personnelByMonth.get(mk) ?? [],
        scopedPlants.length
      );
      b.fr = matched.matchedFr;
      b.sr = matched.matchedSr;
      b.trainingManHours = +b.trainingManHours.toFixed(1);
    }
    const monthlyTrend = Array.from(monthMap.values());

    // 4. 危害類別分布
    const typeCount = new Map<string, number>();
    for (const h of hazardsY) {
      typeCount.set(h.hazardType, (typeCount.get(h.hazardType) ?? 0) + 1);
    }
    const hazardByType = Array.from(typeCount.entries())
      .map(([name, count]) => ({
        name,
        count,
        percentage: hazardTotal > 0 ? +((count / hazardTotal) * 100).toFixed(1) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    // 5. 同期比較（單月比較採配對口徑 + 年度累計 YTD 同期比較）
    function metricsForMonth(key: string) {
      const src = {
        hazards: hazards.filter((h) => taipeiMonthKey(h.inspectionDate) === key),
        incidents: incidents.filter((i) => taipeiMonthKey(i.incidentDate) === key),
        trainings: trainings.filter((t) => taipeiMonthKey(t.trainingDate) === key),
        violations: violations.filter((v) => taipeiMonthKey(v.violationDate) === key),
        personnel: personnel.filter((p) => p.reportMonth === key),
      };
      const matched = computeMatchedRateForSlice(src.incidents, src.personnel, scopedPlants.length);
      const closed = src.hazards.filter((h) => h.status === "已結案").length;

      return {
        month: key,
        fr: matched.matchedFr,
        sr: matched.matchedSr,
        rectificationRate:
          src.hazards.length > 0 ? +((closed / src.hazards.length) * 100).toFixed(1) : null,
        incidentCount: src.incidents.length,
        violationCount: src.violations.length,
        trainingManHours: +src.trainings.reduce((s, t) => s + (t.totalManHours ?? 0), 0).toFixed(1),
        workManHours: matched.matchedWorkManHours,
      };
    }

    function metricsForYtd(targetYear: number, cutoffMonth: number, cutoffDay: number) {
      const isDateWithin = (d: Date) => {
        const c = toTaipeiCalendar(d);
        if (c.year !== targetYear) return false;
        if (c.month < cutoffMonth) return true;
        if (c.month > cutoffMonth) return false;
        return c.day <= cutoffDay;
      };
      const maxMonthKey = `${targetYear}-${String(cutoffMonth).padStart(2, "0")}`;
      const minMonthKey = `${targetYear}-01`;

      const src = {
        hazards: hazards.filter((h) => isDateWithin(h.inspectionDate)),
        incidents: incidents.filter((i) => isDateWithin(i.incidentDate)),
        trainings: trainings.filter((t) => isDateWithin(t.trainingDate)),
        violations: violations.filter((v) => isDateWithin(v.violationDate)),
        personnel: personnel.filter((p) => p.reportMonth >= minMonthKey && p.reportMonth <= maxMonthKey),
      };
      const matched = computeMatchedRateForSlice(src.incidents, src.personnel, scopedPlants.length);
      const closed = src.hazards.filter((h) => h.status === "已結案").length;

      return {
        month: `${formatYmd(targetYear, 1, 1)}～${formatYmd(targetYear, cutoffMonth, cutoffDay)}`,
        fr: matched.matchedFr,
        sr: matched.matchedSr,
        rectificationRate:
          src.hazards.length > 0 ? +((closed / src.hazards.length) * 100).toFixed(1) : null,
        incidentCount: src.incidents.length,
        violationCount: src.violations.length,
        trainingManHours: +src.trainings.reduce((s, t) => s + (t.totalManHours ?? 0), 0).toFixed(1),
        workManHours: matched.matchedWorkManHours,
      };
    }

    const ytdCutoffMonth = isCurrentYear ? taipeiNow.month : 12;
    const ytdCutoffDay = isCurrentYear ? taipeiNow.day : 31;
    // 處理閏年 2/29 對照去年 2/28
    const lastYearCutoffDay =
      ytdCutoffMonth === 2 && ytdCutoffDay === 29 ? 28 : ytdCutoffDay;

    const comparison = {
      selectedMonth: compareMonthKey,
      availableMonths,
      current: metricsForMonth(compareMonthKey),
      prevMonth: metricsForMonth(prevMonthKey),
      lastYear: metricsForMonth(lastYearSameMonthKey),
      ytd: {
        current: metricsForYtd(year, ytdCutoffMonth, ytdCutoffDay),
        lastYear: metricsForYtd(year - 1, ytdCutoffMonth, lastYearCutoffDay),
      },
    };

    // 6. 合規警示（嚴格對齊選定年度 + 方案 A 僅催已結算目標月份）
    const alerts: Array<{
      id: string;
      level: "critical" | "warning" | "info";
      title: string;
      detail: string;
      plant: string;
      dueDate?: string;
      actionHref?: string;
      actionLabel?: string;
    }> = [];

    for (const h of overdueRowsY.slice(0, 10)) {
      const due = h.targetCompletionDate!;
      const overdueDays = Math.max(1, Math.floor((today.getTime() - new Date(due).getTime()) / 86_400_000));
      alerts.push({
        id: `overdue-${h.id}`,
        level: h.hazardLevel.startsWith("高") ? "critical" : "warning",
        title: "缺失逾期未改善",
        detail: `${h.plantId}：${h.hazardDescription.slice(0, 40)}${h.hazardDescription.length > 40 ? "…" : ""}，已逾期 ${overdueDays} 天`,
        plant: h.plantId,
        dueDate: new Date(due).toISOString().slice(0, 10),
        actionHref: `/improvement-tracking?plant=${encodeURIComponent(h.plantId)}&year=${year}`,
        actionLabel: "前往更新",
      });
    }

    for (const p of plantMetrics) {
      if (p.isCompliant === false) {
        alerts.push({
          id: `hse-${p.plantId}`,
          level: "critical",
          title: "安衛人力低於法規要求",
          detail: `${p.plantId} 實際配置 ${p.actualCount} 人，低於應配置 ${p.requiredCount} 人（${p.latestReportMonth} 月報）`,
          plant: p.plantId,
          actionHref: `/forms?tab=personnel&plant=${encodeURIComponent(p.plantId)}${targetReportMonth ? `&month=${encodeURIComponent(targetReportMonth)}` : ""}`,
          actionLabel: "查看人力月報",
        });
      }
    }

    let notReportedTargetMonth: string[] = [];
    let missingTargetMonthHours: string[] = [];

    if (targetReportMonth) {
      const targetRows = personnelY.filter((p) => p.reportMonth === targetReportMonth);
      const targetRowByPlant = new Map(targetRows.map((p) => [p.plantId, p]));

      notReportedTargetMonth = scopedPlants.filter((p) => !targetRowByPlant.has(p));
      // 已提交月報但總工時留空或為 0，與未申報分開催辦（可透過 PATCH 一次性補登工時）
      missingTargetMonthHours = scopedPlants.filter((p) => {
        const row = targetRowByPlant.get(p);
        return Boolean(row && (row.totalWorkManHours === null || row.totalWorkManHours <= 0));
      });

      for (const plantId of missingTargetMonthHours.slice(0, 5)) {
        alerts.push({
          id: `missing-hours-${plantId}`,
          level: "warning",
          title: `${targetReportMonth} 工作總工時尚未補齊`,
          detail: `${plantId} 已繳交 ${targetReportMonth} 人力月報但未填總工時，影響 FR／SR 結算`,
          plant: plantId,
          actionHref: `/forms?tab=personnel&plant=${encodeURIComponent(plantId)}&month=${encodeURIComponent(targetReportMonth)}`,
          actionLabel: "補登工時",
        });
      }

      for (const plantId of notReportedTargetMonth.slice(0, 5)) {
        alerts.push({
          id: `unreported-${plantId}`,
          level: "warning",
          title: `${targetReportMonth} 人力配置月報尚未申報`,
          detail: `${plantId} 尚未提交已結算月份 ${targetReportMonth} 人力配置與總工時月報`,
          plant: plantId,
          actionHref: `/forms?tab=personnel&plant=${encodeURIComponent(plantId)}&month=${encodeURIComponent(targetReportMonth)}`,
          actionLabel: "前往填報",
        });
      }
    }

    const alertCounts = {
      critical: alerts.filter((a) => a.level === "critical").length,
      warning: alerts.filter((a) => a.level === "warning").length,
      info: alerts.filter((a) => a.level === "info").length,
    };

    // 7. 無災害連續天數（嚴格選定年度 1/1～12/31 內之最後一次失能／死亡事件）
    const severeIncidentsY = incidentsY
      .filter((i) => isDisablingForRate(i.incidentLevel))
      .sort((a, b) => new Date(b.incidentDate).getTime() - new Date(a.incidentDate).getTime());
    const refEndDay = isCurrentYear ? today : (taipeiDateStart(`${year}-12-31`) ?? today);
    const daysSinceLastDisabling =
      severeIncidentsY.length > 0
        ? Math.max(
            0,
            Math.floor(
              (refEndDay.getTime() - new Date(severeIncidentsY[0].incidentDate).getTime()) / 86_400_000
            )
          )
        : null;

    // 8. 跨廠／本廠承攬商風險歸戶（選定年度 1/1～12/31）
    const contractorRisk = aggregateContractorRisk(violationsY, 15);

    // 9. 本週 43 廠申報齊全度矩陣（總處限定，僅檢視當年度顯示，且使用正確跨年 ISO 週年）
    let weeklyCompliance = null;
    if (includeWeeklyCompliance) {
      const submitted: Record<WeeklyModuleName, Set<string>> = {
        hazard: new Set(),
        contractor: new Set(),
        training: new Set(),
        incident: new Set(),
      };
      const isInCurrentWeek = (rowYear: number | null, rowWeek: number | null, fallbackDate: Date) => {
        if (rowYear != null && rowWeek != null) {
          return rowYear === currentIsoYear && rowWeek === currentWeek;
        }
        const cal = toTaipeiCalendar(fallbackDate);
        const calDate = new Date(cal.year, cal.month - 1, cal.day);
        return getISOWeekYear(calDate) === currentIsoYear && getISOWeek(calDate) === currentWeek;
      };

      for (const h of hazards) {
        if (isInCurrentWeek(h.reportYear, h.reportWeek, h.inspectionDate)) submitted.hazard.add(h.plantId);
      }
      for (const v of violations) {
        if (isInCurrentWeek(v.reportYear, v.reportWeek, v.violationDate)) submitted.contractor.add(v.plantId);
      }
      for (const t of trainings) {
        if (isInCurrentWeek(t.reportYear, t.reportWeek, t.trainingDate)) submitted.training.add(t.plantId);
      }
      for (const i of incidents) {
        if (isInCurrentWeek(i.reportYear, i.reportWeek, i.incidentDate)) submitted.incident.add(i.plantId);
      }

      const confirmed: Record<WeeklyModuleName, Set<string>> = {
        hazard: new Set(),
        contractor: new Set(),
        training: new Set(),
        incident: new Set(),
      };
      for (const c of weekConfirmations) {
        if (c.module === "hazard" || c.module === "contractor" || c.module === "training" || c.module === "incident") {
          confirmed[c.module].add(c.plantId);
        }
      }

      weeklyCompliance = buildWeeklyComplianceMatrix({
        year: currentIsoYear,
        week: currentWeek,
        scopedPlants,
        submitted,
        confirmed,
      });
    }

    // 10. 本廠管理視角（部門缺失排行＋本廠整改層級分布）
    const byDepartment = Array.from(deptCount.entries())
      .map(([department, count]) => ({ department, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const plantInsights = {
      byDepartment,
      improvementOverall: summarizeImprovement(Array.from(plantMap.values())),
    };

    const compliantPlants = plantMetrics.filter((p) => p.isCompliant === true).length;
    const nonCompliantPlants = plantMetrics.filter((p) => p.isCompliant === false).length;
    const unknownPlants = plantMetrics.filter((p) => p.isCompliant === null).length;

    return NextResponse.json({
      success: true,
      data: {
        meta: {
          year,
          plantId: requestedPlantId,
          region: effectiveRegion,
          regionLabel: getDashboardRegionLabel(effectiveRegion),
          canFilterRegion: authCtx.isHeadquarters && requestedPlantId === "ALL",
          scopedPlantCount: scopedPlants.length,
          currentMonth: compareMonthKey,
          prevMonth: prevMonthKey,
          targetReportMonth,
          queriedAt: new Date().toISOString(),
        },
        hazard: {
          total: hazardTotal,
          byStatus: { pending: hazardPending, inProgress: hazardInProg, closed: hazardClosed },
          overdue: hazardOverdueYear,
          overdueCurrentYear: hazardOverdueYear,
          rectificationRate:
            hazardTotal > 0 ? +((hazardClosed / hazardTotal) * 100).toFixed(1) : null,
          byType: hazardByType,
        },
        incident: {
          total: incidentsY.length,
          byLevel: {
            nearMiss: incidentNearMiss,
            lightInjury: incidentLightInjury,
            disabling: incidentDisabling,
            fatality: incidentFatality,
          },
          daysSinceLastDisabling,
          totalDisabledDays,
          totalWorkManHours,
          frDataAvailable: fr !== null,
          srDataAvailable: sr !== null,
          fr,
          sr,
          rawFr,
          rawSr,
          matchedDisablingCount: matchedMetrics.matchedDisablingCount,
          matchedFatalityCount: matchedMetrics.matchedFatalityCount,
          matchedRateIncidentCount: matchedMetrics.matchedRateIncidentCount,
          matchedDisabledDays: matchedMetrics.matchedDisabledDays,
          matchedWorkManHours: matchedMetrics.matchedWorkManHours,
          workHoursCoverage: {
            reportedPlants: matchedMetrics.workHoursReportedPlants,
            scopedPlants: matchedMetrics.scopedPlantCount,
            coveragePct: matchedMetrics.coveragePct,
            isPartial: matchedMetrics.isPartialWorkHours,
          },
        },
        violation: { total: violationsY.length },
        training: {
          total: trainingsY.length,
          totalManHours: +trainingsY.reduce((s, t) => s + (t.totalManHours ?? 0), 0).toFixed(1),
          totalAttendees: trainingsY.reduce((s, t) => s + (t.attendeeCount ?? 0), 0),
        },
        hseCompliance: {
          totalPlants: plantMetrics.length,
          compliantPlants,
          nonCompliantPlants,
          unknownPlants,
          targetReportMonth,
          notReportedTargetMonth,
          missingTargetMonthHours,
        },
        plantMetrics,
        monthlyTrend,
        comparison,
        alerts,
        alertCounts,
        contractorRisk,
        weeklyCompliance,
        plantInsights,
        improvementQuadrant: authCtx.isHeadquarters
          ? buildImprovementQuadrant(Array.from(plantMap.values()))
          : null,
      },
    });
  } catch (error: unknown) {
    return serverError("dashboard/summary", error);
  }
}
