"use client";

import React from "react";

// ─── 型別 ────────────────────────────────────────────────────────
export interface KPIBannerData {
  hazard: {
    total: number;
    /** null = 本年度尚無缺失紀錄，不是 0% */
    rectificationRate: number | null;
    byStatus: { pending: number; inProgress: number; closed: number };
  };
  incident: {
    byLevel: { nearMiss: number; lightInjury: number; disabling: number; fatality?: number };
    daysSinceLastDisabling: number | null;
  };
  training: {
    totalManHours: number;
    totalAttendees: number;
  };
  monthlyTrend?: Array<{
    month: string;
    hazardCount: number;
    disablingCount: number;
    violationCount: number;
    trainingManHours: number;
  }>;
}

// ─── 單張 KPI 卡片 ───────────────────────────────────────────────
type BadgeVariant = "success" | "warning" | "danger" | "info" | "neutral";

interface KPICardProps {
  label: string;
  unit?: string;
  displayValue: string;
  isTextValue?: boolean;
  valueTone?: "default" | "danger" | "muted";
  subLabel: string;
  subValue: string;
  subValueTone?: "default" | "danger";
  badge?: string;
  badgeVariant?: BadgeVariant;
  progressRate?: number | null;
  isLoading?: boolean;
}

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  success: "bg-ok-soft text-ok border-ok-line",
  warning: "bg-warn-soft text-warn border-warn-line",
  danger:  "bg-danger-soft text-danger border-danger-line",
  info:    "bg-accent-soft text-accent border-accent-line",
  neutral: "bg-surface-inset text-ink-muted border-line",
};

const VALUE_TONE_CLASSES: Record<"default" | "danger" | "muted", string> = {
  default: "text-ink",
  danger:  "text-danger",
  muted:   "text-ink-faint",
};

function KPICard({
  label,
  unit,
  displayValue,
  isTextValue = false,
  valueTone = "default",
  subLabel,
  subValue,
  subValueTone = "default",
  badge,
  badgeVariant = "neutral",
  progressRate,
  isLoading = false,
}: KPICardProps) {
  if (isLoading) {
    return (
      <div className="space-y-3 rounded-lg border border-line bg-surface p-4 shadow-sm">
        <div className="h-3.5 w-24 animate-pulse rounded bg-surface-inset" />
        <div className="h-8 w-20 animate-pulse rounded bg-surface-inset" />
        <div className="h-3 w-28 animate-pulse rounded bg-surface-inset" />
      </div>
    );
  }

  const progressBarTone =
    progressRate !== null && progressRate !== undefined
      ? progressRate >= 90
        ? "bg-ok"
        : progressRate >= 70
          ? "bg-warn"
          : "bg-danger"
      : null;

  return (
    <div className="flex flex-col justify-between rounded-lg border border-line bg-surface p-4 shadow-sm">
      {/* 標題與狀態標籤 */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink-muted">{label}</span>
        {badge && (
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-2xs font-semibold ${BADGE_CLASSES[badgeVariant]}`}
          >
            {badge}
          </span>
        )}
      </div>

      {/* 主數值 */}
      <div>
        <div className="flex items-baseline gap-1.5">
          <span
            className={`${
              isTextValue
                ? "text-xl font-bold leading-tight sm:text-2xl"
                : "font-numeric text-2xl font-bold leading-none tracking-tight sm:text-3xl"
            } ${VALUE_TONE_CLASSES[valueTone]}`}
          >
            {displayValue}
          </span>
          {unit && (
            <span className="shrink-0 text-xs font-medium text-ink-faint">
              {unit}
            </span>
          )}
        </div>

        {/* 結案率進度條（僅在有結案率資料時顯示） */}
        {progressBarTone !== null && progressRate !== null && progressRate !== undefined && (
          <div
            className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-inset"
            aria-hidden="true"
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${progressBarTone}`}
              style={{ width: `${Math.min(Math.max(progressRate, 0), 100)}%` }}
            />
          </div>
        )}
      </div>

      {/* 副資訊 */}
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-2.5 text-2xs">
        <span className="text-ink-faint">{subLabel}</span>
        <span
          className={`font-numeric font-semibold ${
            subValueTone === "danger" ? "text-danger" : "text-ink"
          }`}
        >
          {subValue}
        </span>
      </div>
    </div>
  );
}

