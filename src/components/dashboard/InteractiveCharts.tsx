"use client";

import { Icon } from "@/components/ui/Icon";
import React, { useState, useMemo, useRef } from "react";

// ─── 型別 ────────────────────────────────────────────────────────
export interface MonthlyTrendPoint {
  month: string;
  hazardCount: number;
  incidentCount: number;
  disablingCount: number;
  disabledDays: number;
  violationCount: number;
  trainingManHours: number;
  workManHours: number;
  /** 當月 FR；該月未申報工時時為 null（無法計算，不等於 0） */
  fr: number | null;
  /** 當月 SR；該月未申報工時時為 null */
  sr: number | null;
}

export interface HazardTypeSlice {
  name: string;
  count: number;
  percentage: number;
}

export interface InteractiveChartsProps {
  monthlyTrend?: MonthlyTrendPoint[];
  hazardByType?: HazardTypeSlice[];
  isLoading?: boolean;
}

/** 危害類別長條色階：前三名依序以強調色與中性深灰區分，其餘收斂為高可讀中性灰 */
function getCategoryColor(index: number): string {
  if (index === 0) return "var(--accent)";
  if (index === 1) return "var(--brand-400)";
  if (index === 2) return "var(--ink-muted)";
  return "var(--ink-faint)";
}

const CHART_W   = 520;
const CHART_H   = 160;
const PADDING_L = 46;
const PADDING_R = 46;
const PADDING_B = 22;

/** 把一連串可能含 null 的資料點，切成多段連續線段，讓缺資料的月份自然斷開 */
function buildSegments(
  values: (number | null)[],
  getX: (i: number) => number,
  getY: (v: number) => number
): string[] {
  const segments: string[] = [];
  let current: string[] = [];

  values.forEach((v, i) => {
    if (v === null) {
      if (current.length > 1) segments.push(current.join(" "));
      current = [];
      return;
    }
    current.push(`${current.length === 0 ? "M" : "L"} ${getX(i)} ${getY(v)}`);
  });
  if (current.length > 1) segments.push(current.join(" "));
  return segments;
}

