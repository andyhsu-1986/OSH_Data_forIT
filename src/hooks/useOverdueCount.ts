"use client";

import { useEffect, useState } from "react";
import { fetchApi } from "@/lib/fetchApi";
import type { DashboardRegion } from "@/lib/dashboardScope";

export interface OverdueCount {
  overdue: number;
  open: number;
  scope: string;
  year?: number;
}

/**
 * 逾期未改善件數。導覽列徽章與儀表板提示卡共用。
 *
 * 取不到時回傳 null，畫面一律不顯示 —— 顯示 0 會讓人以為「沒有逾期」，
 * 但實際上只是沒查到，那是兩件完全不同的事。
 */
export function useOverdueCount({
  plantId = "ALL",
  region = "ALL",
  year,
}: {
  plantId?: string;
  region?: DashboardRegion;
  year?: number;
} = {}): OverdueCount | null {
  const [data, setData] = useState<OverdueCount | null>(null);

  useEffect(() => {
    let alive = true;
    const params = new URLSearchParams();
    if (plantId !== "ALL") params.set("plantId", plantId);
    else if (region !== "ALL") params.set("region", region);
    if (typeof year === "number" && Number.isInteger(year)) {
      params.set("year", String(year));
    }
    const query = params.size > 0 ? `?${params.toString()}` : "";

    fetchApi<{ success: boolean; data: OverdueCount }>(`/api/overdue-count${query}`)
      .then((json) => { if (alive && json.success) setData(json.data); })
      .catch(() => { /* 輔助資訊，取不到就安靜略過 */ });
    return () => { alive = false; };
  }, [plantId, region, year]);

  return data;
}
