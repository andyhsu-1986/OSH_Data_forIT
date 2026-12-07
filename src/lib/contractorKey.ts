/**
 * 承攬商名稱的比對鍵。
 *
 * 承攬商名稱是自由文字，同一家在 43 個廠可能被寫成「宜林」「宜林營造」
 * 「宜林營造(股)」「宜林營造股份有限公司」。畫面上要保留填報員原本打的字，
 * 但統計時必須認得出這是同一家 —— 否則永遠回答不了
 * 「哪一家承攬商最常出事」，而那正是能改變承攬商行為的資訊。
 *
 * 做法：另外算一個正規化的鍵存起來，統計時用鍵分組、顯示時用原名。
 * **不做模糊比對**：只處理明確可去除的寫法差異，不猜。
 * 把兩家不同的公司誤併成一家，比分成兩筆更糟。
 */

/** 公司組織型態的後綴，對「是不是同一家」沒有辨識作用（同時涵蓋台灣與大陸常見寫法） */
const SUFFIXES = [
  "股份有限公司", "有限責任公司", "有限责任公司",
  "集團有限公司", "集团有限公司", "有限合夥企業", "有限合伙企业",
  "有限公司", "股份公司", "責任公司", "责任公司",
  "企業社", "企业社", "工程行", "商行", "集團", "集团", "公司",
  "(股)", "（股）", "(有)", "（有）",
];

/**
 * 算出比對鍵。
 *
 * 處理項目：
 *   - 去除所有空白（含全形空白）
 *   - 全形英數字轉半形
 *   - 「台」統一為「臺」（同一家公司兩種寫法很常見）
 *   - 去除括號與組織型態後綴
 *   - 英文字母轉小寫
 */
export function contractorKey(name: string): string {
  if (!name) return "";

  let k = name
    .replace(/[\s　]/g, "")
    // 全形英數字 → 半形
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/台/g, "臺")
    .toLowerCase();

  // 後綴可能疊加（「○○工程行有限公司」），重複去到不能再去為止
  let changed = true;
  while (changed) {
    changed = false;
    for (const suffix of SUFFIXES) {
      const s = suffix.toLowerCase();
      if (k.length > s.length && k.endsWith(s)) {
        k = k.slice(0, -s.length);
        changed = true;
      }
    }
  }

  // 去掉剩餘的括號與其內容（多半是分公司或備註）
  k = k.replace(/[（(][^）)]*[）)]/g, "");

  return k.replace(/[·・．.\-─－—_]/g, "").trim();
}

/**
 * 兩個名稱是否指向同一家承攬商。
 * 鍵為空字串時一律視為不同 —— 空白不該跟任何東西相等。
 */
export function isSameContractor(a: string, b: string): boolean {
  const ka = contractorKey(a);
  const kb = contractorKey(b);
  return ka !== "" && ka === kb;
}
