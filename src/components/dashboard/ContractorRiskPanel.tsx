"use client";

import React from "react";
import { Icon } from "@/components/ui/Icon";
import type { ContractorRiskEntry } from "@/lib/dashboardAnalytics";

interface ContractorRiskPanelProps {
  items: ContractorRiskEntry[] | undefined;
  isHeadquarters: boolean;
}

export function ContractorRiskPanel({
  items,
  isHeadquarters,
}: ContractorRiskPanelProps) {
  const list = items ?? [];
  const title = isHeadquarters ? "跨廠承攬商風險排行" : "本廠承攬商違規排行";
  const subtitle = isHeadquarters
    ? "優先標示曾遭停工改善或終止合約之承攬商。"
    : "統計本年度本廠承攬商違規次數與累計罰款，優先標示曾遭停工改善或終止合約之承攬商。";

  return (
    <section className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
      <div className="border-b border-line bg-surface-inset px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
            <Icon name="hardhat" size={16} className="text-warn" />
            {title}
          </h3>
          {list.length > 0 && (
            <span className="font-numeric rounded-full border border-line bg-surface px-2.5 py-0.5 text-2xs font-semibold text-ink-muted">
              前 {list.length} 名
            </span>
          )}
        </div>
        <p className="mt-1 text-2xs leading-relaxed text-ink-faint">{subtitle}</p>
      </div>

      {list.length === 0 ? (
        <div className="space-y-2 px-5 py-10 text-center">
          <Icon name="check-circle" size={24} className="mx-auto text-ok" />
          <p className="text-sm font-semibold text-ink-muted">本年度尚無承攬商違規紀錄</p>
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((item, idx) => (
            <li
              key={item.key}
              className="flex flex-col gap-2 px-5 py-3.5 transition hover:bg-surface-raised sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-surface-inset font-numeric text-2xs font-bold text-ink-muted">
                    {idx + 1}
                  </span>
                  <span className="truncate text-sm font-semibold text-ink">
                    {item.name}
                  </span>
                  {item.hasSevereAction && (
                    <span
                      title={`曾遭停工改善或終止合約 ${item.severeCount} 次`}
                      className="inline-flex items-center gap-1 rounded-full border border-danger-line bg-danger-soft px-2 py-0.5 text-2xs font-semibold text-danger"
                    >
                      <Icon name="alert-triangle" size={11} />
                      曾遭停工／解約
                    </span>
                  )}
                </div>

                {isHeadquarters && item.plants.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pl-7">
                    <span
                      title={item.plants.join("、")}
                      className="rounded border border-warn-line bg-warn-soft px-1.5 py-0.5 font-numeric text-2xs font-semibold text-warn"
                    >
                      跨 {item.plantCount} 廠
                    </span>
                    {item.plants.slice(0, 4).map((p) => (
                      <span
                        key={p}
                        className="rounded border border-line bg-surface-inset px-1.5 py-0.5 text-2xs text-ink-muted"
                      >
                        {p}
                      </span>
                    ))}
                    {item.plants.length > 4 && (
                      <span
                        title={item.plants.slice(4).join("、")}
                        className="text-2xs text-ink-faint"
                      >
                        +{item.plants.length - 4} 廠
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-4 pl-7 text-xs sm:pl-0">
                <div className="text-right">
                  <p className="font-numeric text-sm font-bold text-ink">
                    {item.violationCount.toLocaleString("zh-TW")}
                    <span className="ml-0.5 text-2xs font-normal text-ink-faint">次</span>
                  </p>
                  <p className="text-2xs text-ink-faint">違規次數</p>
                </div>
                <div className="min-w-[104px] text-right">
                  {(() => {
                    const twd = item.totalFineTwd ?? 0;
                    const rmb = item.totalFineRmb ?? 0;
                    if (twd > 0 && rmb > 0) {
                      return (
                        <div className="font-numeric text-xs font-bold leading-snug text-warn">
                          <p>NT$ {twd.toLocaleString("zh-TW")}</p>
                          <p>RMB {rmb.toLocaleString("zh-TW")}</p>
                        </div>
                      );
                    }
                    if (rmb > 0) {
                      return (
                        <p className="font-numeric text-sm font-bold text-warn">
                          RMB {rmb.toLocaleString("zh-TW")}
                        </p>
                      );
                    }
                    if (twd > 0) {
                      return (
                        <p className="font-numeric text-sm font-bold text-warn">
                          NT$ {twd.toLocaleString("zh-TW")}
                        </p>
                      );
                    }
                    return (
                      <p className="font-numeric text-sm font-bold text-ink-faint">
                        {item.totalFine > 0
                          ? `NT$ ${item.totalFine.toLocaleString("zh-TW")}`
                          : "—"}
                      </p>
                    );
                  })()}
                  <p className="text-2xs text-ink-faint">累計罰款</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
