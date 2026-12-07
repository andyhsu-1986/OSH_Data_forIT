/**
 * 週報版面的判讀規則。
 *
 * 這裡只處理「純資料」——輸入是二維字串陣列，不碰 ExcelJS，
 * 所以每條規則都能單獨測試。實際讀檔在 index.ts。
 *
 * 規則來源：實際拆解 45 份各廠週報（2025、2026 各廠最新一份）歸納而得，
 * 詳見 CLAUDE.md「週報 Excel 格式」。
 */

import { looksLikeDateValue } from "./cells";

/** 目前支援匯入的表單。職災與人力月報不在其中，原因見下方規則註解 */
export type FormType = "hazard" | "contractor" | "training";

export interface SheetMatch {
  form: FormType;
  /** 由分頁本身決定、資料列裡沒有的欄位（例如內部／外部）*/
  preset: Record<string, string>;
}

/**
 * 分頁對應規則。
 *
 * **一律不看編號**（「一、」「二、」）。已確認各廠的編號並不一致：
 * 多數廠的職災說明在「七、」，但有一份在「五、」，
 * 而該份的「七、」是隱患排查。用描述文字比對才可靠。
 */
const SHEET_RULES: { test: (name: string) => boolean; match: SheetMatch | null }[] = [
  // 隱患／安衛檢查：內部與外部進同一張表，差在 inspectionSource
  { test: (n) => /內部/.test(n) && /隱患排查|安衛檢查|安全衛生檢查/.test(n),
    match: { form: "hazard", preset: { inspectionSource: "內部" } } },
  { test: (n) => /外部/.test(n) && /隱患排查|安衛檢查|安全衛生檢查/.test(n),
    match: { form: "hazard", preset: { inspectionSource: "外部" } } },

  { test: (n) => /承攬作業/.test(n), match: { form: "contractor", preset: {} } },

  { test: (n) => /教育訓練/.test(n) && /員工/.test(n),
    match: { form: "training", preset: { targetAudience: "員工" } } },
  { test: (n) => /教育訓練/.test(n) && /承攬商/.test(n),
    match: { form: "training", preset: { targetAudience: "承攬商" } } },
  // 有一份週報的訓練只有一張表、沒有標明對象，對象改由資料列的欄位決定
  { test: (n) => /教育訓練/.test(n), match: { form: "training", preset: {} } },

  // 沒標明內部／外部的隱患表（有一份週報是這樣），來源留空由使用者判斷，
  // 不可預設成「內部」——猜錯會讓外部稽核缺失被當成自主巡檢
  { test: (n) => /隱患排查|安衛檢查|安全衛生檢查|矯正預防措施/.test(n),
    match: { form: "hazard", preset: {} } },

  /**
   * 職災與虛驚**刻意不匯入**（經使用者決定）。
   *
   * 週報的職災資料有三個缺口，都會讓安全指標偏低：
   *   1. 沒有「失能損失日數」欄位，而 SR 完全靠這個數字。
   *   2.「結果」欄只寫「1傷」，分不出輕傷／失能／死亡，而 FR 只計失能件數。
   *   3. 過往許多職災登記在另一套系統，週報漏填。
   * 匯入後算出的 FR／SR 會顯著低於實際，讓廠區看起來比真實情況安全。
   * 寧可留白顯示「—」，也不要一個看似有資料的錯數字。
   *
   * 欄位對應的實作曾經寫好過，需要時可從 git 歷史取回（commit 1f750fa）。
   */
  { test: (n) => /虛驚|職災說明|職業災害/.test(n), match: null },

  // 人力配置月報是表格式填寫表單、不是清單，沒有標題列可定位，
  // 需要另一套讀法。經使用者決定暫不匯入。
  { test: (n) => /人力配置/.test(n), match: null },

  // 統計表與雜項分頁：明確略過，不當成解析失敗
  { test: (n) => /工傷數據|季報|彙整/.test(n), match: null },
  { test: (n) => /^(Sheet\d*|工作表\d*)$/i.test(n), match: null },
];

/**
 * 判斷這個分頁對應哪張表單。
 * @returns 對應規則；`null` 代表「刻意略過」；`undefined` 代表「認不得」。
 */
export function matchSheet(sheetName: string): SheetMatch | null | undefined {
  const name = sheetName.replace(/\s+/g, "");
  for (const rule of SHEET_RULES) {
    if (rule.test(name)) return rule.match;
  }
  return undefined;
}

/**
 * 找出標題列。
 *
 * 不能固定用第幾列：各分頁的標題列位置不同（隱患排查在第 10 列、
 * 承攬作業在第 4 列）。上方還有一塊月度統計區，裡面同樣有「起始日期」
 * 這種字樣，很容易誤判。
 *
 * 判斷方式：該列含「日期」字樣、有足夠多的非空格、
 * 但**不含任何日期「值」**——統計區那幾列的內容是真的日期，標題列不是。
 */
