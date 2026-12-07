"use client";

import { Icon } from "@/components/ui/Icon";
import React from "react";

/** 單一期間的指標快照，來自 /api/dashboard/summary 的 comparison 區塊 */
export interface MonthSnapshot {
  month: string;
  fr: number | null;
  sr: number | null;
  rectificationRate: number | null;
  incidentCount: number;
  violationCount: number;
  trainingManHours: number;
  workManHours: number;
}

export interface ComparisonData {
  selectedMonth?: string;
  availableMonths?: string[];
  current: MonthSnapshot;
  prevMonth: MonthSnapshot;
  lastYear: MonthSnapshot;
  ytd?: {
    current: MonthSnapshot;
    lastYear: MonthSnapshot;
  };
}

export interface YoYComparisonProps {
  comparison?: ComparisonData;
  isLoading?: boolean;
  onSelectMonth?: (monthNo: number) => void;
}

interface MetricRow {
  metricName: string;
  unit: string;
  pick: (m: MonthSnapshot) => number | null;
  isLowerBetter: boolean;
}

const METRIC_ROWS: MetricRow[] = [
  { metricName: "失能傷害頻率 (FR)", unit: "件/百萬工時", pick: (m) => m.fr,                isLowerBetter: true },
  { metricName: "失能傷害嚴重率 (SR)", unit: "日/百萬工時", pick: (m) => m.sr,               isLowerBetter: true },
  { metricName: "安衛缺失結案率",     unit: "%",           pick: (m) => m.rectificationRate, isLowerBetter: false },
  { metricName: "職災通報總件數",     unit: "件",          pick: (m) => m.incidentCount,     isLowerBetter: true },
  { metricName: "承攬商違規件數",     unit: "件",          pick: (m) => m.violationCount,    isLowerBetter: true },
  { metricName: "教育訓練人時",       unit: "小時",        pick: (m) => m.trainingManHours,  isLowerBetter: false },
  { metricName: "經歷總工時",         unit: "小時",        pick: (m) => m.workManHours,      isLowerBetter: false },
];

/**
 * 計算增減百分比。
 * 任一邊沒有資料（null）就回傳 null，畫面顯示「—」而不是硬湊一個數字，
 * 以免主管把「沒填報」誤讀成「改善 100%」。
 */
function changePercent(curr: number | null, prev: number | null): number | null {
  if (curr === null || prev === null) return null;
  if (prev === 0) return curr === 0 ? 0 : null; // 由 0 變成非 0，百分比沒有意義
  return +(((curr - prev) / prev) * 100).toFixed(1);
}

function ChangeBadge({ change, isLowerBetter }: { change: number | null; isLowerBetter: boolean }) {
  if (change === null) {
    return <span className="font-numeric text-ink-faint">—</span>;
  }
  if (change === 0) {
    return (
      <span className="inline-flex items-center rounded bg-surface-inset px-2 py-0.5 font-semibold text-ink-muted">
        持平
      </span>
    );
  }
  const isGood = isLowerBetter ? change <= 0 : change >= 0;
  return (
    <span
      className={`font-numeric inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold ${
        isGood ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"
      }`}
    >
      {change <= 0 ? "↓" : "↑"} {Math.abs(change)}%
    </span>
  );
}

function fmt(v: number | null): string {
  if (v === null) return "—";
  return Number.isInteger(v) ? v.toLocaleString("zh-TW") : v.toFixed(2);
}

