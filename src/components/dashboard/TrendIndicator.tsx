"use client";

import React from "react";

export interface TrendIndicatorProps {
  label: string;
  value: string | number;
  unit?: string;
  /** 月比較 %（負值為下降、正值為上升；null 表示無可比較資料） */
  momChange: number | null;
  /** 年比較 %（null 表示無可比較資料） */
  yoyChange: number | null;
  /** 是否越低越好（對職災件數、FR/SR 而言，降低為改善） */
  isLowerBetter?: boolean;
}

function DeltaText({
  change,
  isLowerBetter,
}: {
  change: number | null;
  isLowerBetter: boolean;
}) {
  if (change === null) {
    return <span className="font-numeric font-semibold text-ink-faint">—</span>;
  }
  if (change === 0) {
    return <span className="font-semibold text-ink-muted">持平</span>;
  }
  const isGood = isLowerBetter ? change < 0 : change > 0;
  return (
    <span
      className={`font-numeric inline-flex items-center font-semibold ${
        isGood ? "text-ok" : "text-danger"
      }`}
    >
      {change < 0 ? "↓" : "↑"} {Math.abs(change)}%
    </span>
  );
}

export function TrendIndicator({
  label,
  value,
  unit = "",
  momChange,
  yoyChange,
  isLowerBetter = true,
}: TrendIndicatorProps) {
  return (
    <div className="flex flex-col justify-between space-y-3 rounded-lg border border-line bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink-muted">{label}</span>
        <span className="shrink-0 text-2xs text-ink-faint">本月統計</span>
      </div>

      <div className="flex items-baseline gap-1.5">
        <span className="font-numeric text-3xl font-bold tracking-tight text-ink">
          {typeof value === "number" ? value.toLocaleString("zh-TW") : value}
        </span>
        {unit && <span className="text-xs font-medium text-ink-faint">{unit}</span>}
      </div>

      {/* 趨勢指示器雙欄 */}
      <div className="grid grid-cols-2 gap-2 border-t border-line pt-2.5 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="text-ink-faint">月比較</span>
          <DeltaText change={momChange} isLowerBetter={isLowerBetter} />
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-ink-faint">年比較</span>
          <DeltaText change={yoyChange} isLowerBetter={isLowerBetter} />
        </div>
      </div>
    </div>
  );
}
