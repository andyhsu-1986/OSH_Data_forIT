/**
 * 台北時間（UTC+8，無日光節約）統一日期邊界工具。
 *
 * 資料庫中的業務日期有兩種既有存法（見 CLAUDE.md D2）：
 * - 線上表單（z.coerce.date("2026-03-05")）→ 2026-03-05T00:00:00Z
 * - 週報匯入（stripTime 本地午夜）        → 2026-03-04T16:00:00Z
 *
 * 因此凡涉及日／月／年邊界、逾期基準日、報表匯出區間與年度彙整，
 * 一律固定使用台北時間（UTC+8），確保部署於 UTC 雲端主機與台灣本機結果完全一致。
 */

export const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * 解析 YYYY-MM-DD 為台北時間當日 00:00:00 的 Date（對應前一日 16:00:00Z）。
 * 嚴格驗證曆法合法性：拒絕如 "2026-99-99"、"2026-02-30" 等無效日期。
 */
export function taipeiDateStart(ymd: string): Date | null {
  const m = YMD_RE.exec(ymd.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return new Date(Date.UTC(year, month - 1, day) - TAIPEI_OFFSET_MS);
}

/** 取得 [start 00:00+08:00, end 隔日 00:00+08:00) 的左閉右開區間。 */
export function taipeiDateRange(
  startYmd: string,
  endYmd: string
): { gte: Date; lt: Date } | null {
  const gte = taipeiDateStart(startYmd);
  const endStart = taipeiDateStart(endYmd);
  if (!gte || !endStart || gte.getTime() > endStart.getTime()) return null;
  return { gte, lt: new Date(endStart.getTime() + DAY_MS) };
}

/** 取得整年 [YYYY-01-01 00:00+08:00, (YYYY+1)-01-01 00:00+08:00) 區間。 */
export function taipeiYearRange(year: number): { gte: Date; lt: Date } {
  return {
    gte: new Date(Date.UTC(year, 0, 1) - TAIPEI_OFFSET_MS),
    lt: new Date(Date.UTC(year + 1, 0, 1) - TAIPEI_OFFSET_MS),
  };
}

/** 將任意時間戳轉為「台北日曆」的年月日元件（不受伺服器主機時區影響）。 */
export function toTaipeiCalendar(d: Date | string): { year: number; month: number; day: number } {
  const src = d instanceof Date ? d : new Date(d);
  const shifted = new Date(src.getTime() + TAIPEI_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

/** 取得台北時間今天 00:00:00 對應的 Date（逾期判斷基準）。 */
export function taipeiTodayStart(now: Date = new Date()): Date {
  const { year, month, day } = toTaipeiCalendar(now);
  return new Date(Date.UTC(year, month - 1, day) - TAIPEI_OFFSET_MS);
}

/** 取得台北時間今天 YYYY-MM-DD 字串（避免 UTC 午夜前 8 小時預設帶成昨天）。 */
export function taipeiTodayYmd(now: Date = new Date()): string {
  const { year, month, day } = toTaipeiCalendar(now);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** 取得某筆紀錄在台北日曆所屬的年度（2025-12-31T16:00:00Z → 2026）。 */
export function taipeiYearOf(d: Date | string): number {
  return toTaipeiCalendar(d).year;
}

/** 取得某筆紀錄在台北日曆所屬的 YYYY-MM（2026-02-28T16:00:00Z → "2026-03"）。 */
export function taipeiMonthKey(d: Date | string): string {
  const { year, month } = toTaipeiCalendar(d);
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** 以整數天數位移一個基準時間（用於「7 日內到期」等區間）。 */
export function taipeiAddDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * DAY_MS);
}
