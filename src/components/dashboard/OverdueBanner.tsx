"use client";

import React from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { useOverdueCount } from "@/hooks/useOverdueCount";
import type { DashboardRegion } from "@/lib/dashboardScope";

/**
 * 逾期未改善提示（嚴格對齊選定年度 1/1～12/31）。
 *
 * **沒有逾期時完全不顯示。** 這是刻意的：每天都在的提示會變成背景，
 * 真的有事情時反而沒人看。它出現，就代表有東西需要處理。
 */
export function OverdueBanner({
  plantId,
  region,
  year,
}: {
  plantId: string;
  region: DashboardRegion;
  year: number;
}) {
  const data = useOverdueCount({ plantId, region, year });
  if (!data || data.overdue === 0) return null;

  const qs = new URLSearchParams({ year: String(year) });
  if (plantId !== "ALL") qs.set("plant", plantId);

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-danger-line bg-danger-soft px-5 py-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <Icon name="alert-triangle" size={20} className="mt-0.5 shrink-0 text-danger" />
        <div>
          <p className="text-sm font-bold text-danger">
            {data.scope} {year} 年有 <span className="font-numeric">{data.overdue.toLocaleString("zh-TW")}</span> 件缺失逾期未改善
          </p>
          <p className="mt-0.5 text-2xs leading-relaxed text-danger">
            已超過預計完成日期仍未結案。{year} 年度未結案缺失共 <span className="font-numeric">{data.open.toLocaleString("zh-TW")}</span> 件。
          </p>
        </div>
      </div>
      <Link
        href={`/improvement-tracking?${qs.toString()}`}
        className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-md border border-danger-line bg-surface px-4 text-xs font-semibold text-danger transition hover:bg-danger-soft"
      >
        前往處理
        <Icon name="arrow-right" size={14} />
      </Link>
    </section>
  );
}
