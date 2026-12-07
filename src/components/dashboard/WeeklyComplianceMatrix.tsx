"use client";

import React, { useState, useMemo } from "react";
import { Icon } from "@/components/ui/Icon";
import type {
  WeeklyCellStatus,
  WeeklyComplianceSummary,
} from "@/lib/dashboardAnalytics";

interface WeeklyComplianceMatrixProps {
  data: WeeklyComplianceSummary | null | undefined;
}

const STATUS_META: Record<
  WeeklyCellStatus,
  { label: string; className: string; dotClass: string }
> = {
  submitted: {
    label: "已填報",
    className: "border-ok-line bg-ok-soft text-ok",
    dotClass: "bg-ok",
  },
  zero_confirmed: {
    label: "零通報",
    className: "border-accent-line bg-accent-soft text-accent",
    dotClass: "bg-accent",
  },
  missing: {
    label: "未報",
    className: "border-danger-line bg-danger-soft text-danger",
    dotClass: "bg-danger",
  },
};

function CellBadge({ status }: { status: WeeklyCellStatus }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-semibold ${meta.className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} aria-hidden="true" />
      {meta.label}
    </span>
  );
}

export function WeeklyComplianceMatrix({ data }: WeeklyComplianceMatrixProps) {
  const [userFilter, setUserFilter] = useState<"incomplete" | "all" | null>(null);

  const hasIncomplete = Boolean(data && data.fullyCompletedPlants < data.totalPlants);
  const effectiveFilter = userFilter ?? (hasIncomplete ? "incomplete" : "all");

  const visibleRows = useMemo(() => {
    if (!data) return [];
    if (effectiveFilter === "incomplete") {
      return data.rows.filter((row) => row.completedCount < 4);
    }
    return data.rows;
  }, [data, effectiveFilter]);

  if (!data) return null;

  return (
    <section className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
      {/* 標題與總覽徽章 */}
      <div className="flex flex-col gap-3 border-b border-line bg-surface-inset px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
              <Icon name="calendar" size={16} className="text-accent" />
              第 {data.week} 週（{data.year} 年）各廠申報齊全度
            </h3>
            <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-2xs font-semibold text-ink-muted">
              總處限定
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-2xs">
            <span className="inline-flex items-center gap-1 rounded-full border border-ok-line bg-ok-soft px-2.5 py-0.5 font-semibold text-ok">
              全數完成 <span className="font-numeric">{data.fullyCompletedPlants}</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-warn-line bg-warn-soft px-2.5 py-0.5 font-semibold text-warn">
              部分填報 <span className="font-numeric">{data.partialPlants}</span>
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold ${
                data.unreportedPlants > 0
                  ? "border-danger-line bg-danger-soft text-danger"
                  : "border-line bg-surface text-ink-muted"
              }`}
            >
              尚未申報 <span className="font-numeric">{data.unreportedPlants}</span>
            </span>
            <span className="font-numeric text-ink-faint">
              共 {data.totalPlants} 廠
            </span>
          </div>
        </div>

        {/* 篩選切換 */}
        <div
          role="group"
          aria-label="申報齊全度篩選"
          className="inline-flex self-start rounded-md border border-line bg-surface p-1 shadow-sm lg:self-center"
        >
          <button
            type="button"
            onClick={() => setUserFilter("incomplete")}
            aria-pressed={effectiveFilter === "incomplete"}
            className={`inline-flex min-h-11 items-center rounded px-3 text-xs font-semibold transition ${
              effectiveFilter === "incomplete"
                ? "bg-accent text-accent-fg shadow-sm"
                : "text-ink-muted hover:bg-surface-raised hover:text-ink"
            }`}
          >
            僅顯示未完成
          </button>
          <button
            type="button"
            onClick={() => setUserFilter("all")}
            aria-pressed={effectiveFilter === "all"}
            className={`inline-flex min-h-11 items-center rounded px-3 text-xs font-semibold transition ${
              effectiveFilter === "all"
                ? "bg-accent text-accent-fg shadow-sm"
                : "text-ink-muted hover:bg-surface-raised hover:text-ink"
            }`}
          >
            全部
          </button>
        </div>
      </div>

      {visibleRows.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-1.5 px-5 py-10 text-center">
          <Icon name="check-circle" size={24} className="text-ok" />
          <p className="text-sm font-semibold text-ink">
            {effectiveFilter === "incomplete"
              ? "本週範圍內廠區已全數完成申報或零通報簽認"
              : "目前統計範圍內無廠區資料"}
          </p>
        </div>
      ) : (
        <>
          {/* 桌機：精簡表格 */}
          <div className="hidden max-h-[420px] overflow-auto md:block">
            <table className="w-full text-left text-xs text-ink-muted">
              <thead className="sticky top-0 z-10 border-b border-line bg-surface-inset text-2xs text-ink-faint">
                <tr>
                  <th className="px-4 py-3 font-semibold">廠區</th>
                  <th className="px-3 py-3 text-center font-semibold">安衛缺失</th>
                  <th className="px-3 py-3 text-center font-semibold">承攬違規</th>
                  <th className="px-3 py-3 text-center font-semibold">教育訓練</th>
                  <th className="px-3 py-3 text-center font-semibold">職災虛驚</th>
                  <th className="px-4 py-3 text-right font-semibold">完成度</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visibleRows.map((row) => {
                  const pctTone =
                    row.completedCount === 4
                      ? "text-ok"
                      : row.completedCount === 0
                        ? "text-danger"
                        : "text-warn";
                  return (
                    <tr
                      key={row.plantId}
                      className="transition hover:bg-surface-raised"
                    >
                      <td className="px-4 py-2.5">
                        <span className="font-semibold text-ink">{row.plantId}</span>
                        <span className="ml-2 text-2xs text-ink-faint">{row.region}</span>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <CellBadge status={row.hazard} />
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <CellBadge status={row.contractor} />
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <CellBadge status={row.training} />
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <CellBadge status={row.incident} />
                      </td>
                      <td className={`px-4 py-2.5 text-right font-numeric font-bold ${pctTone}`}>
                        {row.completedCount}/4
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 手機：精簡卡片 */}
          <ul className="divide-y divide-line md:hidden">
            {visibleRows.map((row) => {
              const pctTone =
                row.completedCount === 4
                  ? "text-ok"
                  : row.completedCount === 0
                    ? "text-danger"
                    : "text-warn";
              return (
                <li key={row.plantId} className="space-y-2.5 px-4 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{row.plantId}</p>
                      <p className="text-2xs text-ink-faint">{row.region}</p>
                    </div>
                    <span className={`font-numeric text-sm font-bold ${pctTone}`}>
                      {row.completedCount}/4
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-2xs">
                    <div className="flex items-center justify-between rounded-md border border-line bg-surface-inset px-2.5 py-1.5">
                      <span className="text-ink-muted">安衛缺失</span>
                      <CellBadge status={row.hazard} />
                    </div>
                    <div className="flex items-center justify-between rounded-md border border-line bg-surface-inset px-2.5 py-1.5">
                      <span className="text-ink-muted">承攬違規</span>
                      <CellBadge status={row.contractor} />
                    </div>
                    <div className="flex items-center justify-between rounded-md border border-line bg-surface-inset px-2.5 py-1.5">
                      <span className="text-ink-muted">教育訓練</span>
                      <CellBadge status={row.training} />
                    </div>
                    <div className="flex items-center justify-between rounded-md border border-line bg-surface-inset px-2.5 py-1.5">
                      <span className="text-ink-muted">職災虛驚</span>
                      <CellBadge status={row.incident} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
