import { getISOWeek } from "@/data/formOptions";

export interface ManHoursAnomalyResult {
  isAnomaly: boolean;
  avg: number | null;
  diffPct: number | null;
  message: string | null;
}

const ANOMALY_THRESHOLD_PCT = 50;
const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * 評估當月工作總工時是否與近期（最多前 3 個有效月份）平均相差達 ±50% 以上，
 * 用於防範多打一個 0 或少打一個 0 的填報失誤（送出後即鎖定，且會扭曲 FR／SR）。
 */
export function evaluateManHoursAnomaly(
  currentHours: number | null | undefined,
  priorMonthsHours: number[]
): ManHoursAnomalyResult {
  if (
    currentHours === null ||
    currentHours === undefined ||
    !Number.isFinite(currentHours) ||
    currentHours <= 0
  ) {
    return { isAnomaly: false, avg: null, diffPct: null, message: null };
  }

  const validPrior = priorMonthsHours
    .filter((h) => Number.isFinite(h) && h > 0)
    .slice(0, 3);

  if (validPrior.length === 0) {
    return { isAnomaly: false, avg: null, diffPct: null, message: null };
  }

  const rawAvg = validPrior.reduce((sum, h) => sum + h, 0) / validPrior.length;
  const avg = Math.round(rawAvg);
  const diffPct = Math.round(((currentHours - rawAvg) / rawAvg) * 100);

  if (Math.abs(diffPct) >= ANOMALY_THRESHOLD_PCT) {
    const sign = diffPct > 0 ? "+" : "";
    return {
      isAnomaly: true,
      avg,
      diffPct,
      message: `本月總工時（${currentHours.toLocaleString("en-US")} hr）與近期平均（${avg.toLocaleString("en-US")} hr）差異達 ${sign}${diffPct}%，請再次確認位數是否正確（送出後即鎖定）`,
    };
  }

  return { isAnomaly: false, avg, diffPct, message: null };
}

/**
 * 判斷指定日期（YYYY-MM-DD）是否落在目標 ISO 年度／週次之外。
 * 若日期空白或格式無效則回傳 false，避免誤報提醒。
 */
export function isDateOutsideISOWeek(
  dateYmd: string,
  targetYear: number,
  targetWeek: number
): boolean {
  if (!dateYmd || !Number.isInteger(targetYear) || !Number.isInteger(targetWeek)) {
    return false;
  }
  const match = YMD_RE.exec(dateYmd.trim());
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const localDate = new Date(year, month - 1, day);
  // 拒絕跨月溢位的非法日期（例如 2026-02-31）
  if (
    localDate.getFullYear() !== year ||
    localDate.getMonth() !== month - 1 ||
    localDate.getDate() !== day
  ) {
    return false;
  }

  const week = getISOWeek(localDate);
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() + 4 - (utc.getUTCDay() || 7));
  const isoYear = utc.getUTCFullYear();

  return isoYear !== targetYear || week !== targetWeek;
}

/**
 * 取得指定 ISO 年度／週次的週一至週日 YYYY-MM-DD 範圍。
 */
export function getISOWeekDateRange(
  year: number,
  week: number
): { startYmd: string; endYmd: string } {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Dow = jan4.getUTCDay() || 7;
  const week1MonMs = jan4.getTime() - (jan4Dow - 1) * 86_400_000;
  const targetMon = new Date(week1MonMs + (week - 1) * 7 * 86_400_000);
  const targetSun = new Date(targetMon.getTime() + 6 * 86_400_000);

  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;

  return { startYmd: fmt(targetMon), endYmd: fmt(targetSun) };
}