export function InteractiveCharts({
  monthlyTrend,
  hazardByType,
  isLoading,
}: InteractiveChartsProps = {}) {
  const [hoveredPoint, setHoveredPoint] = useState<number | null>(null);
  // 連同容器寬度一起記錄：tooltip 要靠寬度決定往左還往右展開，
  // 而 ref 在繪製當下讀出來的值可能是舊的（ref 變動不會觸發重繪）。
  const [mousePos, setMousePos] = useState<{ x: number; y: number; width: number }>({ x: 0, y: 0, width: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  const points = useMemo(() => monthlyTrend ?? [], [monthlyTrend]);

  // 至少要有一個月算得出 FR 或 SR，圖表才有東西可畫
  const hasPlottableData = points.some((p) => p.fr !== null || p.sr !== null);

  const n = points.length;
  const frValues = points.map((p) => p.fr);
  const srValues = points.map((p) => p.sr);

  // FR 與 SR 量級差很大（FR 通常個位數、SR 可能數十），各用一組刻度，
  // 左側 Y 軸標 FR、右側標 SR，避免其中一條線被壓平成一直線。
  const maxFR = Math.max(...frValues.filter((v): v is number => v !== null), 0.1);
  const maxSR = Math.max(...srValues.filter((v): v is number => v !== null), 0.1);
  const frCeil = maxFR * 1.15;
  const srCeil = maxSR * 1.15;

  const plotW = CHART_W - PADDING_L - PADDING_R;
  const plotH = CHART_H - PADDING_B;

  const getX   = (i: number) => PADDING_L + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const getFRY = (fr: number) => plotH - (fr / frCeil) * plotH;
  const getSRY = (sr: number) => plotH - (sr / srCeil) * plotH;

  const frSegments = buildSegments(frValues, getX, getFRY);
  const srSegments = buildSegments(srValues, getX, getSRY);

  const gridRatios = [0, 0.25, 0.5, 0.75, 1];

  // 滑鼠位置 → tooltip 位置
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top, width: rect.width });
  };

  const tooltipLeft = mousePos.x > mousePos.width * 0.58 ? mousePos.x - 196 : mousePos.x + 14;
  const tooltipTop  = Math.max(4, mousePos.y - 28);

  const rangeLabel = n > 0
    ? `${points[0].month} 至 ${points[n - 1].month}`
    : "尚無資料";

  const hovered = hoveredPoint !== null ? points[hoveredPoint] : null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      {/* 1. FR / SR 趨勢折線圖 */}
      <div className="space-y-4 rounded-lg border border-line bg-surface p-5 shadow-sm lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-ink">
              <Icon name="trend-up" size={16} className="text-accent" />
              失能傷害頻率 (FR) 與嚴重率 (SR) 趨勢
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">{rangeLabel} 各月失能傷害指標</p>
          </div>

          <div className="flex items-center gap-4 text-xs font-semibold">
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-accent" />
              <span className="text-ink-muted">FR</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-danger" />
              <span className="text-ink-muted">SR</span>
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className="h-56 w-full animate-pulse rounded-lg bg-surface-inset" />
        ) : !hasPlottableData ? (
          <div className="flex h-56 w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line text-center">
            <Icon name="inbox" size={28} className="text-ink-faint" />
            <p className="text-sm font-semibold text-ink-muted">尚無足夠資料可繪製趨勢</p>
            <p className="max-w-sm text-xs leading-relaxed text-ink-faint">
              FR / SR 需要「失能事件件數」與「當月總經歷工時」才能計算。
              請確認各廠已提交人力配置月報並填寫當月總工時。
            </p>
          </div>
        ) : (
          <div
            ref={containerRef}
            className="relative h-56 w-full select-none pt-2"
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoveredPoint(null)}
          >
            <svg className="h-full w-full overflow-visible" viewBox={`0 0 ${CHART_W} ${CHART_H + PADDING_B}`}>
              {/* 網格線 + 左右刻度 */}
              {gridRatios.map((ratio, idx) => (
                <g key={`grid-${idx}`}>
                  <line
                    x1={PADDING_L} y1={ratio * plotH}
                    x2={CHART_W - PADDING_R} y2={ratio * plotH}
                    stroke="var(--chart-grid)" strokeWidth="1" strokeDasharray="4 4"
                  />
                  {/* 左：FR 刻度 */}
                  <text
                    x={PADDING_L - 6} y={ratio * plotH + 3.5}
                    textAnchor="end" fill="var(--chart-fr)" fontSize={9} fontFamily="monospace"
                  >
                    {(frCeil * (1 - ratio)).toFixed(2)}
                  </text>
                  {/* 右：SR 刻度 */}
                  <text
                    x={CHART_W - PADDING_R + 6} y={ratio * plotH + 3.5}
                    textAnchor="start" fill="var(--chart-sr)" fontSize={9} fontFamily="monospace"
                  >
                    {(srCeil * (1 - ratio)).toFixed(1)}
                  </text>
                </g>
              ))}

              {/* 軸線 */}
              <line x1={PADDING_L} y1={0} x2={PADDING_L} y2={plotH} stroke="var(--chart-grid)" strokeWidth="1" />
              <line x1={CHART_W - PADDING_R} y1={0} x2={CHART_W - PADDING_R} y2={plotH} stroke="var(--chart-grid)" strokeWidth="1" />

              {/* SR 折線（虛線） */}
              {srSegments.map((d, i) => (
                <path key={`sr-${i}`} d={d} fill="none" stroke="var(--chart-sr)" strokeWidth="2.25"
                  strokeDasharray="5 4" strokeLinecap="round" strokeLinejoin="round" />
              ))}

              {/* FR 折線（實線） */}
              {frSegments.map((d, i) => (
                <path key={`fr-${i}`} d={d} fill="none" stroke="var(--chart-fr)" strokeWidth="2.5"
                  strokeLinecap="round" strokeLinejoin="round" />
              ))}

              {/* 資料點與 X 軸月份 */}
              {points.map((item, idx) => {
                const cx = getX(idx);
                const isHovered = hoveredPoint === idx;
                return (
                  <g key={item.month} className="cursor-pointer" onMouseEnter={() => setHoveredPoint(idx)}>
                    {/* 加寬的透明感應區，讓滑鼠比較好指到 */}
                    <rect
                      x={cx - plotW / Math.max(n * 2, 2) - 6} y={0}
                      width={plotW / Math.max(n, 1) + 12} height={plotH}
                      fill={isHovered ? "var(--chart-fr)" : "transparent"}
                      fillOpacity={isHovered ? 0.08 : 0}
                      rx="4"
                    />
                    {item.sr !== null && (
                      <circle cx={cx} cy={getSRY(item.sr)} r={isHovered ? 5 : 3.5}
                        fill="var(--chart-sr)" stroke="var(--chart-point-bg)" strokeWidth="1.5" />
                    )}
                    {item.fr !== null && (
                      <circle cx={cx} cy={getFRY(item.fr)} r={isHovered ? 6.5 : 4.5}
                        fill="var(--chart-fr)" stroke="var(--chart-point-bg)" strokeWidth="2" />
                    )}
                    <text
                      x={cx} y={plotH + PADDING_B - 2} textAnchor="middle"
                      fill={isHovered ? "var(--chart-fr)" : "var(--chart-axis)"}
                      fontSize={n > 9 ? 9.5 : 11}
                      fontWeight={isHovered ? "600" : "normal"}
                    >
                      {item.month.slice(5)}月
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Tooltip：跟隨滑鼠 */}
            {hovered && (
              <div
                className="pointer-events-none absolute z-10 animate-fadeIn space-y-1.5 rounded-lg border border-line-strong bg-surface p-3 text-xs shadow-md"
                style={{ left: tooltipLeft, top: tooltipTop, minWidth: 184 }}
              >
                <p className="font-semibold text-ink">{hovered.month} 職安指標</p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs">
                  <span className="text-ink-muted">失能頻率 (FR)</span>
                  <span className="font-numeric text-right font-semibold text-accent">{hovered.fr ?? "—"}</span>
                  <span className="text-ink-muted">嚴重率 (SR)</span>
                  <span className={`font-numeric text-right font-semibold ${(hovered.sr ?? 0) > 0 ? "text-danger" : "text-ink"}`}>
                    {hovered.sr ?? "—"}
                  </span>
                  <span className="text-ink-muted">當月失能件數</span>
                  <span className={`font-numeric text-right font-semibold ${hovered.disablingCount > 0 ? "text-danger" : "text-ink"}`}>
                    {hovered.disablingCount} 件
                  </span>
                  <span className="text-ink-muted">當月損失日數</span>
                  <span className={`font-numeric text-right font-semibold ${hovered.disabledDays > 0 ? "text-danger" : "text-ink"}`}>
                    {hovered.disabledDays} 天
                  </span>
                  <span className="text-ink-muted">當月總工時</span>
                  <span className="font-numeric text-right font-semibold text-ink-muted">
                    {hovered.workManHours > 0 ? `${(hovered.workManHours / 1000).toFixed(0)}k hr` : "未申報"}
                  </span>
                </div>
                {hovered.workManHours <= 0 && (
                  <p className="mt-1 border-t border-line pt-1 text-2xs text-warn">
                    該月未申報工時，FR / SR 無法計算
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. 危害類別占比圖 */}
      <div className="space-y-4 rounded-lg border border-line bg-surface p-5 shadow-sm">
        <div className="border-b border-line pb-3">
          <h3 className="flex items-center gap-2 text-base font-bold text-ink">
            <Icon name="target" size={16} className="text-accent" />
            危害類別佔比
          </h3>
          <p className="mt-0.5 text-xs text-ink-muted">依已通報缺失的危害類型統計</p>
        </div>

        {isLoading ? (
          <div className="space-y-3 pt-1">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="h-8 animate-pulse rounded-md bg-surface-inset" />
            ))}
          </div>
        ) : !hazardByType || hazardByType.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
            <Icon name="inbox" size={26} className="text-ink-faint" />
            <p className="text-xs font-semibold text-ink-muted">本年度尚無安衛缺失紀錄</p>
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            {hazardByType.slice(0, 8).map((cat, idx) => {
              const color = getCategoryColor(idx);
              return (
                <div key={cat.name} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-1.5 font-medium text-ink">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: color }}
                      />
                      <span className="truncate">{cat.name}</span>
                    </span>
                    <span className="font-numeric shrink-0 text-ink-muted">
                      {cat.percentage}%（{cat.count.toLocaleString("zh-TW")} 件）
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface-inset">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${cat.percentage}%`, backgroundColor: color }}
                    />
                  </div>
                </div>
              );
            })}
            {hazardByType.length > 8 && (
              <p className="pt-1 text-2xs text-ink-faint">
                另有 {hazardByType.length - 8} 種類型未顯示
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
