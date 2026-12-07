import { contractorKey } from "@/lib/contractorKey";
import { isSevereContractorAction } from "@/lib/contractorRules";
import { rate } from "@/lib/metrics";
import { getPlantDivision, getPlantRegion } from "@/lib/plants";

export interface PlantFrSrInput {
  plantId: string;
  disablingCount: number;
  fatalityCount?: number;
  disabledDays: number;
  workManHours: number;
}

export interface MatchedFrSrSummary {
  /** 僅針對「已申報大於 0 工時之廠區」計算的配對 FR（避免全集團分子 ÷ 少數廠分母暴衝） */
  matchedFr: number | null;
  matchedSr: number | null;
  /** 配對口徑下納入計算的一般失能件數、死亡件數、合計 FR 分子件數與損失日數 */
  matchedDisablingCount: number;
  matchedFatalityCount: number;
  matchedRateIncidentCount: number;
  matchedDisabledDays: number;
  matchedWorkManHours: number;
  /** 統計範圍內已申報工時的廠數與總廠數 */
  workHoursReportedPlants: number;
  scopedPlantCount: number;
  coveragePct: number;
  /** 尚未全數廠區申報工時時為 true，提醒畫面標註「暫估」 */
  isPartialWorkHours: boolean;
}

/**
 * 計算配對工時口徑的 FR／SR 與工時申報覆蓋率。
 * 依法規公式：FR 分子 = 失能件數 + 死亡件數；SR 分子 = 損失日數（含死亡法定 6,000 日/件）。
 */
export function computeMatchedFrSr(
  plants: PlantFrSrInput[],
  scopedPlantCount: number
): MatchedFrSrSummary {
  const reported = plants.filter((p) => p.workManHours > 0);
  const matchedDisablingCount = reported.reduce((s, p) => s + p.disablingCount, 0);
  const matchedFatalityCount = reported.reduce((s, p) => s + (p.fatalityCount ?? 0), 0);
  const matchedRateIncidentCount = matchedDisablingCount + matchedFatalityCount;
  const matchedDisabledDays = reported.reduce((s, p) => s + p.disabledDays, 0);
  const matchedWorkManHours = reported.reduce((s, p) => s + p.workManHours, 0);

  const totalScope = Math.max(scopedPlantCount, reported.length);
  const coveragePct = totalScope > 0 ? Math.round((reported.length / totalScope) * 100) : 0;

  return {
    matchedFr: rate(matchedRateIncidentCount, matchedWorkManHours),
    matchedSr: rate(matchedDisabledDays, matchedWorkManHours),
    matchedDisablingCount,
    matchedFatalityCount,
    matchedRateIncidentCount,
    matchedDisabledDays,
    matchedWorkManHours,
    workHoursReportedPlants: reported.length,
    scopedPlantCount: totalScope,
    coveragePct,
    isPartialWorkHours: reported.length > 0 && reported.length < totalScope,
  };
}

export interface ContractorViolationRow {
  plantId: string;
  contractorName: string;
  actionTaken: string;
  fineAmount?: number | string | { toString(): string } | null;
}

export interface ContractorRiskEntry {
  key: string;
  name: string;
  violationCount: number;
  plantCount: number;
  plants: string[];
  totalFine: number;
  /** 台灣廠區累計罰款（新台幣） */
  totalFineTwd: number;
  /** 大陸廠區累計罰款（人民幣） */
  totalFineRmb: number;
  hasSevereAction: boolean;
  severeCount: number;
}

/**
 * 以 contractorKey() 歸戶承攬商違規紀錄（去公司後綴、統一台／臺）。
 * 總處可跨 43 廠辨識累犯與停權廠商；廠區帳號僅傳入本廠資料故不洩露他廠資訊。
 * 台灣與大陸罰款依廠區分幣別累計（totalFineTwd / totalFineRmb），避免直接把台幣與人民幣混加。
 */