// ─── 主元件 KPIBanner ────────────────────────────────────────────
export function KPIBanner({
  data,
  isLoading = false,
}: {
  data: KPIBannerData | null;
  isLoading?: boolean;
}) {
  const streakDays = data?.incident.daysSinceLastDisabling ?? null;
  const disablingCount = data?.incident.byLevel.disabling ?? 0;
  const fatalityCount = data?.incident.byLevel.fatality ?? 0;
  const severeCount = disablingCount + fatalityCount;
  const rectRate = data?.hazard.rectificationRate ?? null;
  const openHazardCount = data
    ? data.hazard.byStatus.pending + data.hazard.byStatus.inProgress
    : null;
  const incidentTotal = data
    ? data.incident.byLevel.nearMiss +
      data.incident.byLevel.lightInjury +
      data.incident.byLevel.disabling +
      fatalityCount
    : null;

  const cards: KPICardProps[] = [
    {
      label: "無災害連續天數",
      displayValue: !data
        ? "—"
        : streakDays === null
          ? "無失能紀錄"
          : streakDays.toLocaleString("zh-TW"),
      isTextValue: Boolean(data && streakDays === null),
      unit: data && streakDays !== null ? "天" : undefined,
      valueTone: !data ? "muted" : "default",
      subLabel: fatalityCount > 0 ? "本年失能／死亡" : "本年失能件數",
      subValue: data
        ? fatalityCount > 0
          ? `${disablingCount.toLocaleString("zh-TW")} 失能 / ${fatalityCount.toLocaleString("zh-TW")} 死亡`
          : `${disablingCount.toLocaleString("zh-TW")} 件`
        : "—",
      subValueTone: data && severeCount > 0 ? "danger" : "default",
      badge: !data
        ? "尚無資料"
        : streakDays === null
          ? "本年零失能"
          : streakDays > 365
            ? "優良"
            : streakDays > 90
              ? "良好"
              : "注意",
      badgeVariant: !data
        ? "neutral"
        : streakDays === null
          ? "success"
          : streakDays > 365
            ? "success"
            : streakDays > 90
              ? "info"
              : "danger",
    },
    {
      label: "安衛缺失結案率",
      displayValue: !data || rectRate === null ? "—" : `${rectRate}`,
      unit: data && rectRate !== null ? "%" : undefined,
      valueTone:
        !data || rectRate === null
          ? "muted"
          : rectRate < 70
            ? "danger"
            : "default",
      subLabel: "未結案件數",
      subValue:
        openHazardCount !== null
          ? `${openHazardCount.toLocaleString("zh-TW")} 件`
          : "—",
      badge:
        !data || rectRate === null
          ? "尚無資料"
          : rectRate >= 90
            ? "達標"
            : rectRate >= 70
              ? "改善中"
              : "待加強",
      badgeVariant:
        !data || rectRate === null
          ? "neutral"
          : rectRate >= 90
            ? "success"
            : rectRate >= 70
              ? "warning"
              : "danger",
      progressRate: rectRate,
    },
    {
      label: "本年職災通報",
      displayValue:
        incidentTotal !== null ? incidentTotal.toLocaleString("zh-TW") : "—",
      unit: incidentTotal !== null ? "件" : undefined,
      valueTone:
        incidentTotal === null
          ? "muted"
          : severeCount > 0
            ? "danger"
            : "default",
      subLabel: fatalityCount > 0 ? "虛驚 / 輕傷 / 失能 / 死亡" : "虛驚 / 輕傷 / 失能",
      subValue: data
        ? fatalityCount > 0
          ? `${data.incident.byLevel.nearMiss} / ${data.incident.byLevel.lightInjury} / ${data.incident.byLevel.disabling} / ${fatalityCount}`
          : `${data.incident.byLevel.nearMiss} / ${data.incident.byLevel.lightInjury} / ${data.incident.byLevel.disabling}`
        : "—",
      subValueTone: data && severeCount > 0 ? "danger" : "default",
      badge: !data
        ? "尚無資料"
        : fatalityCount > 0
          ? "有死亡事故"
          : disablingCount === 0
            ? "零失能"
            : "有失能",
      badgeVariant: !data
        ? "neutral"
        : severeCount === 0
          ? "success"
          : "danger",
    },
    {
      label: "教育訓練人時",
      displayValue: data
        ? Math.round(data.training.totalManHours).toLocaleString("zh-TW")
        : "—",
      unit: data ? "hr" : undefined,
      valueTone: data ? "default" : "muted",
      subLabel: "參訓人次",
      subValue: data
        ? `${data.training.totalAttendees.toLocaleString("zh-TW")} 人次`
        : "—",
      badge: "本年累計",
      badgeVariant: "neutral",
    },
  ];

  return (
    <section aria-label="關鍵績效指標">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((card) => (
          <KPICard key={card.label} {...card} isLoading={isLoading} />
        ))}
      </div>
    </section>
  );
}
