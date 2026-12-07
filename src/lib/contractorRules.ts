import { getPlantRegion } from "./plants";

export interface PlantCurrency {
  code: "TWD" | "RMB";
  symbol: "NT$" | "RMB";
  label: "新台幣" | "人民幣";
}

const TWD_CURRENCY: PlantCurrency = { code: "TWD", symbol: "NT$", label: "新台幣" };
const RMB_CURRENCY: PlantCurrency = { code: "RMB", symbol: "RMB", label: "人民幣" };

/**
 * 依廠區所屬區域決定罰款幣別：大陸 14 廠為人民幣（RMB），台灣 29 廠與預設為新台幣（NT$）。
 */
export function getPlantCurrency(plantId?: string | null): PlantCurrency {
  return getPlantRegion((plantId ?? "").trim()) === "大陸區"
    ? RMB_CURRENCY
    : TWD_CURRENCY;
}

/**
 * 格式化單筆承攬商罰款金額（自動依廠區標示 NT$ 或 RMB；空值或 0 顯示「—」）。
 */
export function formatPlantFine(amount: unknown, plantId?: string | null): string {
  if (amount === null || amount === undefined || amount === "") return "—";
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return "—";
  const { symbol } = getPlantCurrency(plantId);
  return `${symbol} ${num.toLocaleString("zh-TW")}`;
}

/**
 * 處置措施是否涉及罰款／罰金（同時相容繁體與簡體寫法）。
 */
export function isFineAction(actionTaken: string): boolean {
  const s = (actionTaken ?? "").trim();
  return (
    s.includes("罰款") ||
    s.includes("罰金") ||
    s.includes("罚款") ||
    s.includes("罚金")
  );
}

/**
 * 重大處分清單（同時支援繁體與簡體字典選項，供 Prisma `{ in }` 查詢與聚合共用）。
 */
export const SEVERE_CONTRACTOR_ACTIONS = [
  "停工改善",
  "終止承攬合約",
  "终止承揽合约",
  "終止合約",
  "终止合约",
] as const;

const SEVERE_SET = new Set<string>(SEVERE_CONTRACTOR_ACTIONS);

/**
 * 處置措施是否屬於「停工改善」或「終止承攬合約」重大處分（相容繁簡寫法）。
 */
export function isSevereContractorAction(actionTaken: string): boolean {
  return SEVERE_SET.has((actionTaken ?? "").trim());
}
