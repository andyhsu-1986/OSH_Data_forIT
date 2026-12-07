"use client";

import React, { Suspense, useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { AppShell } from "@/components/layout/AppShell";
import { ExportModal } from "@/components/reports/ExportModal";
import {
  RecordDetailModal,
  type ReportRecordItem,
  type ReportRecordType,
} from "@/components/reports/RecordDetailModal";
import { PLANT_GROUPS } from "@/lib/plants";
import { fetchApi } from "@/lib/fetchApi";
import { HAZARD_LEVEL_OPTIONS } from "@/data/formOptions";
import { getPlatformYearOptions } from "@/lib/yearOptions";

// ─── 統一的提交紀錄型別 ─────────────────────────────────────
type RecordType = ReportRecordType;
type SubmittedRecord = ReportRecordItem;

const TYPE_META: Record<RecordType, { label: string; icon: IconName; badgeClass: string }> = {
  hazard:     { label: "安衛缺失",     icon: "clipboard",  badgeClass: "bg-ok-soft text-ok border-ok-line" },
  contractor: { label: "承攬違規",     icon: "hardhat",    badgeClass: "bg-warn-soft text-warn border-warn-line" },
  training:   { label: "教育訓練",     icon: "graduation", badgeClass: "bg-accent-soft text-accent border-accent-line" },
  incident:   { label: "職災通報",     icon: "siren",      badgeClass: "bg-danger-soft text-danger border-danger-line" },
  personnel:  { label: "人力配置月報", icon: "users",      badgeClass: "bg-surface-raised text-ink border-line-strong" },
};

function voidMeta(r: Record<string, unknown>) {
  return {
    voidedAt: (r.voidedAt as string | null | undefined) ?? null,
    voidedBy: (r.voidedBy as string | null | undefined) ?? null,
    voidReason: (r.voidReason as string | null | undefined) ?? null,
    raw: r,
  };
}

// ─── 從 API 回應轉換為統一格式 ───────────────────────────────
function mapHazard(r: Record<string, unknown>): SubmittedRecord {
  const desc = String(r.hazardDescription ?? "");
  return {
    id: r.id as string,
    type: "hazard",
    plantId: r.plantId as string,
    createdAt: r.createdAt as string,
    summary: `${r.hazardType as string} — ${desc.slice(0, 40)}${desc.length > 40 ? "…" : ""}`,
    detail: `等級：${r.hazardLevel as string}  狀態：${r.status as string}`,
    status: r.status as string,
    targetDate: r.targetCompletionDate as string | undefined,
    actualDate: r.actualCompletionDate as string | undefined,
    ...voidMeta(r),
  };
}

function mapContractor(r: Record<string, unknown>): SubmittedRecord {
  const detailText = String(r.violationDetail ?? "");
  return {
    id: r.id as string,
    type: "contractor",
    plantId: r.plantId as string,
    createdAt: r.createdAt as string,
    summary: `${r.contractorName as string} — ${detailText.slice(0, 40)}${detailText.length > 40 ? "…" : ""}`,
    detail: `處置：${r.actionTaken as string}`,
    ...voidMeta(r),
  };
}

function mapTraining(r: Record<string, unknown>): SubmittedRecord {
  return {
    id: r.id as string,
    type: "training",
    plantId: r.plantId as string,
    createdAt: r.createdAt as string,
    summary: `${r.trainingTopic as string}（${r.targetAudience as string}）`,
    detail: `參訓：${r.attendeeCount as number} 人  時數：${r.durationHours as number} hr`,
    ...voidMeta(r),
  };
}

function mapIncident(r: Record<string, unknown>): SubmittedRecord {
  const desc = String(r.description ?? "");
  return {
    id: r.id as string,
    type: "incident",
    plantId: r.plantId as string,
    createdAt: r.createdAt as string,
    summary: `${r.incidentLevel as string} — ${desc.slice(0, 40)}${desc.length > 40 ? "…" : ""}`,
    detail: `部門：${r.department as string}  危害：${r.hazardCategory as string}`,
    ...voidMeta(r),
  };
}

function mapPersonnel(r: Record<string, unknown>): SubmittedRecord {
  const required = Number(r.requiredCount ?? 0);
  const actual = Number(r.actualCount ?? 0);
  const hours =
    r.totalWorkManHours !== null && r.totalWorkManHours !== undefined
      ? `${Number(r.totalWorkManHours).toLocaleString("zh-TW")} hr`
      : "未填";
  const compliant = actual >= required ? "達標" : "不足";
  return {
    id: r.id as string,
    type: "personnel",
    plantId: r.plantId as string,
    createdAt: r.createdAt as string,
    summary: `${String(r.reportMonth ?? "")} 人力配置月報 — 實配 ${actual}／應配 ${required} 人（${compliant}）`,
    detail: `總工時：${hours}${r.businessCategory ? `  類別：${String(r.businessCategory)}` : ""}`,
    ...voidMeta(r),
  };
}

/** 每種類型每次載入的筆數。五種一起算，一次最多 250 筆 */
const PAGE_SIZE = 50;

type ApiList = {
  data?: Record<string, unknown>[];
  meta?: {
    total: number;
    hasMore: boolean;
    statusCounts?: { open: number; overdue: number; closed: number } | null;
  };
};

/** 五個資料來源共用同一套載入流程 */
const SOURCES: { type: RecordType; url: string; map: (r: Record<string, unknown>) => SubmittedRecord }[] = [
  { type: "hazard",     url: "/api/hazard-inspections",      map: mapHazard },
  { type: "contractor", url: "/api/contractor-violations",   map: mapContractor },
  { type: "training",   url: "/api/safety-training-records", map: mapTraining },
  { type: "incident",   url: "/api/occupational-incidents",  map: mapIncident },
  { type: "personnel",  url: "/api/monthly-hse-personnel",   map: mapPersonnel },
];

/** 提交時間拆成「日期」與「時分」兩段，表格與卡片都用得到 */
function fmtDateTime(iso: string) {
  const dt = new Date(iso);
  return {
    date: `${dt.getFullYear()}/${String(dt.getMonth() + 1).padStart(2, "0")}/${String(dt.getDate()).padStart(2, "0")}`,
    time: `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`,
  };
}

/** 表格版與卡片版共用的空狀態 */
function EmptyHint({ hasRecords }: { hasRecords: boolean }) {
  return (
    <>
      <Icon name="inbox" size={28} className="mx-auto mb-2 text-ink-faint" />
      <p className="font-semibold">{hasRecords ? "無符合篩選條件的紀錄" : "目前尚無任何提交紀錄"}</p>
      {!hasRecords && (
        <Link href="/forms" className="mt-3 inline-block text-accent underline">前往新增通報資料 →</Link>
      )}
    </>
  );
}

/** 紀錄狀態徽章：已作廢優先顯示，否則為已提交（送出即鎖定） */
function RecordStatusBadge({ voided }: { voided: boolean }) {
  if (voided) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-danger-line bg-danger-soft px-2.5 py-1 text-2xs font-semibold text-danger">
        <span className="h-1.5 w-1.5 rounded-full bg-danger" />已作廢
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-ok-line bg-ok-soft px-2.5 py-1 text-2xs font-semibold text-ok">
      <span className="h-1.5 w-1.5 rounded-full bg-ok" />已提交
    </span>
  );
}

