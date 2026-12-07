import type { AuthContext } from "./auth-helpers";
import { getPlantRegion } from "./plants";

/**
 * 將前端傳入的 plantId 正規化為「單一廠區字串」；
 * 若為空白、HQ、ALL（不分大小寫）則回傳空字串，代表「尚未選定單一廠區」。
 */
export function normalizeSuggestionPlant(plantId?: string | null): string {
  const trimmed = (plantId ?? "").trim();
  if (!trimmed) return "";
  const upper = trimmed.toUpperCase();
  if (upper === "HQ" || upper === "ALL") return "";
  return trimmed;
}

/**
 * 解析「表單高頻常用值快選／承攬商自動提示」的可查詢單一廠區。
 *
 * 原則：高頻常用值嚴格依「單一廠區」切開，絕不跨 43 廠共用混在一起。
 * - 非總處帳號（填報員／廠區主管）：一律鎖定 authCtx.plantId，完全忽略前端傳入值。
 * - 總處管理員：必須明確選定 43 廠清單內的單一廠區才回傳該廠；未選或傳 ALL/HQ 一律回傳 null（由 API 回空陣列）。
 */
export function resolveSinglePlantSuggestionScope(
  authCtx: Pick<AuthContext, "isHeadquarters" | "plantId">,
  requestedPlantId?: string | null
): string | null {
  if (!authCtx.isHeadquarters) {
    const own = normalizeSuggestionPlant(authCtx.plantId);
    return own || null;
  }

  const candidate = normalizeSuggestionPlant(requestedPlantId);
  if (!candidate) return null;
  return getPlantRegion(candidate) !== null ? candidate : null;
}
