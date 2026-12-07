"use client";

import React, { useState } from "react";
import { Icon } from "@/components/ui/Icon";

/**
 * 整改含金量象限圖（**總處限定**）。
 *
 * X 軸隱患件數、Y 軸整改含金量，回答「查得多，是否也改得深」。
 * 四個象限的命名沿用職安室 2026 年 7 月簡報，讓兩份資料可以對照著看。
 *
 * 資料來源是 `/api/dashboard/summary` 的 `improvementQuadrant`，
 * 廠區帳號在後端就拿不到這段資料（回傳 null），此元件會整塊不顯示 ——
 * 不是靠前端隱藏。
 */

// ─── 型別（對應 summary API 的 improvementQuadrant）────────────────
export interface QuadrantPlant {
  plantId: string;
  region: string;
  inspectionCount: number;
  classifiedCount: number;
  noActionCount: number;
  /** null = 該廠沒有任何已填寫的矯正措施，顯示「—」不可顯示 0% */
  goldRatio: number | null;
  specificRate: number | null;
  byLevel: { A: number; B: number; C: number; D: number };
  belowMinSample: boolean;
}

export interface ImprovementQuadrantData {
  minSampleSize: number;
  overall: {
    classifiedCount: number;
    noActionCount: number;
    goldRatio: number | null;
    specificRate: number | null;
    byLevel: { A: number; B: number; C: number; D: number };
  };
  axis: { countMedian: number | null; goldMedian: number | null };
  plants: QuadrantPlant[];
}

interface Props {
  data?: ImprovementQuadrantData | null;
  isLoading?: boolean;
}

// ─── 版面常數 ─────────────────────────────────────────────────────
const W = 560;
const H = 300;
const PAD_L = 46;
const PAD_R = 18;
const PAD_T = 18;
const PAD_B = 36;

/** 象限說明。key 依「件數高低 × 含金量高低」組合 */
const QUADRANTS = {
  highHigh: { name: "標竿防護區", desc: "查得多、也改得深，可列為他廠學習對象" },
  highLow: { name: "改善提升區", desc: "排查強度足夠，但多停留在表面，需調整管理方向" },
  lowHigh: { name: "精準改善區", desc: "改得深但查得少，應引導擴大排查範圍" },
  lowLow: { name: "基礎強化區", desc: "不找問題、也不見改善，應列為優先整治對象" },
} as const;

function pct(v: number | null): string {
  return v === null ? "—" : `${v}%`;
}