export function aggregateContractorRisk(
  rows: ContractorViolationRow[],
  limit = 15
): ContractorRiskEntry[] {
  const buckets = new Map<
    string,
    {
      nameCounts: Map<string, number>;
      violationCount: number;
      plants: Set<string>;
      totalFine: number;
      totalFineTwd: number;
      totalFineRmb: number;
      severeCount: number;
    }
  >();

  for (const row of rows) {
    const rawName = (row.contractorName ?? "").trim();
    if (!rawName) continue;
    const key = contractorKey(rawName) || rawName;

    let b = buckets.get(key);
    if (!b) {
      b = {
        nameCounts: new Map(),
        violationCount: 0,
        plants: new Set(),
        totalFine: 0,
        totalFineTwd: 0,
        totalFineRmb: 0,
        severeCount: 0,
      };
      buckets.set(key, b);
    }

    b.violationCount++;
    b.nameCounts.set(rawName, (b.nameCounts.get(rawName) ?? 0) + 1);
    if (row.plantId) b.plants.add(row.plantId);
    if (isSevereContractorAction(row.actionTaken)) {
      b.severeCount++;
    }
    if (row.fineAmount != null && row.fineAmount !== "") {
      const fine = Number(row.fineAmount.toString());
      if (Number.isFinite(fine) && fine > 0) {
        b.totalFine += fine;
        if (getPlantRegion(row.plantId) === "大陸區") {
          b.totalFineRmb += fine;
        } else {
          b.totalFineTwd += fine;
        }
      }
    }
  }

  const entries: ContractorRiskEntry[] = [];
  for (const [key, b] of buckets) {
    // 取最常出現（次數相同取字數較完整）的寫法當顯示名稱
    let bestName = key;
    let bestCount = -1;
    for (const [n, c] of b.nameCounts) {
      if (c > bestCount || (c === bestCount && n.length > bestName.length)) {
        bestName = n;
        bestCount = c;
      }
    }
    const plantList = Array.from(b.plants).sort((a, bName) => a.localeCompare(bName, "zh-Hant"));
    entries.push({
      key,
      name: bestName,
      violationCount: b.violationCount,
      plantCount: plantList.length,
      plants: plantList,
      totalFine: Math.round(b.totalFine),
      totalFineTwd: Math.round(b.totalFineTwd),
      totalFineRmb: Math.round(b.totalFineRmb),
      hasSevereAction: b.severeCount > 0,
      severeCount: b.severeCount,
    });
  }

  return entries
    .sort(
      (a, b) =>
        Number(b.hasSevereAction) - Number(a.hasSevereAction) ||
        b.severeCount - a.severeCount ||
        b.plantCount - a.plantCount ||
        b.violationCount - a.violationCount ||
        b.totalFine - a.totalFine
    )
    .slice(0, limit);
}

export type WeeklyModuleName = "hazard" | "contractor" | "training" | "incident";
export type WeeklyCellStatus = "submitted" | "zero_confirmed" | "missing";

export interface WeeklyComplianceRow {
  plantId: string;
  region: string;
  hazard: WeeklyCellStatus;
  contractor: WeeklyCellStatus;
  training: WeeklyCellStatus;
  incident: WeeklyCellStatus;
  completedCount: number;
}

export interface WeeklyComplianceSummary {
  year: number;
  week: number;
  totalPlants: number;
  fullyCompletedPlants: number;
  partialPlants: number;
  unreportedPlants: number;
  rows: WeeklyComplianceRow[];
}

/**
 * 彙整當週各廠 4 個週報模組的申報狀態：
 * - submitted：本週有實際新增紀錄
 * - zero_confirmed：本週無明細但已簽認「零通報」
 * - missing：尚未填報亦未簽認零通報
 */
export function buildWeeklyComplianceMatrix(params: {
  year: number;
  week: number;
  scopedPlants: string[];
  submitted: Record<WeeklyModuleName, Set<string>>;
  confirmed: Record<WeeklyModuleName, Set<string>>;
}): WeeklyComplianceSummary {
  const resolve = (plantId: string, mod: WeeklyModuleName): WeeklyCellStatus => {
    if (params.submitted[mod].has(plantId)) return "submitted";
    if (params.confirmed[mod].has(plantId)) return "zero_confirmed";
    return "missing";
  };

  const rows: WeeklyComplianceRow[] = params.scopedPlants.map((plantId) => {
    const hazard = resolve(plantId, "hazard");
    const contractor = resolve(plantId, "contractor");
    const training = resolve(plantId, "training");
    const incident = resolve(plantId, "incident");
    const completedCount = [hazard, contractor, training, incident].filter((s) => s !== "missing").length;
    return {
      plantId,
      region: getPlantDivision(plantId) ?? "未分類",
      hazard,
      contractor,
      training,
      incident,
      completedCount,
    };
  });

  // 缺報最多的廠排最上面，讓總處週一早會一眼看到該催誰
  rows.sort(
    (a, b) => a.completedCount - b.completedCount || a.plantId.localeCompare(b.plantId, "zh-Hant")
  );

  return {
    year: params.year,
    week: params.week,
    totalPlants: rows.length,
    fullyCompletedPlants: rows.filter((r) => r.completedCount === 4).length,
    partialPlants: rows.filter((r) => r.completedCount > 0 && r.completedCount < 4).length,
    unreportedPlants: rows.filter((r) => r.completedCount === 0).length,
    rows,
  };
}
