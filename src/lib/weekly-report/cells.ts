/**
 * 週報儲存格的值正規化。
 *
 * ExcelJS 讀回來的值型別很雜：字串、數字、Date、公式物件、
 * 富文字物件，還有算壞的無效日期。這裡統一轉成好處理的形式。
 */

/** 合併儲存格會讓同一個值在相鄰欄重複出現，比對時要先正規化空白 */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";

  if (value instanceof Date) {
    return isNaN(value.getTime()) ? "" : toISODate(value);
  }

  if (typeof value === "object") {
    const v = value as Record<string, unknown>;

    // 富文字：{ richText: [{ text }, ...] }
    if (Array.isArray(v.richText)) {
      return v.richText.map((t) => String((t as { text?: unknown }).text ?? "")).join("").trim();
    }

    // 公式：{ formula, result } 或 { sharedFormula, result }
    // 只取算好的結果；沒有 result 的（例如 sharedFormula 未快取）視為空值，
    // 不可回傳公式字串本身，否則會把 "C7" 當成資料存進去。
    if ("result" in v) return cellText(v.result);
    if ("formula" in v || "sharedFormula" in v) return "";

    // 超連結：{ text, hyperlink }
    if (typeof v.text === "string") return v.text.trim();

    return "";
  }

  return String(value).replace(/\s+/g, " ").trim();
}

/** yyyy-MM-dd（用本地時間，避免時區把日期推前一天） */
export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * 解析日期。週報裡的日期格式不統一：真正的 Date、ISO 字串、
 * 民國年、以及 2026/1/5 這類斜線寫法都有。
 *
 * @returns 合法日期回傳 Date；無法解析或明顯不合理時回傳 null。
 */
export function parseDate(value: unknown): Date | null {
  if (value instanceof Date) return isNaN(value.getTime()) ? null : stripTime(value);

  if (typeof value === "object" && value !== null) {
    const v = value as Record<string, unknown>;
    if ("result" in v) return parseDate(v.result);
  }

  const raw = cellText(value);
  if (!raw) return null;

  // 2026-01-05 / 2026/1/5 / 2026.1.5
  const m = raw.match(/^(\d{2,4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) {
    const [, y, mo, d] = m;
    let year = Number(y);
    // 兩碼或三碼多半是民國年（115 年 = 2026 年）
    if (year < 1911) year += 1911;
    const dt = new Date(year, Number(mo) - 1, Number(d));
    return isSane(dt) ? dt : null;
  }

  const dt = new Date(raw);
  return isNaN(dt.getTime()) ? null : (isSane(dt) ? stripTime(dt) : null);
}

/** 只留日期不留時間，避免同一天因時分秒不同被當成不同值 */
function stripTime(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * 擋掉明顯不合理的年份。週報資料最早是 2021 年，
 * 而 Excel 常見的誤植會產生 1900 或 2100 年這種值。
 */
function isSane(d: Date): boolean {
  const y = d.getFullYear();
  return y >= 2000 && y <= new Date().getFullYear() + 1;
}

/** 這格看起來是不是「日期值」（用來排除上方的月度統計區）*/
export function looksLikeDateValue(text: string): boolean {
  if (!text) return false;
  return (
    /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(text) ||
    /^\d{1,2}月$/.test(text) ||
    /^\d{4}年$/.test(text) ||
    /^[A-Z][a-z]{2} [A-Z][a-z]{2} \d/.test(text) ||
    /Invalid Date/i.test(text)
  );
}

/** 純數字（含小數、負數、千分位） */
export function looksNumeric(text: string): boolean {
  return /^-?[\d,]+(\.\d+)?$/.test(text);
}

/** 把數字欄位轉成 number；轉不出來回傳 null（不可用 0 代替）*/
export function parseNumber(value: unknown): number | null {
  const raw = cellText(value).replace(/,/g, "");
  if (!raw || !/^-?\d+(\.\d+)?$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}