export function YoYComparison({ comparison, isLoading, onSelectMonth }: YoYComparisonProps) {
  if (isLoading) {
    return (
      <div className="space-y-4 rounded-lg border border-line bg-surface p-5 shadow-sm">
        <div className="h-6 w-64 animate-pulse rounded bg-surface-inset" />
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-10 animate-pulse rounded bg-surface-inset" />
        ))}
      </div>
    );
  }

  if (!comparison) {
    return (
      <div className="space-y-2 rounded-lg border border-line bg-surface px-6 py-16 text-center shadow-sm">
        <Icon name="inbox" size={28} className="mx-auto text-ink-faint" />
        <p className="text-sm font-semibold text-ink-muted">尚無可比較的資料</p>
      </div>
    );
  }

  const { current, prevMonth, lastYear, ytd } = comparison;
  const availableMonths = comparison.availableMonths ?? [];
  const selectedMonthNo = Number((comparison.selectedMonth ?? current.month).slice(5, 7));

  return (
    <div className="space-y-6">
      {/* 1. 單月同期比較（預設最近已結算月份，可切換 1～12 月） */}
      <div className="space-y-5 rounded-lg border border-line bg-surface p-5 shadow-sm">
        <div className="flex flex-col gap-3 border-b border-line pb-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-ink">
              <Icon name="calendar" size={16} className="text-accent" />
              單月同期比較（{current.month} 與上月、去年同月）
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              預設對照最近已結算月份，避免月初天數過少或工時尚未出爐導致失真。任一期間無資料時顯示「—」。
            </p>
          </div>

          {availableMonths.length > 0 && onSelectMonth && (
            <div className="flex shrink-0 items-center gap-2 self-start rounded-lg border border-line bg-surface-inset p-1 sm:self-center">
              <label htmlFor="yoy-compare-month" className="px-2 text-xs font-semibold text-ink-faint">
                比較月份
              </label>
              <select
                id="yoy-compare-month"
                value={selectedMonthNo}
                onChange={(e) => onSelectMonth(Number(e.target.value))}
                className="min-h-11 rounded-md bg-surface px-2.5 py-1 text-xs font-semibold text-ink focus:outline-none sm:min-h-8"
              >
                {availableMonths.map((mk) => {
                  const mNo = Number(mk.slice(5, 7));
                  return (
                    <option key={mk} value={mNo}>
                      {mk}
                    </option>
                  );
                })}
              </select>
            </div>
          )}
        </div>

        {/* 桌機：比較對照表 */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs text-ink-muted">
            <thead className="border-b border-line bg-surface-inset text-ink-muted">
              <tr>
                <th className="px-4 py-3 font-semibold">指標項目</th>
                <th className="px-4 py-3 text-right font-semibold">基準月（{current.month}）</th>
                <th className="px-4 py-3 text-right font-semibold">前月（{prevMonth.month}）</th>
                <th className="px-4 py-3 font-semibold">月比較</th>
                <th className="px-4 py-3 text-right font-semibold">去年同月（{lastYear.month}）</th>
                <th className="px-4 py-3 font-semibold">年比較</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {METRIC_ROWS.map((row) => {
                const currVal = row.pick(current);
                const prevVal = row.pick(prevMonth);
                const yearVal = row.pick(lastYear);

                return (
                  <tr key={row.metricName} className="transition hover:bg-surface-raised">
                    <td className="px-4 py-3.5 font-semibold text-ink">
                      <span>{row.metricName}</span>
                      <span className="ml-1.5 text-2xs font-normal text-ink-faint">（{row.unit}）</span>
                    </td>
                    <td className="font-numeric px-4 py-3.5 text-right text-sm font-bold text-ink">
                      {fmt(currVal)}
                    </td>
                    <td className="font-numeric px-4 py-3.5 text-right text-ink-muted">
                      {fmt(prevVal)}
                    </td>
                    <td className="px-4 py-3.5">
                      <ChangeBadge change={changePercent(currVal, prevVal)} isLowerBetter={row.isLowerBetter} />
                    </td>
                    <td className="font-numeric px-4 py-3.5 text-right text-ink-muted">
                      {fmt(yearVal)}
                    </td>
                    <td className="px-4 py-3.5">
                      <ChangeBadge change={changePercent(currVal, yearVal)} isLowerBetter={row.isLowerBetter} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* 手機：卡片式列表 */}
        <ul className="divide-y divide-line md:hidden">
          {METRIC_ROWS.map((row) => {
            const currVal = row.pick(current);
            const prevVal = row.pick(prevMonth);
            const yearVal = row.pick(lastYear);
            return (
              <li key={row.metricName} className="space-y-2 py-3.5 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">
                    {row.metricName}
                    <span className="ml-1 text-2xs font-normal text-ink-faint">（{row.unit}）</span>
                  </span>
                  <span className="font-numeric text-base font-bold text-ink">{fmt(currVal)}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-2xs">
                  <div className="flex items-center justify-between rounded-md bg-surface-inset px-2.5 py-1.5">
                    <span className="text-ink-faint">前月 {fmt(prevVal)}</span>
                    <ChangeBadge change={changePercent(currVal, prevVal)} isLowerBetter={row.isLowerBetter} />
                  </div>
                  <div className="flex items-center justify-between rounded-md bg-surface-inset px-2.5 py-1.5">
                    <span className="text-ink-faint">去年 {fmt(yearVal)}</span>
                    <ChangeBadge change={changePercent(currVal, yearVal)} isLowerBetter={row.isLowerBetter} />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* 2. 年度累計同期比較（YTD） */}
      {ytd && (
        <div className="space-y-5 rounded-lg border border-line bg-surface p-5 shadow-sm">
          <div className="border-b border-line pb-3.5">
            <h3 className="flex items-center gap-2 text-base font-bold text-ink">
              <Icon name="trend-up" size={16} className="text-accent" />
              年度累計同期比較（YTD）
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              對照本年累計（{ytd.current.month}）與去年同期累計（{ytd.lastYear.month}）的整體趨勢變化。
            </p>
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs text-ink-muted">
              <thead className="border-b border-line bg-surface-inset text-ink-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">指標項目</th>
                  <th className="px-4 py-3 text-right font-semibold">本年累計（{ytd.current.month}）</th>
                  <th className="px-4 py-3 text-right font-semibold">去年同期（{ytd.lastYear.month}）</th>
                  <th className="px-4 py-3 font-semibold">年度同期比較</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {METRIC_ROWS.map((row) => {
                  const currVal = row.pick(ytd.current);
                  const yearVal = row.pick(ytd.lastYear);
                  return (
                    <tr key={row.metricName} className="transition hover:bg-surface-raised">
                      <td className="px-4 py-3.5 font-semibold text-ink">
                        <span>{row.metricName}</span>
                        <span className="ml-1.5 text-2xs font-normal text-ink-faint">（{row.unit}）</span>
                      </td>
                      <td className="font-numeric px-4 py-3.5 text-right text-sm font-bold text-ink">
                        {fmt(currVal)}
                      </td>
                      <td className="font-numeric px-4 py-3.5 text-right text-ink-muted">
                        {fmt(yearVal)}
                      </td>
                      <td className="px-4 py-3.5">
                        <ChangeBadge change={changePercent(currVal, yearVal)} isLowerBetter={row.isLowerBetter} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-line md:hidden">
            {METRIC_ROWS.map((row) => {
              const currVal = row.pick(ytd.current);
              const yearVal = row.pick(ytd.lastYear);
              return (
                <li key={row.metricName} className="space-y-2 py-3.5 first:pt-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">
                      {row.metricName}
                      <span className="ml-1 text-2xs font-normal text-ink-faint">（{row.unit}）</span>
                    </span>
                    <span className="font-numeric text-base font-bold text-ink">{fmt(currVal)}</span>
                  </div>
                  <div className="flex items-center justify-between rounded-md bg-surface-inset px-2.5 py-1.5 text-2xs">
                    <span className="text-ink-faint">去年同期 {fmt(yearVal)}</span>
                    <ChangeBadge change={changePercent(currVal, yearVal)} isLowerBetter={row.isLowerBetter} />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
