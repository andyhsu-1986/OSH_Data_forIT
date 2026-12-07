"use client";

import React from "react";
import { Icon } from "@/components/ui/Icon";

export interface PlantInsightsData {
  byDepartment: { department: string; count: number }[];
  improvementOverall: {
    classifiedCount: number;
    noActionCount: number;
    goldRatio: number | null;
    specificRate: number | null;
    byLevel: { A: number; B: number; C: number; D: number };
  };
}

interface PlantInsightsPanelProps {
  insights?: PlantInsightsData | null;
  title?: string;
}

const LEVEL_ROWS: {
  key: "D" | "C" | "B" | "A";
  label: string;
  desc: string;
  barClass: string;
  badgeClass: string;
}[] = [
  {
    key: "D",
    label: "D 源頭治理",
    desc: "消除危害或工程改造",
    barClass: "bg-ok",
    badgeClass: "border-ok-line bg-ok-soft text-ok",
  },
  {
    key: "C",
    label: "C 控制升級",
    desc: "制度、防護聯鎖或程序升級",
    barClass: "bg-accent",
    badgeClass: "border-accent-line bg-accent-soft text-accent",
  },
  {
    key: "B",
    label: "B 現場修繕",
    desc: "修復、補強或汰換設備",
    barClass: "bg-warn",
    badgeClass: "border-warn-line bg-warn-soft text-warn",
  },
  {
    key: "A",
    label: "A 行為提醒",
    desc: "口頭宣導、清理或張貼標示",
    barClass: "bg-line-strong",
    badgeClass: "border-line-strong bg-surface-inset text-ink-muted",
  },
];

function fmtPct(val: number | null): string {
  return val === null ? "—" : `${val}%`;
}

export function PlantInsightsPanel({
  insights,
  title,
}: PlantInsightsPanelProps) {
  if (!insights) return null;

  const { byDepartment, improvementOverall } = insights;
  const maxDeptCount = Math.max(...byDepartment.map((d) => d.count), 1);
  const totalClassified = improvementOverall.classifiedCount;
  const hasImprovementData =
    totalClassified > 0 || improvementOverall.noActionCount > 0;

  return (
    <section className="space-y-3">
      {title && (
        <h3 className="text-sm font-bold text-ink">{title}</h3>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 左卡：各部門安衛缺失統計 */}
        <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
          <div className="border-b border-line bg-surface-inset px-5 py-3.5">
            <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
              <Icon name="clipboard" size={15} className="text-accent" />
              各部門安衛缺失統計
            </h4>
            <p className="mt-0.5 text-2xs text-ink-faint">
              本年度依責任部門彙整前 10 名缺失分布
            </p>
          </div>

          <div className="p-5">
            {byDepartment.length === 0 ? (
              <div className="py-8 text-center text-xs text-ink-faint">
                本年度尚無部門缺失統計資料
              </div>
            ) : (
              <ul className="space-y-3">
                {byDepartment.map((item) => {
                  const widthPct = Math.max(
                    6,
                    Math.round((item.count / maxDeptCount) * 100)
                  );
                  return (
                    <li key={item.department} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-ink">
                          {item.department}
                        </span>
                        <span className="shrink-0 font-numeric font-semibold text-ink-muted">
                          {item.count.toLocaleString("zh-TW")} 件
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-inset">
                        <div
                          className="h-full rounded-full bg-accent transition-all duration-300"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* 右卡：本廠改善品質分布 */}
        <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
          <div className="border-b border-line bg-surface-inset px-5 py-3.5">
            <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
              <Icon name="target" size={15} className="text-accent" />
              本廠改善品質分布
            </h4>
            <p className="mt-0.5 text-2xs text-ink-faint">
              含金量定義為觸及「C 控制升級 + D 源頭治理」占已分級案件之比例
            </p>
          </div>

          <div className="space-y-4 p-5">
            {!hasImprovementData ? (
              <div className="py-8 text-center text-xs text-ink-faint">
                本年度尚無安衛缺失改善紀錄
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-md border border-line bg-surface-inset px-4 py-3">
                    <p className="text-2xs font-semibold text-ink-muted">
                      改善含金量（C + D）
                    </p>
                    <p className="mt-1 font-numeric text-2xl font-bold text-accent">
                      {fmtPct(improvementOverall.goldRatio)}
                    </p>
                  </div>
                  <div className="rounded-md border border-line bg-surface-inset px-4 py-3">
                    <p className="text-2xs font-semibold text-ink-muted">
                      回覆具體率
                    </p>
                    <p className="mt-1 font-numeric text-2xl font-bold text-ink">
                      {fmtPct(improvementOverall.specificRate)}
                    </p>
                  </div>
                </div>

                <ul className="space-y-2.5">
                  {LEVEL_ROWS.map((row) => {
                    const count = improvementOverall.byLevel[row.key];
                    const share =
                      totalClassified > 0
                        ? Math.round((count / totalClassified) * 100)
                        : 0;
                    return (
                      <li key={row.key} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`shrink-0 rounded border px-1.5 py-0.5 text-2xs font-semibold ${row.badgeClass}`}
                            >
                              {row.label}
                            </span>
                            <span className="truncate text-2xs text-ink-faint">
                              {row.desc}
                            </span>
                          </div>
                          <span className="shrink-0 font-numeric font-semibold text-ink">
                            {count.toLocaleString("zh-TW")} 件
                            {totalClassified > 0 && (
                              <span className="ml-1 text-2xs font-normal text-ink-faint">
                                ({share}%)
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-inset">
                          <div
                            className={`h-full rounded-full ${row.barClass}`}
                            style={{ width: `${share}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <p className="border-t border-line pt-2.5 text-2xs text-ink-faint">
                  已分級案件{" "}
                  <span className="font-numeric font-semibold text-ink-muted">
                    {improvementOverall.classifiedCount.toLocaleString("zh-TW")}
                  </span>{" "}
                  件
                  {improvementOverall.noActionCount > 0 && (
                    <>
                      {" · "}尚未填寫矯正措施{" "}
                      <span className="font-numeric font-semibold text-warn">
                        {improvementOverall.noActionCount.toLocaleString("zh-TW")}
                      </span>{" "}
                      件
                    </>
                  )}
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
