import { ALL_PLANTS, getPlantsByRegion, type PlantScopeRegion } from "@/lib/plants";

export type DashboardRegion = PlantScopeRegion;

export type DashboardPlantFilter = {
  plantId?: string | { in: string[] };
};

const VALID_REGIONS = new Set<DashboardRegion>(["ALL", "TW", "TW_CEMENT", "TW_PREMIX", "CN"]);

const REGION_LABELS: Record<DashboardRegion, string> = {
  ALL: "所有廠區",
  TW: "台灣區",
  TW_CEMENT: "台灣水泥",
  TW_PREMIX: "台灣預拌",
  CN: "大陸區",
};

/** 取得看板區域的中文顯示名稱 */
export function getDashboardRegionLabel(region: DashboardRegion): string {
  return REGION_LABELS[region];
}

/**
 * 解析看板區域參數。未傳時代表所有廠區；未知值由呼叫端回傳 400。
 */
export function parseDashboardRegion(value: string | null): DashboardRegion | undefined {
  if (value === null || value === "ALL") return "ALL";
  if (VALID_REGIONS.has(value as DashboardRegion)) return value as DashboardRegion;
  return undefined;
}

/**
 * 將使用者權限範圍與區域（含台灣水泥／台灣預拌）篩選合併成同一組資料庫條件。
 *
 * `baseFilter.plantId` 存在時，代表使用者只能看單一廠，或總處已明確選定單一廠；
 * 區域參數絕不可把這個範圍放大。只有總處查詢全部廠區時，才套用區域／業別清單。
 */
export function resolveDashboardPlantScope(
  baseFilter: { plantId?: string },
  region: DashboardRegion
): { plantFilter: DashboardPlantFilter; scopedPlants: string[] } {
  if (baseFilter.plantId) {
    return {
      plantFilter: { plantId: baseFilter.plantId },
      scopedPlants: [baseFilter.plantId],
    };
  }

  if (region === "ALL") {
    return {
      plantFilter: {},
      scopedPlants: [...ALL_PLANTS],
    };
  }

  const scopedPlants = [...getPlantsByRegion(region)];
  return {
    plantFilter: { plantId: { in: scopedPlants } },
    scopedPlants,
  };
}