export function ImprovementQuadrant({ data, isLoading }: Props) {
  const [hovered, setHovered] = useState<string | null>(null);

  // 廠區帳號拿不到這段資料，整塊不顯示
  if (!isLoading && !data) return null;

  if (isLoading || !data) {
    return (
      <div className="rounded-lg border border-line bg-surface p-5 shadow-sm">
        <div className="h-5 w-48 animate-pulse rounded bg-surface-inset" />
        <div className="mt-4 h-64 animate-pulse rounded-lg bg-surface-inset" />
      </div>
    );
  }

  const plotted = data.plants.filter((p) => p.goldRatio !== null);
  const hasData = plotted.length > 0;

  const maxCount = Math.max(...plotted.map((p) => p.inspectionCount), 1);
  const maxGold = Math.max(...plotted.map((p) => p.goldRatio as number), 10);
  const countCeil = maxCount * 1.1;
  const goldCeil = maxGold * 1.25;

  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;
  const getX = (count: number) => PAD_L + (count / countCeil) * plotW;
  const getY = (gold: number) => PAD_T + plotH - (gold / goldCeil) * plotH;

  const midX = data.axis.countMedian !== null ? getX(data.axis.countMedian) : null;
  const midY = data.axis.goldMedian !== null ? getY(data.axis.goldMedian) : null;

  const hoveredPlant = hovered ? data.plants.find((p) => p.plantId === hovered) : null;
  const { A, B, C, D } = data.overall.byLevel;

  return (
    <div className="space-y-5 rounded-lg border border-line bg-surface p-5 shadow-sm">
      {/* 標題 */}
      <div className="flex flex-col gap-2 border-b border-line pb-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-ink">
            <Icon name="target" size={16} className="text-accent" />
            整改含金量象限
          </h3>
          <p className="mt-1 text-2xs leading-relaxed text-ink-muted">
            橫軸為安衛缺失件數、縱軸為整改含金量（觸及控制升級或源頭治理的比例）。
            分隔線為各廠中位數。
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-line bg-surface-inset px-3 py-1 text-2xs font-semibold text-ink-muted">
          總處限定
        </span>
      </div>

      {/* 總覽數字 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-line bg-surface-inset px-3.5 py-2.5">
          <p className="text-2xs text-ink-faint">整體含金量</p>
          <p className="font-numeric mt-0.5 text-xl font-bold text-accent">{pct(data.overall.goldRatio)}</p>
        </div>
        <div className="rounded-lg border border-line bg-surface-inset px-3.5 py-2.5">
          <p className="text-2xs text-ink-faint">回覆具體率</p>
          <p className="font-numeric mt-0.5 text-xl font-bold text-ink">{pct(data.overall.specificRate)}</p>
        </div>
        <div className="rounded-lg border border-line bg-surface-inset px-3.5 py-2.5">
          <p className="text-2xs text-ink-faint">已分級件數</p>
          <p className="font-numeric mt-0.5 text-xl font-bold text-ink">
            {data.overall.classifiedCount.toLocaleString("zh-TW")}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface-inset px-3.5 py-2.5">
          <p className="text-2xs text-ink-faint">尚未填寫改善方式</p>
          <p className="font-numeric mt-0.5 text-xl font-bold text-ink">
            {data.overall.noActionCount.toLocaleString("zh-TW")}
          </p>
        </div>
      </div>

      {/* 層級分布 */}
      <div className="font-numeric flex flex-wrap items-center gap-x-4 gap-y-1.5 text-2xs text-ink-muted">
        <span className="font-semibold text-ink-faint">層級分布</span>
        <span>D 源頭治理 {D.toLocaleString("zh-TW")}</span>
        <span>C 控制升級 {C.toLocaleString("zh-TW")}</span>
        <span>B 管理補強 {B.toLocaleString("zh-TW")}</span>
        <span>A 表面結案 {A.toLocaleString("zh-TW")}</span>
      </div>

      {!hasData ? (
        <p className="rounded-lg border border-line bg-surface-inset px-4 py-8 text-center text-xs text-ink-faint">
          尚無已填寫改善方式的缺失紀錄，無法計算含金量。
        </p>
      ) : (
        <>
          {/* 散佈圖 */}
          <div className="overflow-x-auto">
            <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[480px]" role="img">
              {/* 座標軸 */}
              <line
                x1={PAD_L} y1={PAD_T + plotH} x2={W - PAD_R} y2={PAD_T + plotH}
                stroke="var(--chart-grid)" strokeWidth={1}
              />
              <line
                x1={PAD_L} y1={PAD_T} x2={PAD_L} y2={PAD_T + plotH}
                stroke="var(--chart-grid)" strokeWidth={1}
              />

              {/* 中位數分隔線 —— 四象限的界線 */}
              {midX !== null && (
                <line
                  x1={midX} y1={PAD_T} x2={midX} y2={PAD_T + plotH}
                  stroke="var(--chart-axis)" strokeWidth={1} strokeDasharray="4 4" strokeOpacity={0.6}
                />
              )}
              {midY !== null && (
                <line
                  x1={PAD_L} y1={midY} x2={W - PAD_R} y2={midY}
                  stroke="var(--chart-axis)" strokeWidth={1} strokeDasharray="4 4" strokeOpacity={0.6}
                />
              )}

              {/* 象限名稱 */}
              {midX !== null && midY !== null && (
                <>
                  <text x={W - PAD_R - 6} y={PAD_T + 12} textAnchor="end"
                    fill="var(--chart-axis)" fontSize={10} fontWeight={600}>
                    {QUADRANTS.highHigh.name}
                  </text>
                  <text x={W - PAD_R - 6} y={PAD_T + plotH - 6} textAnchor="end"
                    fill="var(--chart-axis)" fontSize={10} fontWeight={600}>
                    {QUADRANTS.highLow.name}
                  </text>
                  <text x={PAD_L + 6} y={PAD_T + 12}
                    fill="var(--chart-axis)" fontSize={10} fontWeight={600}>
                    {QUADRANTS.lowHigh.name}
                  </text>
                  <text x={PAD_L + 6} y={PAD_T + plotH - 6}
                    fill="var(--chart-axis)" fontSize={10} fontWeight={600}>
                    {QUADRANTS.lowLow.name}
                  </text>
                </>
              )}

              {/* Y 軸刻度 */}
              {[0, 0.5, 1].map((r) => (
                <text key={r} x={PAD_L - 8} y={PAD_T + plotH - r * plotH + 3} textAnchor="end"
                  fill="var(--chart-axis)" fontSize={9}>
                  {Math.round(goldCeil * r)}%
                </text>
              ))}
              {/* X 軸刻度 */}
              {[0, 0.5, 1].map((r) => (
                <text key={r} x={PAD_L + r * plotW} y={H - PAD_B + 16} textAnchor="middle"
                  fill="var(--chart-axis)" fontSize={9}>
                  {Math.round(countCeil * r)}
                </text>
              ))}
              <text x={W / 2} y={H - 6} textAnchor="middle"
                fill="var(--chart-axis)" fontSize={9}>
                安衛缺失件數
              </text>

              {/* 各廠資料點。樣本不足者淡化，且不列入標竿判讀 */}
              {plotted.map((p) => {
                const isHovered = hovered === p.plantId;
                return (
                  <g key={p.plantId}
                    onMouseEnter={() => setHovered(p.plantId)}
                    onMouseLeave={() => setHovered(null)}
                    style={{ cursor: "pointer" }}
                  >
                    <circle
                      cx={getX(p.inspectionCount)}
                      cy={getY(p.goldRatio as number)}
                      r={isHovered ? 7 : 5}
                      className={p.belowMinSample ? "text-ink-faint" : "text-accent"}
                      fill="currentColor"
                      fillOpacity={p.belowMinSample ? 0.45 : 0.85}
                    />
                    <title>
                      {`${p.plantId}｜安衛缺失 ${p.inspectionCount} 件｜含金量 ${pct(p.goldRatio)}` +
                        (p.belowMinSample ? `（樣本不足 ${data.minSampleSize} 筆）` : "")}
                    </title>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* 游標所在的廠 */}
          {hoveredPlant && (
            <div className="rounded-lg border border-line bg-surface-inset px-4 py-3">
              <p className="text-xs font-semibold text-ink">
                {hoveredPlant.plantId}
                <span className="ml-2 font-normal text-ink-faint">{hoveredPlant.region}</span>
              </p>
              <p className="font-numeric mt-1 text-2xs text-ink-muted">
                安衛缺失 {hoveredPlant.inspectionCount} 件 · 已分級 {hoveredPlant.classifiedCount} 件 ·
                含金量 {pct(hoveredPlant.goldRatio)} · 具體率 {pct(hoveredPlant.specificRate)}
                {hoveredPlant.belowMinSample && `（樣本不足 ${data.minSampleSize} 筆，僅供參考）`}
              </p>
            </div>
          )}

          {/* 象限說明 */}
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.values(QUADRANTS).map((q) => (
              <div key={q.name} className="rounded-lg border border-line bg-surface-inset px-3 py-2">
                <p className="text-2xs font-semibold text-ink">{q.name}</p>
                <p className="mt-0.5 text-2xs leading-relaxed text-ink-faint">{q.desc}</p>
              </div>
            ))}
          </div>

          {/* 明細：桌機表格 */}
          <div className="hidden md:block">
            <table className="w-full text-2xs">
              <thead>
                <tr className="border-b border-line text-left text-ink-faint">
                  <th className="py-2 font-semibold">廠區</th>
                  <th className="py-2 text-right font-semibold">安衛缺失件數</th>
                  <th className="py-2 text-right font-semibold">已分級</th>
                  <th className="py-2 text-right font-semibold">含金量</th>
                  <th className="py-2 text-right font-semibold">具體率</th>
                  <th className="py-2 text-right font-semibold">D / C / B / A</th>
                </tr>
              </thead>
              <tbody>
                {data.plants.map((p) => (
                  <tr key={p.plantId} className="border-b border-line last:border-0">
                    <td className="py-2 text-ink">
                      {p.plantId}
                      {p.belowMinSample && (
                        <span className="ml-1.5 text-ink-faint">樣本不足</span>
                      )}
                    </td>
                    <td className="font-numeric py-2 text-right text-ink-muted">{p.inspectionCount}</td>
                    <td className="font-numeric py-2 text-right text-ink-muted">{p.classifiedCount}</td>
                    <td className={`font-numeric py-2 text-right font-semibold ${p.belowMinSample ? "text-ink-faint" : "text-ink"}`}>
                      {pct(p.goldRatio)}
                    </td>
                    <td className="font-numeric py-2 text-right text-ink-muted">{pct(p.specificRate)}</td>
                    <td className="font-numeric py-2 text-right text-ink-faint">
                      {p.byLevel.D} / {p.byLevel.C} / {p.byLevel.B} / {p.byLevel.A}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 明細：手機卡片 */}
          <div className="space-y-2 md:hidden">
            {data.plants.map((p) => (
              <div key={p.plantId} className="rounded-lg border border-line bg-surface-inset px-3 py-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-xs font-semibold text-ink">{p.plantId}</p>
                  <p className={`font-numeric text-sm font-bold ${p.belowMinSample ? "text-ink-faint" : "text-accent"}`}>
                    {pct(p.goldRatio)}
                  </p>
                </div>
                <p className="font-numeric mt-1 text-2xs text-ink-muted">
                  安衛缺失 {p.inspectionCount} 件 · 已分級 {p.classifiedCount} · 具體率 {pct(p.specificRate)}
                </p>
                <p className="font-numeric mt-0.5 text-2xs text-ink-faint">
                  D {p.byLevel.D} · C {p.byLevel.C} · B {p.byLevel.B} · A {p.byLevel.A}
                  {p.belowMinSample && `（樣本不足 ${data.minSampleSize} 筆）`}
                </p>
              </div>
            ))}
          </div>
        </>
      )}

      <p className="rounded-lg border border-line bg-surface-inset px-4 py-3 text-2xs leading-relaxed text-ink-faint">
        <Icon name="info" size={12} className="mr-1 inline align-[-2px]" />
        改善層級由矯正措施的文字判讀而來，屬輔助判斷，不寫入填報紀錄，規則調整後可整批重算。
        樣本少於 {data.minSampleSize} 筆的廠僅供參考，不列入標竿比較。
      </p>
    </div>
  );
}
