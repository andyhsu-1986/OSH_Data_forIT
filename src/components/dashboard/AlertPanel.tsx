"use client";

import { Icon } from "@/components/ui/Icon";
import React, { useState } from "react";
import Link from "next/link";

export interface AlertItem {
  id: string;
  level: "critical" | "warning" | "info";
  title: string;
  detail: string;
  plant: string;
  dueDate?: string;
  actionHref?: string;
  actionLabel?: string;
}

const LEVEL_CONFIG = {
  critical: {
    edge:  "border-l-danger",
    dot:   "bg-danger",
    badge: "bg-danger-soft text-danger border-danger-line",
    label: "緊急",
  },
  warning: {
    edge:  "border-l-warn",
    dot:   "bg-warn",
    badge: "bg-warn-soft text-warn border-warn-line",
    label: "待處理",
  },
  info: {
    edge:  "border-l-accent",
    dot:   "bg-accent",
    badge: "bg-accent-soft text-accent border-accent-line",
    label: "提醒",
  },
};

export interface AlertPanelProps {
  /** 由 /api/dashboard/summary 產生的真實警示清單 */
  alerts?: AlertItem[];
  isLoading?: boolean;
  /** 首頁摘要只顯示最優先項目；完整分析區可省略此值 */
  maxItems?: number;
}

export function AlertPanel({ alerts, isLoading, maxItems }: AlertPanelProps) {
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [filterLevel, setFilterLevel] = useState<"all" | "critical" | "warning" | "info">("all");

  const allAlerts = alerts ?? [];

  const visible = allAlerts.filter((a) => {
    if (dismissed.has(a.id)) return false;
    if (filterLevel !== "all" && a.level !== filterLevel) return false;
    return true;
  });
  const displayed = typeof maxItems === "number" ? visible.slice(0, maxItems) : visible;

  const criticalCount = allAlerts.filter((a) => a.level === "critical" && !dismissed.has(a.id)).length;

  if (isLoading) {
    return (
      <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
        <div className="border-b border-line bg-surface-inset px-5 py-4">
          <div className="h-5 w-40 animate-pulse rounded bg-surface-raised" />
        </div>
        <div className="divide-y divide-line">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-16 animate-pulse bg-surface-inset" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
      {/* 標頭 */}
      <div className="flex flex-col gap-3 border-b border-line bg-surface-inset px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
            <Icon name="siren" size={16} className="text-danger" />
            需優先處理事項
            {criticalCount > 0 && (
              <span className="font-numeric inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-2xs font-bold text-danger-fg">
                {criticalCount}
              </span>
            )}
          </h3>
          <p className="mt-0.5 text-2xs text-ink-faint">逾期缺失與未達標項目</p>
        </div>

        {/* 等級篩選 */}
        <div className="flex flex-wrap items-center gap-1">
          {(["all", "critical", "warning", "info"] as const).map((lv) => (
            <button
              key={lv}
              type="button"
              onClick={() => setFilterLevel(lv)}
              className={`min-h-11 rounded-md border px-3 py-1 text-xs font-semibold transition sm:min-h-8 sm:px-2.5 sm:text-2xs ${
                filterLevel === lv
                  ? "border-line bg-surface text-ink shadow-sm"
                  : "border-transparent text-ink-muted hover:text-ink"
              }`}
            >
              {lv === "all" ? "全部" : lv === "critical" ? "緊急" : lv === "warning" ? "待處理" : "提醒"}
            </button>
          ))}
        </div>
      </div>

      {/* 警示列表 */}
      {visible.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <Icon name="check-circle" size={26} className="mx-auto mb-2 text-ok" />
          <p className="text-sm font-semibold text-ink">目前沒有逾期或未達標項目</p>
        </div>
      ) : (
        <div className="divide-y divide-line">
          {displayed.map((alert) => {
            const cfg = LEVEL_CONFIG[alert.level];
            return (
              <div
                key={alert.id}
                className={`flex items-start gap-3.5 border-l-[3px] bg-surface px-5 py-3.5 transition hover:bg-surface-raised ${cfg.edge}`}
              >
                {/* 狀態指示點 */}
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${cfg.dot}`} aria-hidden="true" />

                {/* 內容 */}
                <div className="min-w-0 flex-1">
                  <div className="mb-0.5 flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-2 py-0.5 text-2xs font-semibold ${cfg.badge}`}>
                      {cfg.label}
                    </span>
                    <p className="text-xs font-semibold leading-tight text-ink">{alert.title}</p>
                  </div>
                  <p className="text-xs leading-snug text-ink-muted">{alert.detail}</p>
                  {alert.dueDate && (
                    <p className="mt-0.5 text-2xs text-ink-faint">
                      期限：{alert.dueDate}
                    </p>
                  )}
                </div>

                {/* 操作按鈕 */}
                <div className="flex shrink-0 items-center gap-1.5">
                  {alert.actionHref && (
                    <Link
                      href={alert.actionHref}
                      className="inline-flex min-h-11 items-center whitespace-nowrap rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted transition hover:border-line-strong hover:bg-surface-inset hover:text-ink sm:min-h-8 sm:px-2.5 sm:text-2xs"
                    >
                      {alert.actionLabel}
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => setDismissed((d) => new Set(d).add(alert.id))}
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-md text-ink-faint transition hover:bg-surface-inset hover:text-ink sm:min-h-8 sm:min-w-8"
                    title="標記為已讀"
                    aria-label="標記為已讀"
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 底部 */}
      {(dismissed.size > 0 || displayed.length < visible.length) && (
        <div className="flex items-center justify-between border-t border-line bg-surface-inset px-5 py-3">
          <p className="text-xs text-ink-faint">
            {displayed.length < visible.length
              ? `顯示最優先 ${displayed.length} 筆，共 ${visible.length} 筆`
              : `已標記 ${dismissed.size} 筆為已讀`}
          </p>
          {dismissed.size > 0 && (
            <button
              type="button"
              onClick={() => setDismissed(new Set())}
              className="min-h-11 px-2 text-xs font-semibold text-ink-muted transition hover:text-ink sm:min-h-0"
            >
              全部恢復顯示
            </button>
          )}
        </div>
      )}
    </div>
  );
}