export function findHeaderRow(grid: string[][], maxScan = 20): number {
  let best = -1;
  let bestUnique = 0;

  for (let r = 0; r < Math.min(maxScan, grid.length); r++) {
    const cells = grid[r] ?? [];
    const filled = cells.filter(Boolean);
    if (filled.length < 5) continue;
    if (filled.some(looksLikeDateValue)) continue;
    if (!cells.some((x) => x.includes("日期"))) continue;

    // 說明文字列是合併儲存格，同一段話會重複出現好幾格，相異值只有一兩個；
    // 標題列則是一整排不同的欄名。用「相異值夠多」判斷比用字串長度可靠——
    // 標題列裡確實有「預防措施(未來不再發生之措施)」這種長欄名。
    //
    // 門檻是 4 不是 5：承攬作業管理那張表只有四個欄位
    // （違規日期／承攬商名稱／違規情形／違規處置及改善方式）。
    // 訂 5 會讓全部 51 個承攬分頁都解析不到，實測踩過。
    const unique = new Set(filled).size;
    if (unique < 4) continue;

    if (unique > bestUnique) {
      best = r;
      bestUnique = unique;
    }
  }
  return best;
}

/**
 * 把標題列轉成「欄位名 → 欄索引」。
 *
 * 合併儲存格會讓同一個欄名連續出現好幾次（「隱患描述」橫跨三欄），
 * 一律取**第一個**出現的位置。
 */
export function mapHeaders(headerRow: string[]): Map<string, number> {
  const map = new Map<string, number>();
  headerRow.forEach((raw, i) => {
    const name = raw.replace(/\s+/g, "");
    if (!name || map.has(name)) return;
    map.set(name, i);
  });
  return map;
}

export type SkipReason = "範例列" | "空白列" | "無日期" | "非目標年度";

export interface ExtractedRow {
  /** 原始列號（1 起算），預覽頁要顯示給使用者看 */
  rowNumber: number;
  cells: string[];
}

export interface ExtractResult {
  rows: ExtractedRow[];
  skipped: { rowNumber: number; reason: SkipReason }[];
}

/**
 * 取出標題列以下的資料列。
 *
 * @param dateCol 日期欄的索引；該格沒有合法日期的列會被跳過。
 *                週報最右邊常有殘留的格式或零星註記，用日期當必要欄位最準。
 * @param blankRunToStop 連續多少空白列就視為資料結束。
 *                不能靠 rowCount：有些分頁整張表都套了格式，
 *                rowCount 會回報一百多萬列。
 */
export interface ExtractOptions {
  /**
   * 只收這一年的資料。週報是「從一月累積到當週」，偶爾夾帶跨年度的
   * 殘留列（前一年發現、今年才結案）。指定年度可確保匯入範圍與
   * 使用者選的年度一致，不會安靜地多匯入別年的資料。
   */
  targetYear?: number;
  /** 從日期字串取出年份；由呼叫端提供，避免這層依賴日期解析的實作 */
  getYear?: (text: string) => number | null;
  blankRunToStop?: number;
}

export function extractRows(
  grid: string[][],
  headerRowIndex: number,
  dateCol: number,
  isValidDate: (text: string) => boolean,
  options: ExtractOptions | number = {}
): ExtractResult {
  // 舊呼叫方式是第五個參數直接傳數字，保留相容
  const opts: ExtractOptions = typeof options === "number" ? { blankRunToStop: options } : options;
  const blankRunToStop = opts.blankRunToStop ?? 30;
  const rows: ExtractedRow[] = [];
  const skipped: { rowNumber: number; reason: SkipReason }[] = [];
  let blankRun = 0;

  for (let r = headerRowIndex + 1; r < grid.length; r++) {
    const cells = grid[r] ?? [];
    const rowNumber = r + 1;

    // 廠區習慣把項次先編好（379、380、381…），所以整列其實是空的、
    // 只有第一欄有序號。這種列要算成空白，否則會在預覽頁洗出幾千筆
    // 「無日期」，把真正需要看的問題淹掉。
    const isBlank = cells.every((c) => !c) || cells.slice(1).every((c) => !c);
    if (isBlank) {
      blankRun++;
      if (blankRun >= blankRunToStop) break;
      continue;
    }
    blankRun = 0;

    // 範本自帶的示範列。內容是假的（「設備護罩鬆動」「滅火器失效」），
    // 有些廠的檔案有、有些沒有，所以不能固定跳過前幾列。
    if (/^ex\d*$/i.test(cells[0] ?? "")) {
      skipped.push({ rowNumber, reason: "範例列" });
      continue;
    }

    const dateText = cells[dateCol] ?? "";
    if (!isValidDate(dateText)) {
      skipped.push({ rowNumber, reason: "無日期" });
      continue;
    }

    if (opts.targetYear !== undefined && opts.getYear) {
      const year = opts.getYear(dateText);
      if (year !== null && year !== opts.targetYear) {
        skipped.push({ rowNumber, reason: "非目標年度" });
        continue;
      }
    }

    rows.push({ rowNumber, cells });
  }

  return { rows, skipped };
}
