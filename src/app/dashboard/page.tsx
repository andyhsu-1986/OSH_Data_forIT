"use client";

import React, { Suspense, useState, useMemo, useEffect, useCallback } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { AppShell } from "@/components/layout/AppShell";
import { ComplianceTooltip } from "@/components/dashboard/ComplianceTooltip";
import { TrendIndicator } from "@/components/dashboard/TrendIndicator";
import { DataGrid, type PlantMetric } from "@/components/dashboard/DataGrid";
import { InteractiveCharts, type MonthlyTrendPoint, type HazardTypeSlice } from "@/components/dashboard/InteractiveCharts";
import { YoYComparison, type ComparisonData } from "@/components/dashboard/YoYComparison";
import { AlertPanel, type AlertItem } from "@/components/dashboard/AlertPanel";
import { HeatPanel } from "@/components/dashboard/HeatPanel";
import {
  ImprovementQuadrant,
  type ImprovementQuadrantData,
} from "@/components/dashboard/ImprovementQuadrant";
import { OverdueBanner } from "@/components/dashboard/OverdueBanner";
import { KPIBanner } from "@/components/dashboard/KPIBanner";
import { PlantStatusWall } from "@/components/dashboard/PlantStatusWall";
import { WeeklyComplianceMatrix } from "@/components/dashboard/WeeklyComplianceMatrix";
import { ContractorRiskPanel } from "@/components/dashboard/ContractorRiskPanel";
import {
  PlantInsightsPanel,
  type PlantInsightsData,
} from "@/components/dashboard/PlantInsightsPanel";
import { Icon } from "@/components/ui/Icon";
import { fetchApi } from "@/lib/fetchApi";
import {
  getDashboardRegionLabel,
  type DashboardRegion,
} from "@/lib/dashboardScope";
import {
  TAIWAN_CEMENT_PLANTS,
  TAIWAN_PLANTS,
  TAIWAN_PREMIX_PLANTS,
} from "@/lib/plants";
import { getPlatformYearOptions } from "@/lib/yearOptions";
import type {
  ContractorRiskEntry,
  WeeklyComplianceSummary,
} from "@/lib/dashboardAnalytics";

/** 區塊小標，讓多組卡片清楚分層 */
function SectionLabel({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <div className="mb-2.5 flex items-baseline gap-2">
      <h3 className="text-xs font-semibold text-ink-muted">{children}</h3>
      {hint && <span className="text-2xs text-ink-faint">{hint}</span>}
      <span className="ml-1 h-px flex-1 bg-line" />
    </div>
  );
}

// ─── API 回應型別 ────────────────────────────────────────────────
interface DashboardSummaryData {
  meta: {
    year: number;
    plantId: string;
    region: DashboardRegion;
    regionLabel?: string;
    canFilterRegion: boolean;
    scopedPlantCount: number;
    currentMonth: string;
    prevMonth?: string;
    targetReportMonth?: string | null;
    queriedAt: string;
  };
  hazard: {
    total: number;
    byStatus: { pending: number; inProgress: number; closed: number };
    overdue: number;
    overdueCurrentYear?: number;
    rectificationRate: number | null;
    byType: HazardTypeSlice[];
  };
  incident: {
    total: number;
    byLevel: { nearMiss: number; lightInjury: number; disabling: number; fatality: number };
    daysSinceLastDisabling: number | null;
    totalDisabledDays: number;
    totalWorkManHours: number;
    frDataAvailable: boolean;
    srDataAvailable: boolean;
    fr: number | null;
    sr: number | null;
    rawFr?: number | null;
    rawSr?: number | null;
    matchedDisablingCount?: number;
    matchedFatalityCount?: number;
    matchedRateIncidentCount?: number;
    matchedDisabledDays?: number;
    matchedWorkManHours?: number;
    workHoursCoverage?: {
      reportedPlants: number;
      scopedPlants: number;
      coveragePct: number;
      isPartial: boolean;
    };
  };
  violation: { total: number };
  training: { total: number; totalManHours: number; totalAttendees: number };
  /** 整改含金量象限；廠區帳號在後端就拿不到這段資料，一律為 null */
  improvementQuadrant: ImprovementQuadrantData | null;
  hseCompliance: {
    totalPlants: number;
    compliantPlants: number;
    nonCompliantPlants: number;
    unknownPlants: number;
    targetReportMonth?: string | null;
    notReportedTargetMonth?: string[];
    missingTargetMonthHours?: string[];
  };
  plantMetrics: PlantMetric[];
  monthlyTrend: MonthlyTrendPoint[];
  comparison: ComparisonData;
  alerts: AlertItem[];
  alertCounts: { critical: number; warning: number; info: number };
  contractorRisk?: ContractorRiskEntry[];
  weeklyCompliance?: WeeklyComplianceSummary | null;
  plantInsights?: PlantInsightsData;
}

/** 計算增減百分比；任一邊無資料時回傳 null */
function changePercent(curr: number | null, prev: number | null): number | null {
  if (curr === null || prev === null) return null;
  if (prev === 0) return curr === 0 ? 0 : null;
  return +(((curr - prev) / prev) * 100).toFixed(1);
}

