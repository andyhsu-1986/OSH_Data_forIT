import { toTaipeiCalendar } from "@/lib/taipeiTime";

/** 每月 25 日起開放填報當月人力配置月報（避免月初尚未結算工時就送出鎖定） */
export const CURRENT_MONTH_OPEN_DAY = 25;

const MONTH_KEY_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export interface ReportMonthAvailability {
  allowed: boolean;
  reason: "ok" | "invalid" | "future" | "current_not_open";
  message: string | null;
}

function formatMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** 對 YYYY-MM 字串加減整數個月（正確跨年） */
export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const m = MONTH_KEY_RE.exec(monthKey.trim());
  if (!m) return monthKey;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const d = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  return formatMonthKey(d.getUTCFullYear(), d.getUTCMonth() + 1);
}

/**
 * 取得人力配置月報預設申報月份：固定帶入「上一個已結算月份」（台北時間）。
 * 例如 2026-12-07 → "2026-11"；2026-01-05 → "2025-12"。
 */
export function getDefaultReportMonth(now: Date = new Date()): string {
  const { year, month } = toTaipeiCalendar(now);
  return shiftMonthKey(formatMonthKey(year, month), -1);
}

/**
 * 取得目前允許填報的最大月份：
 * - 每月 25 日起開放當月（YYYY-MM）
 * - 每月 1～24 日僅開放至上個月（避免當月工時未結算先送出遭鎖定）
 */
export function getMaxSelectableReportMonth(now: Date = new Date()): string {
  const { year, month, day } = toTaipeiCalendar(now);
  const currentKey = formatMonthKey(year, month);
  return day >= CURRENT_MONTH_OPEN_DAY ? currentKey : shiftMonthKey(currentKey, -1);
}

/**
 * 檢查指定申報月份目前是否開放填報（前端表單與後端 POST API 共用同一套規則）。
 */
export function evaluateReportMonthAvailability(
  reportMonth: string,
  now: Date = new Date()
): ReportMonthAvailability {
  const trimmed = (reportMonth ?? "").trim();
  if (!MONTH_KEY_RE.test(trimmed)) {
    return {
      allowed: false,
      reason: "invalid",
      message: "申報月份格式必須為 YYYY-MM（例如：2026-11）",
    };
  }

  const { year, month, day } = toTaipeiCalendar(now);
  const currentKey = formatMonthKey(year, month);
  const prevKey = shiftMonthKey(currentKey, -1);

  if (trimmed > currentKey) {
    return {
      allowed: false,
      reason: "future",
      message: `不可提前申報未來月份（${trimmed}），請選擇已結算月份（例如 ${prevKey}）。`,
    };
  }

  if (trimmed === currentKey && day < CURRENT_MONTH_OPEN_DAY) {
    return {
      allowed: false,
      reason: "current_not_open",
      message: `${currentKey} 工作總工時尚未結算，當月月報將於每月 ${CURRENT_MONTH_OPEN_DAY} 日起開放填報；若要申報上月請選擇 ${prevKey}。`,
    };
  }

  return { allowed: true, reason: "ok", message: null };
}

/**
 * 取得指定統計年度中，儀表板應催報的「最近已結算月份」：
 * - 當年 2～12 月：催報上個月（如 12 月催 11 月，絕不在月初誤催未結束的當月）
 * - 當年 1 月：該年度尚無已結算月份，回傳 null
 * - 過去年度：回傳該年度最後一月（YYYY-12）
 * - 未來年度：回傳 null
 */
export function getOverdueMonthlyReportTarget(
  year: number,
  now: Date = new Date()
): string | null {
  const { year: curYear, month: curMonth } = toTaipeiCalendar(now);
  if (year > curYear) return null;
  if (year < curYear) return `${year}-12`;
  if (curMonth <= 1) return null;
  return formatMonthKey(year, curMonth - 1);
}

/**
 * 取得同期比較（YoY）的預設基準月份：
 * - 當年 2～12 月：預設比較最近已結算完整月份（上個月），避免月初僅過數日造成數據失真
 * - 當年 1 月：退回 YYYY-01
 * - 過去年度：回傳 YYYY-12
 */
export function getLastSettledMonthKey(
  year: number,
  now: Date = new Date()
): string {
  const { year: curYear, month: curMonth } = toTaipeiCalendar(now);
  if (year < curYear) return `${year}-12`;
  if (year > curYear) return `${year}-01`;
  const targetMonth = curMonth > 1 ? curMonth - 1 : 1;
  return formatMonthKey(year, targetMonth);
}
