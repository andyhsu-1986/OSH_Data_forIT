import { getISOWeek } from "@/data/formOptions";
import { toTaipeiCalendar } from "@/lib/taipeiTime";

/** 平台正式資料起始年度（下拉選單最早年份） */
export const PLATFORM_START_YEAR = 2025;

/**
 * 取得全站統一的年度下拉選單（由新到舊）。
 * 2026 年僅回傳 [2026, 2025]；2027 年元旦起自動延伸納入 2027 年，免改程式碼。
 */
export function getPlatformYearOptions(now: Date = new Date()): number[] {
  const taipeiYear = toTaipeiCalendar(now).year;
  const maxYear = Math.max(2026, taipeiYear);
  const years: number[] = [];
  for (let y = maxYear; y >= PLATFORM_START_YEAR; y--) {
    years.push(y);
  }
  return years;
}

/**
 * 取得指定日期所屬的 ISO 8601 週年。
 * 例如 2025-12-29 屬於 ISO 2026 年第 1 週；2027-01-01 屬於 ISO 2026 年第 53 週。
 */
export function getISOWeekYear(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  return d.getUTCFullYear();
}

/**
 * 取得指定時間在台北日曆（UTC+8）下所屬的 ISO 週年與 ISO 週次。
 */
export function getTaipeiISOWeekInfo(now: Date = new Date()): {
  isoYear: number;
  isoWeek: number;
} {
  const { year, month, day } = toTaipeiCalendar(now);
  const localCal = new Date(year, month - 1, day);
  return {
    isoYear: getISOWeekYear(localCal),
    isoWeek: getISOWeek(localCal),
  };
}
