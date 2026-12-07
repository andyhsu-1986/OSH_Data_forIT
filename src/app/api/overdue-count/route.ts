import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, buildPlantWhereFilter } from "@/lib/auth-helpers";
import { serverError } from "@/lib/api-error";
import {
  getDashboardRegionLabel,
  parseDashboardRegion,
  resolveDashboardPlantScope,
} from "@/lib/dashboardScope";
import { taipeiTodayStart, taipeiYearRange, toTaipeiCalendar } from "@/lib/taipeiTime";

/**
 * GET /api/overdue-count
 *
 * 逾期未改善的缺失件數。導覽列的徽章與儀表板的提示卡都吃這支。
 * 可帶 plantId、region=TW/TW_CEMENT/TW_PREMIX/CN 與 year（未傳時預設台北當年度 1/1～12/31）。
 * 廠區權限仍然優先，不會因篩選條件而放大。
 */
export async function GET(req: NextRequest) {
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;

  try {
    const requestedPlantId = req.nextUrl.searchParams.get("plantId") ?? "ALL";
    const requestedRegion = parseDashboardRegion(req.nextUrl.searchParams.get("region"));
    if (!requestedRegion) {
      return NextResponse.json({ success: false, error: "區域參數不正確" }, { status: 400 });
    }

    const rawYear = req.nextUrl.searchParams.get("year");
    const defaultYear = toTaipeiCalendar(new Date()).year;
    const year = rawYear === null || rawYear === "" ? defaultYear : parseInt(rawYear, 10);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return NextResponse.json({ success: false, error: "年份參數不正確" }, { status: 400 });
    }

    const basePlantFilter = buildPlantWhereFilter(
      authCtx,
      requestedPlantId === "ALL" ? null : requestedPlantId
    );
    const { plantFilter: wherePlant } = resolveDashboardPlantScope(
      basePlantFilter,
      requestedRegion
    );

    const startOfToday = taipeiTodayStart();
    const yearRange = taipeiYearRange(year);

    // 嚴格依選定年度 1/1～12/31 計算逾期與未結案數
    const baseWhere = {
      ...wherePlant,
      voidedAt: null,
      inspectionDate: yearRange,
    };

    const overdueWhere = {
      ...baseWhere,
      status: { in: ["待改善", "改善中"] },
      targetCompletionDate: { lt: startOfToday },
    };

    const [overdue, open] = await Promise.all([
      prisma.hazardInspection.count({ where: overdueWhere }),
      prisma.hazardInspection.count({
        where: { ...baseWhere, status: { in: ["待改善", "改善中"] } },
      }),
    ]);

    const scope =
      typeof wherePlant.plantId === "string"
        ? wherePlant.plantId
        : requestedRegion === "ALL"
          ? "全公司"
          : getDashboardRegionLabel(requestedRegion);

    return NextResponse.json({ success: true, data: { overdue, open, scope, year } });
  } catch (error: unknown) {
    return serverError("overdue-count/GET", error);
  }
}
