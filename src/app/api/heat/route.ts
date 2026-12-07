import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth-helpers";
import { serverError } from "@/lib/api-error";
import { getTownForecast, cacheAge } from "@/lib/heat/cwa";
import { locationOf, PLANT_LOCATIONS } from "@/lib/heat/plantLocations";
import { summarisePlant, type PlantHeat } from "@/lib/heat/summary";
import { parseDashboardRegion } from "@/lib/dashboardScope";
import { getPlantsByRegion } from "@/lib/plants";

/**
 * GET /api/heat
 *
 * 熱危害資訊。廠區帳號看自己的廠；總處看「今天有哪幾個廠需要注意」——
 * 總處管理員可透過 region=TW/TW_CEMENT/TW_PREMIX 篩選台灣水泥或台灣預拌廠。
 *
 * 只有台灣區有。大陸區 14 廠不在氣象署涵蓋範圍，回 available: false，
 * 畫面直接不顯示，不可退而顯示別的地點的天氣。
 */
export async function GET(req: NextRequest) {
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;

  try {
    if (authCtx.isHeadquarters) {
      const requested = req.nextUrl.searchParams.get("plantId");
      if (requested) {
        return NextResponse.json({ success: true, data: await singlePlant(requested) });
      }
      const region = parseDashboardRegion(req.nextUrl.searchParams.get("region"));
      if (!region) {
        return NextResponse.json({ success: false, error: "區域參數不正確" }, { status: 400 });
      }
      if (region === "CN") {
        return NextResponse.json({
          success: true,
          data: { available: false, reason: "大陸區不在中央氣象署涵蓋範圍（僅台灣區）" },
        });
      }
      const allowedSet =
        region === "ALL" || region === "TW"
          ? null
          : new Set(getPlantsByRegion(region));
      return NextResponse.json({ success: true, data: await headquartersOverview(allowedSet) });
    }

    if (!authCtx.plantId) {
      return NextResponse.json({ success: true, data: { available: false, reason: "帳號未設定廠區" } });
    }
    return NextResponse.json({ success: true, data: await singlePlant(authCtx.plantId) });
  } catch (error: unknown) {
    // 抓不到資料要讓使用者知道，不可安靜地顯示成「無熱危害」
    if (error instanceof Error && /CWA_API_KEY/.test(error.message)) {
      return NextResponse.json({ success: true, data: { available: false, reason: "尚未設定氣象署授權碼" } });
    }
    return serverError("heat/GET", error);
  }
}

async function singlePlant(plantId: string) {
  const loc = locationOf(plantId);
  if (!loc) return { available: false, reason: "此廠區不在中央氣象署涵蓋範圍（僅台灣區）" };

  const forecast = await getTownForecast(loc);
  if (!forecast) return { available: false, reason: `氣象署查無 ${loc.county}${loc.town} 的預報` };

  return { available: true, mode: "single" as const, plant: summarisePlant(plantId, forecast), cacheAgeMs: cacheAge() };
}

/**
 * 總處總覽：只列出今明兩天有「危險」以上的廠。
 * 平時通常是空的，那正是我們要的 —— 有東西才代表要看。
 */
async function headquartersOverview(allowedPlants: Set<string> | null) {
  const all: PlantHeat[] = [];
  for (const [plantId, loc] of Object.entries(PLANT_LOCATIONS)) {
    if (allowedPlants && !allowedPlants.has(plantId)) continue;
    const forecast = await getTownForecast(loc);
    if (forecast) all.push(summarisePlant(plantId, forecast));
  }

  const alerts = all
    .filter((p) => p.days.some((d) => d.needsAttention))
    .sort((a, b) => Math.max(...b.days.map((d) => d.peakIndex)) - Math.max(...a.days.map((d) => d.peakIndex)));

  return {
    available: true,
    mode: "overview" as const,
    alerts,
    watched: all.length,
    cacheAgeMs: cacheAge(),
  };
}
