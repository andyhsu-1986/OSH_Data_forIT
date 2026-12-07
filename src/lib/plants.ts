// ─── 廠別清單（台灣 29［水泥 3 + 預拌 26］+ 大陸 14 = 43 廠）──────────────────
// 系統統一使用中文全名作為 plantId，不使用短代碼。
// 所有表單廠區下拉選單、Dashboard 廠區篩選、UserPermission 一律以此清單為準。
//
// ★ 實際的名單資料放在 src/lib/plants.json，因為資料庫種子腳本
//   （prisma/seed.js，純 Node 環境無法讀 TypeScript）也要讀同一份名單。
//   要增修廠區請改 JSON，不要改這個檔案。

import plantsData from "./plants.json";

export type PlantRegion = "台灣區" | "大陸區";
export type PlantDivision = "台灣水泥" | "台灣預拌" | "大陸區";
export type PlantScopeRegion = "ALL" | "TW" | "TW_CEMENT" | "TW_PREMIX" | "CN";

export const TAIWAN_PLANTS: string[] = plantsData.taiwan;

/** 台灣水泥廠（和平、蘇澳、花蓮 3 廠） */
const TAIWAN_CEMENT_NAMES = ["和平水泥廠", "蘇澳水泥廠", "花蓮水泥廠"] as const;
const TAIWAN_CEMENT_SET = new Set<string>(TAIWAN_CEMENT_NAMES);

export const TAIWAN_CEMENT_PLANTS: string[] = TAIWAN_PLANTS.filter((p) =>
  TAIWAN_CEMENT_SET.has(p)
);

/** 台灣預拌廠（台灣區除 3 座水泥廠以外之其餘 26 廠） */
export const TAIWAN_PREMIX_PLANTS: string[] = TAIWAN_PLANTS.filter(
  (p) => !TAIWAN_CEMENT_SET.has(p)
);

export const MAINLAND_PLANTS: string[] = plantsData.mainland;

/** 所有廠區（台灣在前，大陸在後） */
export const ALL_PLANTS: string[] = [...TAIWAN_PLANTS, ...MAINLAND_PLANTS];

/** 廠區分組（用於下拉選單 optgroup） */
export const PLANT_GROUPS: { label: string; plants: string[] }[] = [
  { label: "── 台灣廠別 ──", plants: TAIWAN_PLANTS },
  { label: "── 大陸廠別 ──", plants: MAINLAND_PLANTS },
];

/** 廠區 → 區域 對照表 */
export const PLANT_REGION: Record<string, PlantRegion> = Object.fromEntries([
  ...TAIWAN_PLANTS.map((p) => [p, "台灣區" as const]),
  ...MAINLAND_PLANTS.map((p) => [p, "大陸區" as const]),
]);

/** 廠區 → 業別分區（台灣水泥／台灣預拌／大陸區） */
export const PLANT_DIVISION: Record<string, PlantDivision> = Object.fromEntries([
  ...TAIWAN_CEMENT_PLANTS.map((p) => [p, "台灣水泥" as const]),
  ...TAIWAN_PREMIX_PLANTS.map((p) => [p, "台灣預拌" as const]),
  ...MAINLAND_PLANTS.map((p) => [p, "大陸區" as const]),
]);

/** 取得廠區所屬區域；查無此廠時回傳 null（使用 Object.hasOwn 避免原型屬性誤中） */
export function getPlantRegion(plantId: string): PlantRegion | null {
  return Object.hasOwn(PLANT_REGION, plantId) ? PLANT_REGION[plantId] : null;
}

/** 取得廠區所屬業別分區（台灣水泥／台灣預拌／大陸區）；查無此廠時回傳 null */
export function getPlantDivision(plantId: string): PlantDivision | null {
  return Object.hasOwn(PLANT_DIVISION, plantId) ? PLANT_DIVISION[plantId] : null;
}

/** 取得字典檔使用的區域字串（台灣 / 大陸）；查無此廠時回傳預設 "台灣" */
export function getPlantDictRegion(plantId: string): "台灣" | "大陸" {
  return getPlantRegion(plantId) === "大陸區" ? "大陸" : "台灣";
}

/** 依區域／台灣業別篩選廠區清單。region 傳 "ALL" 回傳全部。 */
export function getPlantsByRegion(region: PlantScopeRegion): string[] {
  if (region === "TW") return TAIWAN_PLANTS;
  if (region === "TW_CEMENT") return TAIWAN_CEMENT_PLANTS;
  if (region === "TW_PREMIX") return TAIWAN_PREMIX_PLANTS;
  if (region === "CN") return MAINLAND_PLANTS;
  return ALL_PLANTS;
}
