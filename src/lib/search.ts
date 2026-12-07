/**
 * 列表 API 的共用關鍵字搜尋。
 *
 * 為什麼要做在後端：清單是分頁的（見 `pagination.ts`），
 * 若在前端篩「已載入的那幾頁」，使用者會把「沒搜到」當成「系統裡沒有這筆」——
 * 在職安系統上那等於漏看缺失。關鍵字一律送到資料庫比對全部資料。
 *
 * 呼叫端負責決定「哪些欄位可以被搜」，這裡不預設任何欄位名，
 * 避免把某張表的欄位偷偷帶到另一張表上。
 */

/**
 * 關鍵字長度上限。
 *
 * 超過就截斷而不是報錯——輸入框被貼進一整段文字時，
 * 使用者要的是「幫我找」，不是一個看不懂的錯誤訊息。
 */
export const MAX_KEYWORD_LENGTH = 100;

/** 單一文字欄位的比對條件 */
interface FieldContains {
  contains: string;
  mode: "insensitive";
}

/** 單一日期欄位的區間條件（含起、不含迄） */
interface FieldDateRange {
  gte: Date;
  lt: Date;
}

/** 關鍵字條件；直接展開進 Prisma 的 `where` 使用 */
export interface KeywordFilter {
  OR: Record<string, FieldContains | FieldDateRange>[];
}

/** 日期關鍵字換算出來的區間 */
export interface DateRange {
  gte: Date;
  lt: Date;
}

/**
 * 解析 query string 的關鍵字。
 *
 * 前後空白去掉；空字串、只有空白、未提供一律回傳 null（代表不過濾）。
 * 回傳 null 而不是空字串，是為了讓呼叫端只需判斷一次。
 */
export function parseKeyword(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  return trimmed.slice(0, MAX_KEYWORD_LENGTH);
}

/**
 * 把全形數字與全形分隔符號換成半形。
 *
 * 中文輸入法很容易打出「２０２６－０３」。不正規化的話那串字不會被認成日期，
 * 系統只會拿它去比對文字欄位、回傳零筆，使用者會以為那個月沒有缺失。
 */
function toHalfWidth(input: string): string {
  return input.replace(/[！-～。／]/g, (ch) => {
    if (ch === "。") return ".";   // 。
    if (ch === "／") return "/";   // ／
    return String.fromCharCode(ch.charCodeAt(0) - 0xfee0);
  });
}

/**
 * 把「看起來像日期」的關鍵字換算成查詢區間。
 *
 * 接受年、年月、年月日三種精度；分隔符號 `-` `/` `.` 都收，也接受完全不加分隔的
 * `20260305`——畫面上的日期顯示成 `2026/03/05`，而使用者也常直接打八碼，
 * 只認一種寫法的話他會以為系統查不到那天的缺失。全形數字會先轉半形。
 *
 * | 輸入 | 涵蓋範圍 |
 * |---|---|
 * | `2026` | 整年 |
 * | `2026-03`、`2026/3`、`202603` | 整個 3 月 |
 * | `2026-03-05`、`2026/3/5`、`20260305` | 那一天 |
 *
 * **區間一律以台北時間（UTC+8）計算，含起不含迄。**
 *
 * 這件事踩過兩次，寫清楚：資料庫裡同一個「日期」有兩種存法——
 *   - 線上表單填的走 `z.coerce.date("2026-03-05")` → 存 `2026-03-05T00:00:00Z`
 *   - 週報批次匯入走 `cells.ts` 的 `stripTime()`（`new Date(y, m, d)`）
 *     → 在台北的機器上存成 `2026-03-04T16:00:00Z`
 * 兩者差 8 小時，但畫面上都顯示成 2026/03/05。
 *
 * 用 UTC 午夜當區間只涵蓋得到前者，**週報匯入的幾萬筆歷史資料會整批搜不到日期**；
 * 用伺服器本地時間則在 UTC 以西的機器上連前者都會漏抓。
 * 固定在 UTC+8 兩種都涵蓋得到（`[前一日 16:00Z, 當日 16:00Z)`），
 * 而且不受伺服器時區影響——本系統的業務與使用者都在台灣。
 *
 * 不是日期就回傳 null（例如「護欄」「2026-13」「2026-02-31」）。
 */
export function parseDatePrefix(keyword: string): DateRange | null {
  const text = toHalfWidth(keyword).trim();

  // 有分隔符號的寫法；或完全不加分隔的 YYYYMM / YYYYMMDD
  const m =
    /^(\d{4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/.exec(text) ??
    /^(\d{4})(\d{2})(\d{2})?$/.exec(text);
  if (m === null) return null;

  const year = Number(m[1]);
  // 業務資料不會出現這個範圍以外的年份；放寬只會讓誤打的數字被當成日期
  if (year < 1900 || year > 2999) return null;

  if (m[2] === undefined) {
    return { gte: taipei(year, 1, 1), lt: taipei(year + 1, 1, 1) };
  }

  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;

  if (m[3] === undefined) {
    return month === 12
      ? { gte: taipei(year, 12, 1), lt: taipei(year + 1, 1, 1) }
      : { gte: taipei(year, month, 1), lt: taipei(year, month + 1, 1) };
  }

  const day = Number(m[3]);
  if (day < 1 || day > 31) return null;

  // Date 會把 2026-02-31 默默捲到 3 月 3 日。不擋的話，
  // 使用者打錯日期會拿到另一天的資料卻毫無察覺。
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }

  return { gte: taipei(year, month, day), lt: taipei(year, month, day + 1) };
}

/** 台北時間（UTC+8）的午夜。月份用 1–12，不是 0–11；日可以溢位，會自動進位。 */
function taipei(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day) - TAIPEI_OFFSET_MS);
}

/**
 * 台北固定 UTC+8，沒有日光節約時間，所以可以用固定位移。
 * 換成其他有日光節約的時區時這個寫法就不成立。
 */
const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

/**
 * 組出「任一欄位符合關鍵字」的查詢條件。
 *
 * 文字欄位比對「含有」；若關鍵字本身看起來是日期（見 `parseDatePrefix`），
 * 額外把 `dateFields` 的日期區間條件也加進同一組 OR。
 * 兩者放在同一個 OR 陣列是刻意的——分成兩個 `OR` 鍵，後者會覆蓋前者。
 *
 * 沒有關鍵字（或沒給欄位）時回傳空物件，展開進 `where` 等於沒有這個條件，
 * 呼叫端不必再寫一次 if。
 *
 * 注意：Prisma 的 `contains` 不會把值裡的 `%` 與 `_` 當成一般字元，
 * 使用者輸入這兩個符號時比對範圍會變寬。查詢有參數化、不會有注入問題，
 * 而且在職安系統上「找到太多」比「漏掉」安全，因此不另外處理。
 */
export function buildKeywordFilter(
  keyword: string | null,
  fields: readonly string[],
  dateFields: readonly string[] = []
): KeywordFilter | Record<string, never> {
  if (keyword === null) return {};

  const conditions: Record<string, FieldContains | FieldDateRange>[] = fields.map((field) => ({
    [field]: { contains: keyword, mode: "insensitive" as const },
  }));

  const range = dateFields.length > 0 ? parseDatePrefix(keyword) : null;
  if (range !== null) {
    for (const field of dateFields) {
      conditions.push({ [field]: { gte: range.gte, lt: range.lt } });
    }
  }

  if (conditions.length === 0) return {};
  return { OR: conditions };
}