/** 指標卡：資料不足時說明原因，而不是硬填 0 讓人誤以為表現良好 */
function MetricCard({
  title, badge, value, unit, formula, badgeTone, isAvailable, unavailableHint, isPartial, coverageNote,
}: {
  title: string;
  badge: string;
  value: number | null;
  unit: React.ReactNode;
  formula: React.ReactNode;
  badgeTone: "accent" | "neutral";
  isAvailable: boolean;
  unavailableHint: string;
  isPartial?: boolean;
  coverageNote?: React.ReactNode;
}) {
  const hasInjuryRate = isAvailable && value !== null && value > 0;
  const chipClass =
    badgeTone === "accent"
      ? "bg-accent-soft text-accent"
      : hasInjuryRate
        ? "bg-danger-soft text-danger"
        : "bg-surface-inset text-ink-muted";

  return (
    <div className="flex flex-col justify-between space-y-2 rounded-lg border border-line bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-ink-muted">{title}</span>
        <div className="flex items-center gap-1">
          {isPartial && (
            <span className="rounded border border-warn-line bg-warn-soft px-1.5 py-0.5 text-2xs font-bold text-warn">
              暫估
            </span>
          )}
          <span className={`rounded px-1.5 py-0.5 text-2xs font-bold ${chipClass}`}>{badge}</span>
        </div>
      </div>

      {isAvailable && value !== null ? (
        <>
          <div className="flex items-baseline gap-2">
            <span
              className={`font-numeric text-3xl font-bold tracking-tight ${
                hasInjuryRate ? "text-danger" : "text-ink"
              }`}
            >
              {value}
            </span>
            <span className="text-2xs leading-tight text-ink-faint">{unit}</span>
          </div>
          <div className="space-y-1">
            <p className="text-2xs text-ink-faint">{formula}</p>
            {coverageNote && (
              <p className={`text-2xs ${isPartial ? "font-semibold text-warn" : "text-ink-faint"}`}>
                {coverageNote}
              </p>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="flex items-baseline gap-2">
            <span className="font-numeric text-3xl font-bold tracking-tight text-ink-faint">—</span>
          </div>
          <div className="space-y-1">
            <p className="text-2xs leading-relaxed text-warn">{unavailableHint}</p>
            {coverageNote && (
              <p className="text-2xs text-ink-faint">{coverageNote}</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function DashboardContent() {
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const isHeadquarters = (session?.user?.role ?? null) === "總處管理員";

  const [summary, setSummary] = useState<DashboardSummaryData | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const plantParam = searchParams.get("plant") ?? "ALL";

  const [activeTab, setActiveTab] = useState<"overview" | "yoy" | "personnel">("overview");
  const [selectedRegion, setSelectedRegion] = useState<DashboardRegion>("ALL");
  const activeRegion: DashboardRegion = plantParam === "ALL" ? selectedRegion : "ALL";
  const isTaiwanSelected =
    selectedRegion === "TW" ||
    selectedRegion === "TW_CEMENT" ||
    selectedRegion === "TW_PREMIX";

  const YEAR_OPTIONS = useMemo(() => getPlatformYearOptions(), []);
  const [year, setYear] = useState<number>(() => YEAR_OPTIONS[0]);
  const [compareMonth, setCompareMonth] = useState<number | null>(null);
  // 大螢幕模式：隱藏導覽列，讓畫面滿版投影到會議室或辦公室電視
  const [bigScreen, setBigScreen] = useState(false);
  const [showFullAnalysis, setShowFullAnalysis] = useState(false);

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true);
    setLoadError("");
    try {
      const plantQuery = plantParam !== "ALL" ? `&plantId=${encodeURIComponent(plantParam)}` : "";
      const regionQuery = activeRegion !== "ALL" ? `&region=${activeRegion}` : "";
      const compareQuery = compareMonth !== null ? `&compareMonth=${compareMonth}` : "";
      const json = await fetchApi<{ success: boolean; data: DashboardSummaryData; error?: string }>(
        `/api/dashboard/summary?year=${year}${plantQuery}${regionQuery}${compareQuery}`
      );
      if (json.success) {
        setSummary(json.data);
      } else {
        setLoadError(json.error ?? "資料載入失敗");
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "無法連線至伺服器");
    } finally {
      setSummaryLoading(false);
    }
  }, [activeRegion, compareMonth, plantParam, year]);

  useEffect(() => { loadSummary(); }, [loadSummary]);

  // 後端先依權限與區域重算整份摘要；前端再保留一次區域／業別篩選作為顯示防線。
  const filteredPlants = useMemo(() => {
    const all = summary?.plantMetrics ?? [];
    if (plantParam !== "ALL") return all;
    if (selectedRegion === "TW") return all.filter((p) => p.region === "台灣水泥" || p.region === "台灣預拌");
    if (selectedRegion === "TW_CEMENT") return all.filter((p) => p.region === "台灣水泥");
    if (selectedRegion === "TW_PREMIX") return all.filter((p) => p.region === "台灣預拌");
    if (selectedRegion === "CN") return all.filter((p) => p.region === "大陸區");
    return all;
  }, [summary, plantParam, selectedRegion]);

  const comparison = summary?.comparison;
  const workHoursCoverage = summary?.incident.workHoursCoverage;
  const workHoursCoverageNote = workHoursCoverage
    ? `配對工時覆蓋 ${workHoursCoverage.reportedPlants}/${workHoursCoverage.scopedPlants} 廠（${workHoursCoverage.coveragePct}%）`
    : undefined;

  const matchedRateIncidents =
    summary?.incident.matchedRateIncidentCount ??
    ((summary?.incident.byLevel.disabling ?? 0) + (summary?.incident.byLevel.fatality ?? 0));
  const matchedFatalityCount = summary?.incident.matchedFatalityCount ?? 0;
  const matchedDisabledDays =
    summary?.incident.matchedDisabledDays ?? (summary?.incident.totalDisabledDays ?? 0);
  const matchedWorkManHours =
    summary?.incident.matchedWorkManHours ?? (summary?.incident.totalWorkManHours ?? 0);

  const rectMom = changePercent(comparison?.current.rectificationRate ?? null, comparison?.prevMonth.rectificationRate ?? null);
  const rectYoy = changePercent(comparison?.current.rectificationRate ?? null, comparison?.lastYear.rectificationRate ?? null);
  const incidentMom = changePercent(comparison?.current.incidentCount ?? null, comparison?.prevMonth.incidentCount ?? null);
  const incidentYoy = changePercent(comparison?.current.incidentCount ?? null, comparison?.lastYear.incidentCount ?? null);

  const TABS = [
    { key: "overview",  icon: "dashboard" as const, label: "概覽與趨勢" },
    { key: "yoy",       icon: "trend-up"  as const, label: "同期比較" },
    { key: "personnel", icon: "users"     as const, label: "人力合規" },
  ] as const;

  const targetReportMonth = summary?.hseCompliance.targetReportMonth ?? null;
  const notReportedTargetMonth = summary?.hseCompliance.notReportedTargetMonth ?? [];
  const missingTargetMonthHours = summary?.hseCompliance.missingTargetMonthHours ?? [];

  return (
    <AppShell activeTab="dashboard" texture chromeless={bigScreen}>
      <div className="min-h-screen px-4 py-6 sm:px-6 sm:py-8">
        <div className="mx-auto max-w-7xl space-y-6">

          <div className="flex flex-col gap-4 border-b border-line pb-5 md:flex-row md:items-start md:justify-between">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-ink">職安數據儀表板</h2>
              {summary && (
                <p className="mt-1 text-xs text-ink-faint">
                  統計範圍：
                  {plantParam !== "ALL"
                    ? plantParam
                    : activeRegion === "ALL"
                      ? `${summary.meta.scopedPlantCount} 個廠區`
                      : `${getDashboardRegionLabel(activeRegion)}（${summary.meta.scopedPlantCount} 個廠區）`}
                  {" · "}統計期間：{year}/01/01～{year}/12/31
                  {" · "}更新於 {new Date(summary.meta.queriedAt).toLocaleString("zh-TW")}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start">
              {/* 大螢幕模式 */}
              <button
                type="button"
                onClick={() => setBigScreen((v) => !v)}
                title={bigScreen ? "離開大螢幕模式" : "大螢幕模式：隱藏導覽列，適合會議投影"}
                className="flex min-h-11 items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted shadow-sm transition hover:border-line-strong hover:bg-surface-raised hover:text-ink sm:min-h-9"
              >
                <Icon name={bigScreen ? "shrink" : "expand"} size={15} />
                <span className="hidden sm:inline">{bigScreen ? "離開大螢幕" : "大螢幕模式"}</span>
              </button>

              {/* 年度切換 */}
              <div className="flex items-center gap-1.5 rounded-lg border border-line bg-surface p-1 shadow-sm">
                <label htmlFor="dashboard-year" className="px-2 text-xs font-semibold text-ink-faint">年度</label>
                <select
                  id="dashboard-year"
                  value={year}
                  onChange={(e) => {
                    setYear(Number(e.target.value));
                    setCompareMonth(null);
                  }}
                  className="min-h-11 rounded-md bg-surface-inset px-2.5 py-1 text-xs font-semibold text-ink focus:outline-none sm:min-h-8"
                >
                  {YEAR_OPTIONS.map((y) => (
                    <option key={y} value={y}>{y} 年</option>
                  ))}
                </select>
              </div>

              {plantParam === "ALL" && summary?.meta.canFilterRegion && (
                <>
                  <div className="flex items-center gap-1 rounded-lg border border-line bg-surface p-1 shadow-sm">
                    <span className="px-2 text-xs font-semibold text-ink-faint">區域</span>
                    {(
                      [
                        { key: "ALL", label: "所有廠區", active: selectedRegion === "ALL", onClick: () => setSelectedRegion("ALL") },
                        { key: "TW",  label: "台灣區",   active: isTaiwanSelected,         onClick: () => setSelectedRegion(isTaiwanSelected ? selectedRegion : "TW") },
                        { key: "CN",  label: "大陸區",   active: selectedRegion === "CN",  onClick: () => setSelectedRegion("CN") },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={item.onClick}
                        className={`min-h-11 rounded-md px-3 py-1 text-xs font-semibold transition sm:min-h-8 ${
                          item.active
                            ? "bg-accent text-accent-fg shadow-sm"
                            : "text-ink-muted hover:bg-surface-raised hover:text-ink"
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  {/* 選取台灣區時，緊鄰展開「水泥／預拌」事業別快速切換 */}
                  {isTaiwanSelected && (
                    <div
                      role="group"
                      aria-label="台灣業別篩選"
                      className="flex items-center gap-1 rounded-lg border border-accent-line bg-accent-soft p-1 shadow-sm animate-fadeIn"
                    >
                      <span className="px-2 text-xs font-semibold text-accent">台灣業別</span>
                      {(
                        [
                          {
                            key: "TW" as const,
                            label: "全部",
                            count: TAIWAN_PLANTS.length,
                            title: "台灣區全部 29 廠（水泥 + 預拌）",
                          },
                          {
                            key: "TW_CEMENT" as const,
                            label: "水泥",
                            count: TAIWAN_CEMENT_PLANTS.length,
                            title: TAIWAN_CEMENT_PLANTS.join("、"),
                          },
                          {
                            key: "TW_PREMIX" as const,
                            label: "預拌",
                            count: TAIWAN_PREMIX_PLANTS.length,
                            title: "台灣區其餘 26 座預拌廠與發貨站",
                          },
                        ] as const
                      ).map((sub) => (
                        <button
                          key={sub.key}
                          type="button"
                          title={sub.title}
                          onClick={() => setSelectedRegion(sub.key)}
                          className={`inline-flex min-h-11 items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition sm:min-h-8 ${
                            selectedRegion === sub.key
                              ? "bg-accent text-accent-fg shadow-sm"
                              : "text-accent hover:bg-surface"
                          }`}
                        >
                          {sub.label}
                          <span
                            className={`font-numeric text-2xs ${
                              selectedRegion === sub.key ? "opacity-90" : "opacity-75"
                            }`}
                          >
                            {sub.count}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {loadError && (
            <div className="flex items-center justify-between gap-4 rounded-lg border border-danger-line bg-danger-soft px-5 py-4">
              <div>
                <p className="text-sm font-bold text-danger">資料載入失敗</p>
                <p className="mt-0.5 text-xs text-danger">{loadError}</p>
              </div>
              <button
                type="button"
                onClick={loadSummary}
                className="min-h-11 shrink-0 rounded-md border border-danger-line bg-surface px-4 text-xs font-semibold text-danger transition hover:bg-danger-soft sm:min-h-9"
              >
                重新載入
              </button>
            </div>
          )}

          <div role="tablist" aria-label="儀表板分頁" className="flex items-center gap-1 overflow-x-auto border-b border-line">
            {TABS.map((t) => {
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(t.key)}
                  className={`-mb-px flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-4 text-xs font-semibold transition ${
                    active
                      ? "border-accent text-accent"
                      : "border-transparent text-ink-muted hover:border-line-strong hover:text-ink"
                  }`}
                >
                  <Icon name={t.icon} size={15} />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* ════════ 分頁 1：概覽與趨勢 ════════ */}
          {activeTab === "overview" && (
            <div className="animate-fadeIn space-y-6">
              {/* 逾期缺失（嚴格對齊選定年度 1/1～12/31） */}
              <OverdueBanner plantId={plantParam} region={activeRegion} year={year} />
              {/* 熱危害：今明兩日。切到大陸區、取不到資料時整塊不顯示 */}
              <HeatPanel region={activeRegion} plantId={plantParam} />

              <div>
                <SectionLabel hint="本年度累計">核心指標</SectionLabel>
                <KPIBanner
                  data={summary ? {
                    hazard: summary.hazard,
                    incident: {
                      byLevel: summary.incident.byLevel,
                      daysSinceLastDisabling: summary.incident.daysSinceLastDisabling,
                    },
                    training: summary.training,
                    monthlyTrend: summary.monthlyTrend,
                  } : null}
                  isLoading={summaryLoading}
                />
              </div>

              <div>
                <SectionLabel hint="依緊急與嚴重程度排序">目前最需要關注</SectionLabel>
                <div className="space-y-4">
                  <AlertPanel alerts={summary?.alerts} isLoading={summaryLoading} maxItems={5} />
                  <PlantStatusWall plants={filteredPlants} isLoading={summaryLoading} compact={bigScreen} maxItems={8} />
                </div>
              </div>

              {isHeadquarters && summary?.weeklyCompliance && (
                <div>
                  <SectionLabel>各廠週報申報齊全度</SectionLabel>
                  <WeeklyComplianceMatrix data={summary.weeklyCompliance} />
                </div>
              )}

              {(!isHeadquarters || plantParam !== "ALL") && summary?.plantInsights && (
                <div>
                  <SectionLabel hint="部門缺失分布與本廠改善品質">
                    {plantParam !== "ALL" ? `${plantParam} 管理洞察` : "本廠管理洞察"}
                  </SectionLabel>
                  <PlantInsightsPanel insights={summary.plantInsights} />
                </div>
              )}

              {summary && (
                <div>
                  <SectionLabel hint={isHeadquarters ? "跨廠承攬商歸戶統計" : "本廠承攬商違規彙整"}>
                    承攬商風險排行
                  </SectionLabel>
                  <ContractorRiskPanel
                    items={summary.contractorRisk}
                    isHeadquarters={isHeadquarters}
                  />
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowFullAnalysis((value) => !value)}
                aria-expanded={showFullAnalysis}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-line bg-surface px-5 text-sm font-semibold text-ink shadow-sm transition hover:border-accent-line hover:bg-surface-raised hover:text-accent"
              >
                <Icon
                  name="chevron-down"
                  size={15}
                  className={`transition-transform ${showFullAnalysis ? "rotate-180" : ""}`}
                />
                {showFullAnalysis ? "收起完整分析" : "展開趨勢圖表與各廠明細"}
              </button>

              {showFullAnalysis && (
                <>
                  <div>
                    <SectionLabel hint="法定統計指標與當月變化">FR / SR 與當月趨勢</SectionLabel>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <MetricCard
                        title="失能傷害頻率"
                        badge="FR"
                        badgeTone="accent"
                        value={summary?.incident.fr ?? null}
                        isAvailable={Boolean(summary?.incident.frDataAvailable)}
                        isPartial={Boolean(workHoursCoverage?.isPartial)}
                        coverageNote={workHoursCoverageNote}
                        unit={<>次/<br />百萬工時</>}
                        formula={
                          <>
                            {matchedFatalityCount > 0 ? "失能含死亡 " : "失能件數 "}
                            <strong className="font-numeric text-ink-muted">
                              {matchedRateIncidents.toLocaleString("zh-TW")}
                            </strong>{" "}
                            件
                            {" ÷ 配對工時 "}
                            <strong className="font-numeric text-ink-muted">
                              {(matchedWorkManHours / 1000).toFixed(0)}k
                            </strong>{" "}
                            h
                          </>
                        }
                        unavailableHint="尚無總工時資料。請各廠於「人力配置月報」填寫當月總工時後才能計算。"
                      />

                      <MetricCard
                        title="失能傷害嚴重率"
                        badge="SR"
                        badgeTone="neutral"
                        value={summary?.incident.sr ?? null}
                        isAvailable={Boolean(summary?.incident.srDataAvailable)}
                        isPartial={Boolean(workHoursCoverage?.isPartial)}
                        coverageNote={workHoursCoverageNote}
                        unit={<>天/<br />百萬工時</>}
                        formula={
                          <>
                            損失日數{" "}
                            <strong className="font-numeric text-ink-muted">
                              {matchedDisabledDays.toLocaleString("zh-TW")}
                            </strong>{" "}
                            天
                            {" ÷ 配對工時 "}
                            <strong className="font-numeric text-ink-muted">
                              {(matchedWorkManHours / 1000).toFixed(0)}k
                            </strong>{" "}
                            h
                          </>
                        }
                        unavailableHint="需要「總工時」與「失能損失日數」兩項資料才能計算。"
                      />

                      {comparison && comparison.current.rectificationRate !== null ? (
                        <TrendIndicator
                          label={`${comparison.current.month} 安衛缺失結案率`}
                          value={comparison.current.rectificationRate}
                          unit="%"
                          momChange={rectMom}
                          yoyChange={rectYoy}
                          isLowerBetter={false}
                        />
                      ) : (
                        <div className="flex flex-col justify-center gap-1 rounded-lg border border-line bg-surface p-5 shadow-sm">
                          <span className="text-xs font-semibold text-ink-muted">安衛缺失結案率</span>
                          <span className="font-numeric text-3xl font-bold text-ink-faint">—</span>
                          <span className="text-2xs text-ink-faint">本月尚無缺失紀錄</span>
                        </div>
                      )}

                      <TrendIndicator
                        label={`${comparison?.current.month ?? ""} 職災通報件數`.trim()}
                        value={comparison ? comparison.current.incidentCount : "—"}
                        unit={comparison ? "件" : ""}
                        momChange={incidentMom}
                        yoyChange={incidentYoy}
                        isLowerBetter={true}
                      />
                    </div>
                  </div>

                  <div>
                    <SectionLabel hint="點擊前往對應作業">各模組件數與快速入口</SectionLabel>
                    {summaryLoading ? (
                      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                        {[...Array(4)].map((_, i) => (
                          <div key={i} className="h-24 animate-pulse rounded-lg bg-surface-inset" />
                        ))}
                      </div>
                    ) : summary && (
                      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                        <Link
                          href={`/improvement-tracking?year=${year}${plantParam !== "ALL" ? `&plant=${encodeURIComponent(plantParam)}` : ""}`}
                          className="group block space-y-1.5 rounded-lg border border-line bg-surface px-4 py-3.5 shadow-sm transition hover:border-accent-line hover:bg-surface-raised"
                        >
                          <p className="text-xs font-semibold text-ink-muted group-hover:text-accent">
                            安衛檢查缺失（{year}）
                          </p>
                          <p className="font-numeric text-2xl font-bold text-ink sm:text-3xl">
                            {summary.hazard.total.toLocaleString("zh-TW")}
                          </p>
                          <p className="text-2xs text-ink-faint">
                            結案率{" "}
                            <span className="font-numeric font-semibold text-ink">
                              {summary.hazard.rectificationRate ?? "—"}
                              {summary.hazard.rectificationRate !== null ? "%" : ""}
                            </span>
                            {summary.hazard.overdue > 0 && (
                              <span className="font-numeric ml-1 font-semibold text-danger">
                                · 逾期 {summary.hazard.overdue.toLocaleString("zh-TW")}
                              </span>
                            )}
                            <span> → 前往追蹤</span>
                          </p>
                        </Link>

                        <Link
                          href="/forms?tab=incident"
                          className="group block space-y-1.5 rounded-lg border border-line bg-surface px-4 py-3.5 shadow-sm transition hover:border-accent-line hover:bg-surface-raised"
                        >
                          <p className="text-xs font-semibold text-ink-muted group-hover:text-accent">
                            職災與虛驚（{year}）
                          </p>
                          <p className="font-numeric text-2xl font-bold text-ink sm:text-3xl">
                            {summary.incident.total.toLocaleString("zh-TW")}
                          </p>
                          <p className="text-2xs text-ink-faint">
                            失能{" "}
                            <span
                              className={`font-numeric font-semibold ${
                                summary.incident.byLevel.disabling > 0 ? "text-danger" : "text-ink"
                              }`}
                            >
                              {summary.incident.byLevel.disabling}
                            </span>{" "}
                            件
                            {summary.incident.byLevel.fatality > 0 && (
                              <span className="font-numeric ml-1 font-semibold text-danger">
                                · 死亡 {summary.incident.byLevel.fatality}
                              </span>
                            )}
                            <span> → 前往新增</span>
                          </p>
                        </Link>

                        <Link
                          href="/forms?tab=contractor"
                          className="group block space-y-1.5 rounded-lg border border-line bg-surface px-4 py-3.5 shadow-sm transition hover:border-accent-line hover:bg-surface-raised"
                        >
                          <p className="text-xs font-semibold text-ink-muted group-hover:text-accent">
                            承攬商違規（{year}）
                          </p>
                          <p className="font-numeric text-2xl font-bold text-ink sm:text-3xl">
                            {summary.violation.total.toLocaleString("zh-TW")}
                          </p>
                          <p className="text-2xs text-ink-faint">累計件數 → 前往新增</p>
                        </Link>

                        <Link
                          href="/forms?tab=training"
                          className="group block space-y-1.5 rounded-lg border border-line bg-surface px-4 py-3.5 shadow-sm transition hover:border-accent-line hover:bg-surface-raised"
                        >
                          <p className="text-xs font-semibold text-ink-muted group-hover:text-accent">
                            教育訓練時數（{year}）
                          </p>
                          <p className="font-numeric text-2xl font-bold text-ink sm:text-3xl">
                            {Math.round(summary.training.totalManHours).toLocaleString("zh-TW")}
                          </p>
                          <p className="text-2xs text-ink-faint">
                            參與{" "}
                            <span className="font-numeric font-semibold text-ink">
                              {summary.training.totalAttendees.toLocaleString("zh-TW")}
                            </span>{" "}
                            人次 → 前往新增
                          </p>
                        </Link>
                      </div>
                    )}
                  </div>

                  <InteractiveCharts
                    monthlyTrend={summary?.monthlyTrend}
                    hazardByType={summary?.hazard.byType}
                    isLoading={summaryLoading}
                  />

                  {/* 整改含金量象限：總處帳號才會拿到資料，其餘角色元件自行不顯示 */}
                  <ImprovementQuadrant
                    data={summary?.improvementQuadrant}
                    isLoading={summaryLoading}
                  />

                  <div>
                    <div className="mb-3">
                      <p className="text-xs font-semibold text-ink-muted">
                        統計範圍：
                        <span className="ml-1 text-accent">
                          {plantParam !== "ALL"
                            ? plantParam
                            : `${getDashboardRegionLabel(selectedRegion)}（${filteredPlants.length} 個廠區）`}
                        </span>
                      </p>
                    </div>
                    <DataGrid data={filteredPlants} isLoading={summaryLoading} />
                  </div>
                </>
              )}
            </div>
          )}

          {/* ════════ 分頁 2：同期比較 ════════ */}
          {activeTab === "yoy" && (
            <div className="animate-fadeIn">
              <YoYComparison
                comparison={summary?.comparison}
                isLoading={summaryLoading}
                onSelectMonth={(mNo) => setCompareMonth(mNo)}
              />
            </div>
          )}

          {/* ════════ 分頁 3：人力合規 ════════ */}
          {activeTab === "personnel" && (
            <div className="animate-fadeIn space-y-5">
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                {[
                  {
                    label: "統計廠區數",
                    value: summaryLoading || !summary ? "—" : summary.hseCompliance.totalPlants,
                    color: summaryLoading || !summary ? "text-ink-faint" : "text-ink",
                  },
                  {
                    label: "人力達標",
                    value: summaryLoading || !summary ? "—" : summary.hseCompliance.compliantPlants,
                    color: summaryLoading || !summary ? "text-ink-faint" : "text-ink",
                  },
                  {
                    label: "人力未達標",
                    value: summaryLoading || !summary ? "—" : summary.hseCompliance.nonCompliantPlants,
                    color: summaryLoading || !summary
                      ? "text-ink-faint"
                      : summary.hseCompliance.nonCompliantPlants > 0 ? "text-danger" : "text-ink",
                  },
                  {
                    label: "尚未申報月報",
                    value: summaryLoading || !summary ? "—" : summary.hseCompliance.unknownPlants,
                    color: summaryLoading || !summary
                      ? "text-ink-faint"
                      : summary.hseCompliance.unknownPlants > 0 ? "text-warn" : "text-ink",
                    // 點擊直接跳到第一個尚未申報月報的廠區填報表單，
                    // 廠區帳號本來就只看得到自己那一廠，這裡永遠只會有一個結果
                    href: !summaryLoading && filteredPlants.find((p) => p.isCompliant === null)
                      ? `/forms?tab=personnel&plant=${encodeURIComponent(
                          filteredPlants.find((p) => p.isCompliant === null)!.plantId
                        )}${targetReportMonth ? `&month=${encodeURIComponent(targetReportMonth)}` : ""}`
                      : undefined,
                  },
                ].map((c) =>
                  c.href ? (
                    <Link
                      key={c.label}
                      href={c.href}
                      className="group rounded-lg border border-line bg-surface px-5 py-4 text-center shadow-sm transition hover:border-warn-line hover:bg-warn-soft"
                    >
                      <p className={`font-numeric text-3xl font-bold ${c.color}`}>{c.value}</p>
                      <p className="mt-1 text-2xs text-ink-faint group-hover:text-warn">{c.label} → 前往填報</p>
                    </Link>
                  ) : (
                    <div key={c.label} className="rounded-lg border border-line bg-surface px-5 py-4 text-center shadow-sm">
                      <p className={`font-numeric text-3xl font-bold ${c.color}`}>{c.value}</p>
                      <p className="mt-1 text-2xs text-ink-faint">{c.label}</p>
                    </div>
                  )
                )}
              </div>

              {/* 已結算月份（上月）工時留空待補登催報卡 */}
              {summary && targetReportMonth && missingTargetMonthHours.length > 0 && (
                <div className="space-y-3 rounded-lg border border-danger-line bg-danger-soft p-5 shadow-sm">
                  <div>
                    <h3 className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
                      <Icon name="alert-triangle" size={16} className="text-danger" />
                      {targetReportMonth} 工作總工時尚未補齊廠區
                      <span className="font-numeric rounded-full border border-danger-line bg-surface px-2 py-0.5 text-2xs font-bold text-danger">
                        {missingTargetMonthHours.length} 廠
                      </span>
                    </h3>
                    <p className="mt-1 text-xs text-ink-muted">
                      以下廠區已提交 {targetReportMonth} 月報但工作總工時留空，直接影響 FR／SR 覆蓋率。點擊廠區可直接前往補登工時。
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {missingTargetMonthHours.map((plantId) => (
                      <Link
                        key={plantId}
                        href={`/forms?tab=personnel&plant=${encodeURIComponent(plantId)}&month=${encodeURIComponent(targetReportMonth)}`}
                        className="inline-flex min-h-11 items-center rounded-md border border-danger-line bg-surface px-3 text-xs font-semibold text-danger transition hover:border-danger hover:bg-danger-soft"
                      >
                        {plantId}
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* 已結算月份（上月）尚未申報月報催報卡 */}
              {summary && targetReportMonth && notReportedTargetMonth.length > 0 && (
                <div className="space-y-3 rounded-lg border border-warn-line bg-warn-soft p-5 shadow-sm">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                      <Icon name="megaphone" size={16} className="text-warn" />
                      {targetReportMonth} 人力配置月報尚未申報
                      <span className="font-numeric rounded-full border border-warn-line bg-surface px-2 py-0.5 text-2xs font-bold text-warn">
                        {notReportedTargetMonth.length} 廠
                      </span>
                    </h3>
                    <p className="mt-1 text-xs text-ink-muted">
                      僅針對已結算月份催辦（當月月報於每月 25 日起開放填報）。未申報總工時的廠區不列入 FR／SR 計算。
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {notReportedTargetMonth.map((plantId) => (
                      <Link
                        key={plantId}
                        href={`/forms?tab=personnel&plant=${encodeURIComponent(plantId)}&month=${encodeURIComponent(targetReportMonth)}`}
                        className="rounded-md border border-warn-line bg-surface px-2.5 py-1 text-xs font-semibold text-warn transition hover:border-warn hover:bg-warn-soft"
                      >
                        {plantId}
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* 各廠人員配置狀態 */}
              <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
                <div className="border-b border-line bg-surface-inset px-5 py-4">
                  <h3 className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
                    <Icon name="users" size={16} className="text-accent" />
                    各廠區人員配置合規狀態
                    <ComplianceTooltip />
                  </h3>
                  <p className="mt-1 text-2xs text-ink-faint">
                    達成率 = 實際配置人數 ÷ 法規應配置人數（取各廠最新一期月報）
                  </p>
                </div>

                {summaryLoading ? (
                  <div className="divide-y divide-line">
                    {[...Array(5)].map((_, i) => <div key={i} className="h-14 animate-pulse bg-surface-inset" />)}
                  </div>
                ) : filteredPlants.filter((p) => p.requiredCount !== null).length === 0 ? (
                  <div className="space-y-2 px-6 py-14 text-center">
                    <Icon name="inbox" size={28} className="mx-auto text-ink-faint" />
                    <p className="text-sm font-semibold text-ink-muted">尚無任何廠區提交人力配置月報</p>
                    <Link href="/forms?tab=personnel" className="inline-block text-xs font-semibold text-accent underline hover:text-accent-hover">
                      前往填報 →
                    </Link>
                  </div>
                ) : (
                  <div className="divide-y divide-line">
                    {filteredPlants
                      .filter((p) => p.requiredCount !== null && p.actualCount !== null)
                      .sort((a, b) => Number(a.isCompliant) - Number(b.isCompliant))
                      .map((plant) => {
                        const required = plant.requiredCount ?? 0;
                        const actual   = plant.actualCount ?? 0;
                        const deficit  = !plant.isCompliant;
                        const pct      = required > 0 ? Math.min((actual / required) * 100, 100) : 100;
                        return (
                          <div key={plant.plantId} className="flex items-center gap-4 px-5 py-3.5 transition hover:bg-surface-raised">
                            <div className="w-44 shrink-0">
                              <p className="text-xs font-semibold leading-tight text-ink">{plant.plantId}</p>
                              <p className="text-2xs text-ink-faint">{plant.region} · {plant.latestReportMonth}</p>
                            </div>
                            <div className="flex-1">
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-inset">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${deficit ? "bg-danger" : "bg-ok"}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <p className="font-numeric text-xs font-semibold">
                                <span className={deficit ? "text-danger" : "text-ink"}>{actual}</span>
                                <span className="mx-1 text-ink-faint">/</span>
                                <span className="text-ink-muted">{required}</span>
                                <span className="ml-1 text-ink-faint">人</span>
                              </p>
                            </div>
                            <div className="shrink-0">
                              {deficit ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-danger-line bg-danger-soft px-2.5 py-0.5 text-2xs font-semibold text-danger">
                                  <span className="h-1.5 w-1.5 rounded-full bg-danger" aria-hidden="true" />
                                  不足
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-ok-line bg-ok-soft px-2.5 py-0.5 text-2xs font-semibold text-ok">
                                  <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden="true" />
                                  達標
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* FR / SR 公式說明 */}
              <div className="space-y-4 rounded-lg border border-line bg-surface px-5 py-5 shadow-sm">
                <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                  <Icon name="info" size={16} className="text-accent" />
                  FR / SR 計算公式說明
                </h3>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-2 rounded-lg border border-line bg-surface-inset p-4">
                    <p className="text-xs font-semibold text-accent">失能傷害頻率 (FR)</p>
                    <p className="font-numeric text-sm font-bold text-ink">FR = (D × 10⁶) ÷ H</p>
                    <div className="space-y-0.5 text-2xs text-ink-faint">
                      <p>
                        D = 失能含死亡件數（配對工時口徑）：
                        <span className="font-numeric font-semibold text-ink-muted">
                          {matchedRateIncidents.toLocaleString("zh-TW")} 件
                          {matchedFatalityCount > 0 ? `（含死亡 ${matchedFatalityCount} 件）` : ""}
                        </span>
                      </p>
                      <p>
                        H = 配對總經歷工時：
                        <span className="font-numeric font-semibold text-ink-muted">
                          {matchedWorkManHours.toLocaleString("zh-TW")} hr
                        </span>
                      </p>
                      <p className={`font-numeric pt-1 font-semibold ${(summary?.incident.fr ?? 0) > 0 ? "text-danger" : "text-ink"}`}>
                        = {summary?.incident.fr != null ? `${summary.incident.fr} 次/百萬工時` : "資料不足，無法計算"}
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2 rounded-lg border border-line bg-surface-inset p-4">
                    <p className="text-xs font-semibold text-ink">失能傷害嚴重率 (SR)</p>
                    <p className="font-numeric text-sm font-bold text-ink">SR = (L × 10⁶) ÷ H</p>
                    <div className="space-y-0.5 text-2xs text-ink-faint">
                      <p>
                        L = 失能損失日數（含死亡每件 6,000 日，配對工時口徑）：
                        <span className="font-numeric font-semibold text-ink-muted">
                          {matchedDisabledDays.toLocaleString("zh-TW")} 天
                        </span>
                      </p>
                      <p>
                        H = 配對總經歷工時：
                        <span className="font-numeric font-semibold text-ink-muted">
                          {matchedWorkManHours.toLocaleString("zh-TW")} hr
                        </span>
                      </p>
                      <p className={`font-numeric pt-1 font-semibold ${(summary?.incident.sr ?? 0) > 0 ? "text-danger" : "text-ink"}`}>
                        = {summary?.incident.sr != null ? `${summary.incident.sr} 天/百萬工時` : "資料不足，無法計算"}
                      </p>
                    </div>
                  </div>
                </div>
                <p className="border-t border-line pt-3 text-2xs leading-relaxed text-ink-faint">
                  總經歷工時取自各廠「人力配置月報」所填的當月總工時。
                  廠區未申報工時時，該廠不列入 FR / SR 計算，畫面顯示「—」而非 0，以免低估實際風險。
                </p>
              </div>
            </div>
          )}

        </div>
      </div>
    </AppShell>
  );
}

export default function EHSExecutiveDashboard() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-base">
        <div className="text-sm text-ink-muted">載入中…</div>
      </div>
    }>
      <DashboardContent />
    </Suspense>
  );
}