function ReportsContent() {
  // ── 廠別：沿用頁首切換器的 ?plant= 網址參數 ──────────────────────
  const router       = useRouter();
  const pathname     = usePathname();
  const searchParams = useSearchParams();
  const { data: session } = useSession();

  const isHeadquarters = (session?.user?.role ?? null) === "總處管理員";
  const isSupervisor   = (session?.user?.role ?? null) === "廠區主管";
  const userPlantId    = session?.user?.plantId ?? null;
  const urlPlant       = searchParams.get("plant") ?? "ALL";

  const selectedPlant = isHeadquarters
    ? urlPlant
    : userPlantId && userPlantId !== "HQ" ? userPlantId : "ALL";

  const queryPlant = isHeadquarters && urlPlant !== "ALL" ? urlPlant : "";

  const pickPlant = (val: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (val === "ALL") params.delete("plant");
    else params.set("plant", val);
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  };

  const yearOptions = useMemo(() => getPlatformYearOptions(), []);
  const defaultYear = String(yearOptions[0]);

  const [records, setRecords]         = useState<SubmittedRecord[]>([]);
  const [isLoading, setIsLoading]     = useState(true);
  const [error, setError]             = useState<string | null>(null);
  const [filterType, setFilterType]   = useState<"全部" | RecordType>("全部");
  const [yearFilter, setYearFilter]   = useState<string>(defaultYear);
  const [searchText, setSearchText]   = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [startDate, setStartDate]     = useState("");
  const [endDate, setEndDate]         = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "closed">("all");
  const [riskFilter, setRiskFilter]   = useState("");
  const [personText, setPersonText]   = useState("");
  const [personQuery, setPersonQuery] = useState("");
  const [includeVoided, setIncludeVoided] = useState(false);
  const [showExport, setShowExport]   = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<SubmittedRecord | null>(null);
  const [voidNotice, setVoidNotice]   = useState("");
  const [page, setPage]               = useState(1);
  const [totals, setTotals]           = useState<Record<RecordType, number> | null>(null);
  const [hazardCounts, setHazardCounts] = useState<{ open: number; overdue: number; closed: number } | null>(null);
  const [hasMore, setHasMore]         = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchText.trim());
      setPersonQuery(personText.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchText, personText]);

  // ── 分頁載入 ──
  const loadPage = useCallback(async (pageToLoad: number, append: boolean) => {
    if (append) setLoadingMore(true); else setIsLoading(true);
    setError(null);
    try {
      const results = await Promise.all(
        SOURCES.map((s, i) => {
          // 改善狀態與缺失風險是安衛缺失專屬欄位；使用這兩個篩選時只查該模組。
          if (s.type !== "hazard" && (statusFilter !== "all" || riskFilter)) {
            return Promise.resolve({ data: [], meta: { total: 0, hasMore: false } } as ApiList);
          }
          const q = new URLSearchParams({ page: String(pageToLoad), limit: String(PAGE_SIZE) });
          if (queryPlant) q.set("plantId", queryPlant);
          if (searchQuery) {
            q.set("q", searchQuery);
          } else if (s.type === "personnel" && personQuery) {
            q.set("q", personQuery);
          }
          const effectiveStart = startDate || (yearFilter !== "ALL" ? `${yearFilter}-01-01` : "");
          const effectiveEnd = endDate || (yearFilter !== "ALL" ? `${yearFilter}-12-31` : "");
          if (effectiveStart) q.set("start", effectiveStart);
          if (effectiveEnd) q.set("end", effectiveEnd);
          if (s.type === "hazard" && yearFilter !== "ALL" && !startDate && !endDate) {
            q.set("year", yearFilter);
          }
          if (s.type !== "personnel" && personQuery) q.set("person", personQuery);
          if (s.type === "hazard" && statusFilter !== "all") q.set("status", statusFilter);
          if (s.type === "hazard" && riskFilter) q.set("risk", riskFilter);
          if (isHeadquarters && includeVoided) q.set("includeVoided", "1");
          // 只跟安衛缺失那支要改善進度統計，其餘四支不需要
          if (i === 0) q.set("withStatusCounts", "1");
          return fetchApi<ApiList>(`${s.url}?${q}`);
        })
      );

      const batch = results.flatMap((json, i) => (json.data ?? []).map(SOURCES[i].map));
      setRecords(prev =>
        (append ? [...prev, ...batch] : batch)
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      );

      setTotals(Object.fromEntries(
        SOURCES.map((s, i) => [s.type, results[i].meta?.total ?? 0])
      ) as Record<RecordType, number>);
      setHazardCounts(results[0].meta?.statusCounts ?? null);
      setHasMore(results.some(j => j.meta?.hasMore));
      setPage(pageToLoad);
    } catch (e) {
      setError(e instanceof Error ? e.message : "資料載入失敗，請重新整理頁面");
      console.error(e);
    } finally {
      if (append) setLoadingMore(false); else setIsLoading(false);
    }
  }, [queryPlant, searchQuery, yearFilter, startDate, endDate, personQuery, statusFilter, riskFilter, isHeadquarters, includeVoided]);

  useEffect(() => { loadPage(1, false); }, [loadPage]);

  // 廠別、關鍵字、日期與人員均由後端查詢整個資料庫；前端只切換資料類型頁籤。
  const filtered = useMemo(() => {
    return records.filter(r => {
      if (filterType !== "全部" && r.type !== filterType) return false;
      return true;
    });
  }, [records, filterType]);

  const hasAdvancedFilters = Boolean(
    searchQuery ||
      startDate ||
      endDate ||
      personQuery ||
      statusFilter !== "all" ||
      riskFilter ||
      yearFilter !== defaultYear
  );

  const clearFilters = () => {
    setYearFilter(defaultYear);
    setSearchText("");
    setSearchQuery("");
    setStartDate("");
    setEndDate("");
    setStatusFilter("all");
    setRiskFilter("");
    setPersonText("");
    setPersonQuery("");
    setFilterType("全部");
  };

  const handleRecordVoided = () => {
    setSelectedRecord(null);
    setVoidNotice("已將該筆紀錄標記作廢，統計與清單已同步更新。");
    void loadPage(1, false);
  };

  const typeCounts = useMemo(() => {
    const acc: Record<string, number> = {};
    let sum = 0;
    (Object.keys(TYPE_META) as RecordType[]).forEach(t => {
      const n = totals?.[t] ?? 0;
      acc[t] = n;
      sum += n;
    });
    acc["全部"] = sum;
    return acc;
  }, [totals]);

  return (
    <AppShell activeTab="reports">
      <div className="min-h-screen px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-6xl space-y-6">

          {/* 頁面標頭 */}
          <div className="flex flex-col gap-4 border-b border-line pb-5 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-ink">報表中心</h2>
              <p className="mt-1 text-xs text-ink-muted">查詢、檢視明細與匯出各廠已送出的職安紀錄（含人力配置月報）</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowExport(true)}
                className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border border-accent-line bg-accent-soft px-4 text-sm font-semibold text-accent transition hover:border-accent"
              >
                <Icon name="download" size={15} />匯出報表
              </button>
              {!isSupervisor && (
                <Link
                  href="/forms"
                  className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md bg-accent px-4 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover"
                >
                  <Icon name="plus" size={15} />新增通報資料
                </Link>
              )}
            </div>
          </div>

          {/* 作廢成功提示 */}
          {voidNotice && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-lg border border-ok-line bg-ok-soft px-4 py-3 text-xs font-semibold text-ok"
            >
              <span className="flex items-center gap-2">
                <Icon name="check-circle" size={15} />
                {voidNotice}
              </span>
              <button
                type="button"
                onClick={() => setVoidNotice("")}
                aria-label="關閉提示"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded text-ok hover:bg-surface"
              >
                <Icon name="close" size={14} />
              </button>
            </div>
          )}

          {/* 篩選列 */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["全部", "hazard", "contractor", "training", "incident", "personnel"] as const).map((t) => {
                const meta = t !== "全部" ? TYPE_META[t] : null;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setFilterType(t)}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-md px-3.5 text-xs font-semibold transition-colors ${
                      filterType === t
                        ? "bg-accent text-accent-fg shadow-sm"
                        : "border border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink"
                    }`}
                  >
                    {meta ? <><Icon name={meta.icon} size={13} />{meta.label}</> : "全部"}
                    {typeCounts[t] !== undefined && (
                      <span className={`rounded-full px-1.5 py-0.5 font-numeric text-2xs font-semibold ${filterType === t ? "bg-accent-hover" : "bg-surface-inset"}`}>
                        {typeCounts[t].toLocaleString("zh-TW")}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* 廠別與關鍵字 */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              {isHeadquarters ? (
                <select
                  value={selectedPlant}
                  onChange={(e) => pickPlant(e.target.value)}
                  aria-label="選擇廠區"
                  className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 text-xs font-semibold text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent sm:w-56"
                >
                  <option value="ALL">全部廠區</option>
                  {PLANT_GROUPS.map((g) => (
                    <optgroup key={g.label} label={g.label}>
                      {g.plants.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              ) : selectedPlant !== "ALL" ? (
                <div
                  title="您的帳號僅能檢視所屬廠區的資料"
                  className="flex min-h-11 w-full cursor-not-allowed items-center gap-2 rounded-md border border-line bg-surface-inset px-3 text-xs opacity-90 sm:w-56"
                >
                  <Icon name="factory" size={14} className="text-ink-faint" />
                  <span className="truncate font-semibold text-ink">{selectedPlant}</span>
                  <Icon name="lock" size={13} className="ml-auto shrink-0 text-ink-faint" />
                </div>
              ) : null}

              <select
                value={yearFilter}
                onChange={(e) => {
                  setYearFilter(e.target.value);
                  setStartDate("");
                  setEndDate("");
                }}
                aria-label="選擇統計年度"
                className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 text-xs font-semibold text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent sm:w-32"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={String(y)}>{y} 年</option>
                ))}
                <option value="ALL">全部年度</option>
              </select>

              <div className="flex min-h-11 flex-1 items-center gap-2 rounded-md border border-line-strong bg-surface-inset px-3 focus-within:border-accent focus-within:ring-1 focus-within:ring-accent">
                <Icon name="search" size={14} className="shrink-0 text-ink-faint" />
                <input
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  aria-label="搜尋全部歷史紀錄"
                  placeholder="搜尋全部資料：描述、類別、部門、承攬商、月份…"
                  className="w-full bg-transparent text-xs text-ink placeholder:text-ink-faint focus:outline-none"
                />
                {searchText && (
                  <button
                    type="button"
                    onClick={() => setSearchText("")}
                    aria-label="清除關鍵字"
                    className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center text-ink-faint transition hover:text-ink"
                  >
                    <Icon name="close" size={14} />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label htmlFor="reports-start" className="mb-1 block text-xs font-semibold text-ink-muted">起始日期</label>
                <input id="reports-start" type="date" value={startDate} max={endDate || undefined} onChange={(e) => setStartDate(e.target.value)} className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent" />
              </div>
              <div>
                <label htmlFor="reports-end" className="mb-1 block text-xs font-semibold text-ink-muted">結束日期</label>
                <input id="reports-end" type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent" />
              </div>
              <div>
                <label htmlFor="reports-status" className="mb-1 block text-xs font-semibold text-ink-muted">改善狀態</label>
                <select id="reports-status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value as typeof statusFilter); if (e.target.value !== "all") setFilterType("hazard"); }} className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent">
                  <option value="all">全部狀態</option>
                  <option value="pending">未結案</option>
                  <option value="closed">已結案</option>
                </select>
              </div>
              <div>
                <label htmlFor="reports-risk" className="mb-1 block text-xs font-semibold text-ink-muted">缺失風險等級</label>
                <select id="reports-risk" value={riskFilter} onChange={(e) => { setRiskFilter(e.target.value); if (e.target.value) setFilterType("hazard"); }} className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent">
                  <option value="">全部等級</option>
                  {HAZARD_LEVEL_OPTIONS.map((level) => <option key={level} value={level}>{level}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="reports-person" className="mb-1 block text-xs font-semibold text-ink-muted">人員／部門／承攬商</label>
                <input id="reports-person" value={personText} onChange={(e) => setPersonText(e.target.value)} placeholder="輸入名稱" className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-faint" aria-live="polite">
              <p>
                搜尋範圍：
                <strong className="text-ink-muted">
                  {startDate || endDate
                    ? "自訂日期區間"
                    : yearFilter === "ALL"
                      ? "全部歷史年度"
                      : `${yearFilter} 年度（1/1～12/31）`}
                </strong>
                ，目前符合{" "}
                <span className="font-numeric font-semibold text-ink-muted">
                  {typeCounts["全部"]?.toLocaleString("zh-TW") ?? "—"}
                </span>{" "}
                筆（點擊任一列可檢視完整明細）。
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {isHeadquarters && (
                  <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-line bg-surface px-3 text-xs font-semibold text-ink-muted transition hover:border-line-strong hover:text-ink">
                    <input
                      type="checkbox"
                      checked={includeVoided}
                      onChange={(e) => setIncludeVoided(e.target.checked)}
                      className="h-4 w-4 rounded accent-accent"
                    />
                    顯示已作廢紀錄
                  </label>
                )}
                {hasAdvancedFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="min-h-11 rounded-md px-3 font-semibold text-accent transition hover:bg-accent-soft"
                  >
                    清除全部篩選
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 改善追蹤摘要 */}
          <div className="flex flex-col gap-4 rounded-lg border border-warn-line bg-warn-soft px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-ink">缺失改善進度</span>
              </div>
              {[
                { label: "逾期未改善", value: hazardCounts?.overdue, colour: (hazardCounts?.overdue ?? 0) > 0 ? "text-danger" : "text-ink" },
                { label: "改善中", value: hazardCounts && hazardCounts.open - hazardCounts.overdue, colour: "text-ink" },
                { label: "已結案", value: hazardCounts?.closed, colour: "text-ink" },
              ].map((s) => (
                <div key={s.label} className="text-center">
                  <p className={`font-numeric text-xl font-bold ${s.colour}`}>
                    {s.value == null ? "—" : s.value.toLocaleString("zh-TW")}
                  </p>
                  <p className="text-2xs text-ink-faint">{s.label}</p>
                </div>
              ))}
            </div>
            <Link
              href={`/improvement-tracking?year=${yearFilter}${queryPlant ? `&plant=${encodeURIComponent(queryPlant)}` : ""}`}
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-warn-line bg-surface px-4 text-xs font-semibold text-warn transition hover:bg-warn-soft"
            >{isSupervisor ? "查看改善狀態 →" : "前往更新改善狀態 →"}</Link>
          </div>

          {/* 載入中 / 錯誤 / 清單 */}
          <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
            {isLoading ? (
              <div className="flex flex-col gap-3 p-8">
                {[...Array(4)].map((_, i) => (
                  <div key={i} className="h-12 animate-pulse rounded-md bg-surface-raised" />
                ))}
              </div>
            ) : error ? (
              <div className="px-6 py-12 text-center text-danger">
                <Icon name="alert-triangle" size={28} className="mx-auto mb-2" />
                <p className="font-semibold">{error}</p>
              </div>
            ) : (
              <>
                {/* 桌機：表格 */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs text-ink-muted">
                    <thead className="border-b border-line bg-surface-inset text-xs text-ink-faint">
                      <tr>
                        <th className="px-5 py-3.5 font-semibold">類型</th>
                        <th className="px-5 py-3.5 font-semibold">廠區</th>
                        <th className="px-5 py-3.5 font-semibold">摘要</th>
                        <th className="px-5 py-3.5 font-semibold">次要資訊</th>
                        <th className="px-5 py-3.5 font-semibold">提交時間</th>
                        <th className="px-5 py-3.5 text-center font-semibold">狀態</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {filtered.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-6 py-12 text-center text-ink-faint">
                            <EmptyHint hasRecords={records.length > 0} />
                          </td>
                        </tr>
                      ) : (
                        filtered.map((r) => {
                          const meta = TYPE_META[r.type];
                          const { date, time } = fmtDateTime(r.createdAt);
                          const isVoided = Boolean(r.voidedAt);
                          return (
                            <tr
                              key={`${r.type}-${r.id}`}
                              tabIndex={0}
                              role="button"
                              onClick={() => setSelectedRecord(r)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setSelectedRecord(r);
                                }
                              }}
                              className={`cursor-pointer transition duration-100 hover:bg-surface-raised ${
                                isVoided ? "bg-surface-inset" : ""
                              }`}
                            >
                              {/* 類型 */}
                              <td className="px-5 py-4">
                                <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-2xs font-semibold ${meta.badgeClass}`}>
                                  <Icon name={meta.icon} size={12} />{meta.label}
                                </span>
                              </td>
                              {/* 廠區 */}
                              <td className="px-5 py-4 font-medium text-ink">{r.plantId}</td>
                              {/* 摘要 */}
                              <td className="max-w-xs px-5 py-4">
                                <p className={`truncate ${isVoided ? "text-ink-faint line-through" : "text-ink-muted"}`}>
                                  {r.summary}
                                </p>
                                {isVoided && (
                                  <p className="mt-1 truncate text-2xs text-danger">
                                    作廢：{r.voidedBy ?? "總處"}{r.voidReason ? ` — ${r.voidReason}` : ""}
                                  </p>
                                )}
                              </td>
                              {/* 次要資訊 */}
                              <td className="px-5 py-4 text-2xs text-ink-faint">{r.detail}</td>
                              {/* 提交時間 */}
                              <td className="px-5 py-4 font-numeric text-ink-muted">
                                <p className="text-ink-muted">{date}</p>
                                <p className="text-2xs text-ink-faint">{time}</p>
                              </td>
                              {/* 狀態 */}
                              <td className="px-5 py-4 text-center">
                                <RecordStatusBadge voided={isVoided} />
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* 手機：卡片 */}
                <ul className="divide-y divide-line md:hidden">
                  {filtered.length === 0 ? (
                    <li className="px-5 py-12 text-center text-ink-faint">
                      <EmptyHint hasRecords={records.length > 0} />
                    </li>
                  ) : (
                    filtered.map((r) => {
                      const meta = TYPE_META[r.type];
                      const { date, time } = fmtDateTime(r.createdAt);
                      const isVoided = Boolean(r.voidedAt);
                      return (
                        <li key={`${r.type}-${r.id}`} className={isVoided ? "bg-surface-inset" : ""}>
                          <button
                            type="button"
                            onClick={() => setSelectedRecord(r)}
                            className="block w-full space-y-2 px-4 py-4 text-left transition hover:bg-surface-raised"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-2xs font-semibold ${meta.badgeClass}`}>
                                <Icon name={meta.icon} size={12} />{meta.label}
                              </span>
                              <span className="font-numeric text-2xs text-ink-faint">{date} {time}</span>
                            </div>
                            <p className={`text-sm font-semibold leading-snug ${isVoided ? "text-ink-faint line-through" : "text-ink"}`}>
                              {r.summary}
                            </p>
                            <p className="text-xs text-ink-muted">{r.detail}</p>
                            {isVoided && (
                              <p className="text-2xs text-danger">
                                作廢：{r.voidedBy ?? "總處"}{r.voidReason ? ` — ${r.voidReason}` : ""}
                              </p>
                            )}
                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <span className="text-xs font-semibold text-ink">{r.plantId}</span>
                              <RecordStatusBadge voided={isVoided} />
                            </div>
                          </button>
                        </li>
                      );
                    })
                  )}
                </ul>
              </>
            )}
          </div>

          {/* 分頁 */}
          {!isLoading && !error && hasMore && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => loadPage(page + 1, true)}
                disabled={loadingMore}
                className="inline-flex min-h-11 items-center gap-2 rounded-md border border-line-strong bg-surface px-6 text-xs font-semibold text-ink-muted transition hover:border-accent hover:text-accent disabled:opacity-50"
              >
                {loadingMore
                  ? <><Icon name="refresh" size={14} className="animate-spin" />載入中…</>
                  : <><Icon name="chevron-down" size={14} />載入更多（已顯示 {records.length.toLocaleString("zh-TW")} / {typeCounts["全部"].toLocaleString("zh-TW")} 筆）</>}
              </button>
            </div>
          )}

          {/* 摘要統計 */}
          {!isLoading && !error && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {(Object.entries(TYPE_META) as [RecordType, typeof TYPE_META[RecordType]][]).map(([key, meta]) => {
                const count = typeCounts[key] ?? 0;
                return (
                  <div key={key} className="rounded-lg border border-line bg-surface px-4 py-3.5 text-center shadow-sm">
                    <p className={`font-numeric text-2xl font-bold ${key === "incident" && count > 0 ? "text-danger" : "text-ink"}`}>
                      {count.toLocaleString("zh-TW")}
                    </p>
                    <p className="mt-1 flex items-center justify-center gap-1 text-2xs text-ink-faint">
                      <Icon name={meta.icon} size={11} />{meta.label}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

        </div>
      </div>

      {showExport && <ExportModal onClose={() => setShowExport(false)} plantId={selectedPlant} />}
      {selectedRecord && (
        <RecordDetailModal
          record={selectedRecord}
          isHeadquarters={isHeadquarters}
          onClose={() => setSelectedRecord(null)}
          onVoided={handleRecordVoided}
        />
      )}
    </AppShell>
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-base">
        <div className="animate-pulse text-sm text-ink-muted">載入紀錄清單中…</div>
      </div>
    }>
      <ReportsContent />
    </Suspense>
  );
}
