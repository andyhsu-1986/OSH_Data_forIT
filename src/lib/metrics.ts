/**
 * 職災統計指標的共用算式。
 *
 * 原本寫在 `/api/dashboard/summary/route.ts` 裡面，沒有匯出，
 * 因此無法單獨測試。這裡抽出來讓算式可以被測試涵蓋 —— 這兩個數字
 * 會直接影響主管對廠區風險的判斷，算錯不會有任何錯誤訊息，
 * 只會安靜地顯示一個錯的數字。
 */

/** 法規公式的基準工時（百萬工時） */
export const MILLION = 1_000_000;

/** 台灣職安法／ANSI Z16.1 死亡事故法定計列損失日數 */
export const FATALITY_LOST_DAYS = 6000;

/**
 * 判斷事件等級是否計入失能傷害頻率（FR）分子。
 * 依法規定義，失能傷害包含死亡與各級失能傷害，不含輕傷與虛驚。
 */
export function isDisablingForRate(level: string): boolean {
  return level === "失能" || level === "死亡";
}

/**
 * 取得單筆職災事件於失能傷害嚴重率（SR）計算中的有效損失日數：
 * - 死亡：固定計列法定 6,000 日（相容舊資料若曾存為 0 或 null）
 * - 失能：取實際填報的失能損失日數（非負整數）
 * - 輕傷／虛驚：0 日
 */
export function effectiveIncidentLostDays(
  level: string,
  disabledDays: number | null | undefined
): number {
  if (level === "死亡") {
    const n = typeof disabledDays === "number" && Number.isFinite(disabledDays) ? disabledDays : 0;
    return n > 0 ? n : FATALITY_LOST_DAYS;
  }
  if (level === "失能") {
    const n = typeof disabledDays === "number" && Number.isFinite(disabledDays) ? disabledDays : 0;
    return n > 0 ? n : 0;
  }
  return 0;
}

/**
 * 依「每百萬工時」換算比率。
 *
 * FR（失能傷害頻率）= (失能件數 + 死亡件數) × 1,000,000 ÷ 總經歷工時
 * SR（失能傷害嚴重率）= 總損失日數（含死亡每件 6,000 日）× 1,000,000 ÷ 總經歷工時
 *
 * 兩者只差在分子，所以共用同一支函式。
 *
 * @param numerator     FR 傳失能含死亡件數；SR 傳總損失日數
 * @param workManHours  該範圍的總經歷工時
 * @returns 四捨五入到小數點後兩位；**工時未申報或不合法時回傳 `null`**
 *
 * 回傳 `null` 而不是 `0` 是刻意的：「該廠沒申報工時」與「該廠零災害」
 * 是完全不同的兩件事，畫面上前者顯示「—」、後者顯示「0」。
 * 若把未申報當成 0，主管會把資料缺漏誤判成安全表現良好。
 */
export function rate(numerator: number, workManHours: number): number | null {
  if (!workManHours || workManHours <= 0) return null;
  return +((numerator * MILLION) / workManHours).toFixed(2);
}
