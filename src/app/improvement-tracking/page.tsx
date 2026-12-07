"use client";

import { Icon } from "@/components/ui/Icon";
import React, { Suspense, useState, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { AppShell } from "@/components/layout/AppShell";
import { ApiError, fetchApi, type ApiResponse } from "@/lib/fetchApi";
import { MAX_KEYWORD_LENGTH, parseDatePrefix } from "@/lib/search";
import { HAZARD_LEVEL_OPTIONS } from "@/data/formOptions";
import { evaluateClosureQuality } from "@/lib/hazardStatusPolicy";
import { taipeiTodayYmd } from "@/lib/taipeiTime";
import { getPlatformYearOptions } from "@/lib/yearOptions";

interface HazardRecord {
  id: string;
  plantId: string;
  inspectionDate: string;
  inspectingAgency: string | null;
  inspectorName: string;
  hazardDescription: string;
  hazardType: string;
  hazardLevel: string;
  rootCause: string | null;
  correctiveAction: string | null;
  preventiveAction: string | null;
  responsibleDept: string;
  responsiblePerson: string | null;
  targetCompletionDate: string | null;
  actualCompletionDate: string | null;
  status: string;
  submittedBy: string | null;
}

type StatusFilter = "pending" | "overdue" | "dueSoon" | "closed" | "all";
type SortMode = "urgency" | "date";

function getStatusColor(status: string) {
  switch (status) {
    case "待改善": return { bg: "bg-warn-soft border-warn-line", text: "text-warn", dot: "bg-warn" };
    case "改善中": return { bg: "bg-accent-soft border-accent-line", text: "text-accent", dot: "bg-accent" };
    case "已結案": return { bg: "bg-ok-soft border-ok-line", text: "text-ok", dot: "bg-ok" };
    default:      return { bg: "bg-surface-inset border-line-strong", text: "text-ink-muted", dot: "bg-ink-faint" };
  }
}

function getLevelColor(level: string) {
  const l = (level ?? "").trim();
  if (l.startsWith("高")) return "text-danger bg-danger-soft border-danger-line";
  if (l.startsWith("中")) return "text-warn bg-warn-soft border-warn-line";
  if (l.startsWith("低")) return "text-ok bg-ok-soft border-ok-line";
  return "text-ink-muted bg-surface-inset border-line-strong";
}

function shortLevel(level: string) {
  const l = (level ?? "").trim();
  return /^[高中低]/.test(l) ? l[0] : l || "—";
}

function esc(v: unknown): string {
  if (v == null) return "—";
  return String(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function fmtDate(d: string | null | undefined) {
  if (!d) return "—";
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? d : `${dt.getFullYear()}/${String(dt.getMonth() + 1).padStart(2, "0")}/${String(dt.getDate()).padStart(2, "0")}`;
}

function daysUntilDue(targetDate: string | null, status: string): number | null {
  if (!targetDate || status === "已結案") return null;
  const todayStr = taipeiTodayYmd();
  const today = new Date(`${todayStr}T00:00:00+08:00`);
  const target = new Date(targetDate);
  if (isNaN(target.getTime())) return null;
  return Math.floor((target.getTime() - today.getTime()) / 86_400_000);
}

const PAGE_SIZE = 50;

interface StatusCounts {
  total: number;
  open: number;
  closed: number;
  overdue: number;
  dueSoon?: number;
  closedRate: number | null;
}

interface ListResponse {
  success: boolean;
  data: HazardRecord[];
  meta: { total: number; hasMore: boolean; statusCounts: StatusCounts | null };
}

interface EditEntry {
  status: "改善中" | "已結案";
  actualDate: string;
  correctiveAction: string;
  ackLowQuality: boolean;
  saving: boolean;
  error: string | null;
}

interface ReopenEntry {
  reason: string;
  saving: boolean;
  error: string | null;
}

function ImprovementTrackingContent() {
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const userRole = session?.user?.role ?? null;
  const canEdit = userRole !== "廠區主管";
  const canReopen = userRole === "總處管理員" || userRole === "廠區主管";

  const [records, setRecords] = useState<HazardRecord[]>([]);
  const [counts, setCounts] = useState<StatusCounts | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [totalMatching, setTotalMatching] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("pending");
  const [riskFilter, setRiskFilter] = useState("");
  const [deptInput, setDeptInput] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("urgency");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [keywordInput, setKeywordInput] = useState("");
  const [keyword, setKeyword] = useState("");

  const [editState, setEditState] = useState<Record<string, EditEntry>>({});
  const [reopenState, setReopenState] = useState<Record<string, ReopenEntry>>({});

  const plantParam = searchParams.get("plant") ?? "";
  const yearOptions = React.useMemo(() => getPlatformYearOptions(), []);
  const urlYearParam = searchParams.get("year")?.trim() ?? "";
  const [yearFilter, setYearFilter] = useState<string>(() => {
    if (urlYearParam === "ALL") return "ALL";
    if (/^\d{4}$/.test(urlYearParam) && yearOptions.includes(Number(urlYearParam))) {
      return urlYearParam;
    }
    return String(yearOptions[0]);
  });

  useEffect(() => {
    const timer = setTimeout(() => setKeyword(keywordInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [keywordInput]);

  useEffect(() => {
    const timer = setTimeout(() => setDeptFilter(deptInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [deptInput]);

  const buildQuery = useCallback((pageToLoad: number | null) => {
    const params = new URLSearchParams();
    if (plantParam && plantParam !== "ALL") params.set("plantId", plantParam);
    if (yearFilter && yearFilter !== "ALL") params.set("year", yearFilter);
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (riskFilter) params.set("risk", riskFilter);
    if (deptFilter) params.set("department", deptFilter);
    if (keyword) params.set("q", keyword);
    params.set("sort", sortMode);
    if (pageToLoad !== null) {
      params.set("page", String(pageToLoad));
      params.set("limit", String(PAGE_SIZE));
      params.set("withStatusCounts", "1");
    }
    return params;
  }, [plantParam, yearFilter, statusFilter, riskFilter, deptFilter, keyword, sortMode]);

  const fetchPage = useCallback(async (pageToLoad: number, append: boolean) => {
    if (append) setLoadingMore(true); else setLoading(true);
    setLoadError("");
    try {
      const json = await fetchApi<ListResponse>(`/api/hazard-inspections?${buildQuery(pageToLoad)}`);
      if (json.success) {
        setRecords(prev => (append ? [...prev, ...json.data] : json.data));
        setHasMore(json.meta.hasMore);
        setTotalMatching(json.meta.total);
        if (json.meta.statusCounts) setCounts(json.meta.statusCounts);
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "清單載入失敗，請重新整理頁面");
    } finally {
      if (append) setLoadingMore(false); else setLoading(false);
    }
  }, [buildQuery]);

  useEffect(() => { fetchPage(1, false); }, [fetchPage]);

  const loadedPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));

  function initEdit(record: HazardRecord) {
    setEditState(prev => ({
      ...prev,
      [record.id]: {
        status: record.status === "已結案" ? "已結案" : "改善中",
        actualDate: record.actualCompletionDate ? record.actualCompletionDate.slice(0, 10) : taipeiTodayYmd(),
        correctiveAction: record.correctiveAction ?? "",
        ackLowQuality: false,
        saving: false,
        error: null,
      },
    }));
  }

  function initReopen(recordId: string) {
    setReopenState(prev => ({
      ...prev,
      [recordId]: prev[recordId] ?? { reason: "", saving: false, error: null },
    }));
  }

  async function handleSave(record: HazardRecord) {
    const id = record.id;
    const state = editState[id];
    if (!state) return;
    if (!state.correctiveAction.trim()) {
      setEditState(prev => ({ ...prev, [id]: { ...prev[id], error: "請先填寫改善方式" } }));
      return;
    }
    if (state.status === "已結案" && !state.actualDate) {
      setEditState(prev => ({ ...prev, [id]: { ...prev[id], error: "結案時必須填寫實際完成日期" } }));
      return;
    }
    const quality = state.status === "已結案"
      ? evaluateClosureQuality(record.hazardLevel, state.correctiveAction, record.preventiveAction)
      : null;
    if (quality?.isLowQualityHighRisk && !state.ackLowQuality) {
      setEditState(prev => ({
        ...prev,
        [id]: { ...prev[id], error: "請先補充具體改善作為，或勾選下方確認項目後再結案" },
      }));
      return;
    }

    setEditState(prev => ({ ...prev, [id]: { ...prev[id], saving: true, error: null } }));
    try {
      const json = await fetchApi<ApiResponse>(`/api/hazard-inspections/${id}/status`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          status: state.status,
          actualCompletionDate: state.status === "已結案" ? state.actualDate : null,
          correctiveAction: state.correctiveAction.trim(),
        }),
      });
      if (json.success) {
        setExpandedId(null);
        await fetchPage(1, false);
      } else {
        setEditState(prev => ({ ...prev, [id]: { ...prev[id], saving: false, error: json.error ?? "更新失敗" } }));
      }
    } catch (err) {
      setEditState(prev => ({
        ...prev,
        [id]: { ...prev[id], saving: false, error: err instanceof ApiError ? err.message : "網路錯誤，請稍後再試" },
      }));
    }
  }

  async function handleReopen(id: string) {
    const rs = reopenState[id];
    if (!rs || rs.reason.trim().length < 5) {
      setReopenState(prev => ({
        ...prev,
        [id]: { ...(prev[id] ?? { reason: "", saving: false }), error: "請填寫退回理由（至少 5 個字元）" },
      }));
      return;
    }
    setReopenState(prev => ({ ...prev, [id]: { ...prev[id], saving: true, error: null } }));
    try {
      const json = await fetchApi<ApiResponse>(`/api/hazard-inspections/${id}/status`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reopen", reopenReason: rs.reason.trim() }),
      });
      if (json.success) {
        setReopenState(prev => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        setExpandedId(null);
        await fetchPage(1, false);
      } else {
        setReopenState(prev => ({ ...prev, [id]: { ...prev[id], saving: false, error: json.error ?? "退回失敗" } }));
      }
    } catch (err) {
      setReopenState(prev => ({
        ...prev,
        [id]: { ...prev[id], saving: false, error: err instanceof ApiError ? err.message : "網路錯誤，請稍後再試" },
      }));
    }
  }

  function handleDownloadExcel() {
    const params = buildQuery(null);
    params.set("format", "xlsx");
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `/api/hazard-inspections?${params.toString()}`;
  }

  async function handlePrint() {
    let all: HazardRecord[] = records;
    try {
      const json = await fetchApi<ListResponse>(`/api/hazard-inspections?${buildQuery(null)}`);
      if (json.success) all = json.data;
    } catch {
      setLoadError("列印用的完整資料載入失敗，請稍後再試");
      return;
    }

    const rows = all.map(r => {
      const diff = daysUntilDue(r.targetCompletionDate, r.status);
      const overdue = diff !== null && diff < 0;
      return `<tr>
        <td>${esc(r.plantId)}</td>
        <td>${esc(fmtDate(r.inspectionDate))}</td>
        <td>${esc(r.hazardType)}</td>
        <td>${esc(r.hazardDescription)}</td>
        <td>${esc(r.hazardLevel)}</td>
        <td>${esc(r.responsibleDept)} / ${esc(r.responsiblePerson)}</td>
        <td>${esc(fmtDate(r.targetCompletionDate))}${overdue ? "（逾期）" : ""}</td>
        <td>${esc(r.status)}</td>
        <td>${esc(fmtDate(r.actualCompletionDate))}</td>
        <td>${esc(r.correctiveAction)}</td>
      </tr>`;
    }).join("");

    const filterLabelMap: Record<StatusFilter, string> = {
      pending: "未結案項目",
      overdue: "已逾期項目",
      dueSoon: "7 日內到期項目",
      closed: "已結案項目",
      all: "全部項目",
    };
    const filterLabel = filterLabelMap[statusFilter];
    const yearLabel = yearFilter === "ALL" ? "全部年度" : `${yearFilter} 年（1/1～12/31）`;
    const keywordLabel = keyword !== "" ? ` ／ 關鍵字：${esc(keyword)}` : "";
    const html = `<!DOCTYPE html><html lang="zh-TW"><head>
      <meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';">
      <title>缺失改善追蹤清單</title>
      <style>
        body { font-family: "Microsoft JhengHei", "Microsoft YaHei", "PingFang TC", "PingFang SC", "Noto Sans TC", "Noto Sans SC", sans-serif; font-size: 11px; color: #111; }
        h2 { font-size: 15px; margin-bottom: 4px; }
        p.sub { font-size: 10px; color: #666; margin: 0 0 12px; }
        table { width: 100%; border-collapse: collapse; }
        th { background: #1e293b; color: #fff; padding: 6px 8px; text-align: left; font-size: 10px; }
        td { padding: 5px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
        tr:nth-child(even) td { background: #f8fafc; }
      </style>
    </head><body>
      <h2>缺失改善追蹤清單 — ${esc(filterLabel)}</h2>
      <p class="sub">統計年度：${esc(yearLabel)} ／ 列印時間：${esc(new Date().toLocaleString("zh-TW"))} ／ 共 ${esc(all.length)} 筆${keywordLabel}</p>
      <table>
        <thead><tr>
          <th>廠區</th><th>檢查日期</th><th>危害類型</th><th>缺失描述</th>
          <th>危害等級</th><th>責任部門／人</th><th>目標完成日</th><th>狀態</th><th>實際完成日</th><th>改善方式</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </body></html>`;

    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, "_blank");
    if (win) {
      win.opener = null;
      setTimeout(() => { win.focus(); win.print(); }, 800);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } else {
      URL.revokeObjectURL(url);
    }
  }

  return (
    <AppShell activeTab="tracking">
      <div className="min-h-screen px-6 py-8">
        <div className="mx-auto max-w-6xl space-y-6">

          {/* 頁面標頭 */}
          <div className="flex flex-col gap-4 border-b border-line pb-5 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-ink">缺失改善追蹤</h2>
              <p className="mt-1 text-xs text-ink-muted">追蹤安衛檢查缺失改善進度、即將到期預警與結案複核</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleDownloadExcel}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-4 text-xs font-semibold text-ink-muted transition hover:border-accent hover:text-accent"
              >
                <Icon name="download" size={14} />匯出 Excel
              </button>
              <button
                onClick={handlePrint}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-4 text-xs font-semibold text-ink-muted transition hover:border-accent hover:text-accent"
              >
                <Icon name="report" size={14} />列印清單
              </button>
            </div>
          </div>

          {!canEdit && (
            <div role="status" className="flex items-start gap-3 rounded-lg border border-accent-line bg-accent-soft px-4 py-3 text-sm text-ink-muted">
              <Icon name="eye" size={17} className="mt-0.5 shrink-0 text-accent" />
              <p>
                <strong className="text-ink">主管複核模式：</strong>
                廠區主管可點開任一缺失檢視完整內容與匯出資料；若發現已結案項目改善品質不足，可退回「改善中」要求重新改善，但不能自行新增或直接結案。
              </p>
            </div>
          )}

          {/* 統計摘要（永遠取自全廠資料庫統計，不隨關鍵字變動） */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <div className="rounded-lg border border-line bg-surface px-4 py-4 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">未結案</p>
              <p className="mt-1 font-numeric text-3xl font-bold text-ink">
                {loading || counts?.open === undefined ? "—" : counts.open}
              </p>
              <p className="mt-0.5 text-2xs text-ink-faint">待改善 + 改善中</p>
            </div>
            <div className="rounded-lg border border-line bg-surface px-4 py-4 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">已逾期</p>
              <p className={`mt-1 font-numeric text-3xl font-bold ${!loading && (counts?.overdue ?? 0) > 0 ? "text-danger" : "text-ink"}`}>
                {loading || counts?.overdue === undefined ? "—" : counts.overdue}
              </p>
              <p className="mt-0.5 text-2xs text-ink-faint">超過目標完成日</p>
            </div>
            <div className="rounded-lg border border-line bg-surface px-4 py-4 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">7 日內到期</p>
              <p className={`mt-1 font-numeric text-3xl font-bold ${!loading && (counts?.dueSoon ?? 0) > 0 ? "text-warn" : "text-ink"}`}>
                {loading || counts?.dueSoon === undefined ? "—" : counts.dueSoon}
              </p>
              <p className="mt-0.5 text-2xs text-ink-faint">即將逾期需催辦</p>
            </div>
            <div className="rounded-lg border border-line bg-surface px-4 py-4 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">已結案</p>
              <p className="mt-1 font-numeric text-3xl font-bold text-ink">
                {loading || counts?.closed === undefined ? "—" : counts.closed}
              </p>
              <p className="mt-0.5 text-2xs text-ink-faint">
                {yearFilter === "ALL" ? "全部有效紀錄" : `${yearFilter} 年度有效紀錄`}
              </p>
            </div>
            <div className="col-span-2 rounded-lg border border-line bg-surface px-4 py-4 shadow-sm md:col-span-1">
              <p className="text-xs font-medium text-ink-muted">結案率</p>
              <p className="mt-1 font-numeric text-3xl font-bold text-ink">
                {loading || counts?.closedRate == null ? "—" : `${counts.closedRate}%`}
              </p>
              <p className="mt-0.5 text-2xs text-ink-faint">
                {yearFilter === "ALL" ? "全部有效紀錄" : `${yearFilter} 年度（1/1～12/31）`}
              </p>
            </div>
          </div>

          {/* 篩選列 */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {([
                { key: "pending", label: "未結案", badge: counts?.open },
                { key: "overdue", label: "已逾期", badge: counts?.overdue, tone: "danger" },
                { key: "dueSoon", label: "7 日內到期", badge: counts?.dueSoon, tone: "warn" },
                { key: "closed", label: "已結案", badge: counts?.closed },
                { key: "all", label: "全部", badge: counts?.total },
              ] as const).map((tab) => {
                const active = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    onClick={() => setStatusFilter(tab.key)}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-md px-3.5 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-accent text-accent-fg shadow-sm"
                        : "border border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink"
                    }`}
                  >
                    {tab.label}
                    {typeof tab.badge === "number" && tab.badge > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 font-numeric text-2xs ${
                          active
                            ? "bg-black/15 text-accent-fg"
                            : "tone" in tab && tab.tone === "danger"
                              ? "bg-danger-soft text-danger"
                              : "tone" in tab && tab.tone === "warn"
                                ? "bg-warn-soft text-warn"
                                : "bg-surface-inset text-ink-faint"
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              {/* 關鍵字搜尋 */}
              <div className="relative w-full sm:ml-auto sm:w-72">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint">
                  <Icon name="search" size={14} />
                </span>
                <input
                  type="text"
                  value={keywordInput}
                  onChange={(e) => setKeywordInput(e.target.value)}
                  maxLength={MAX_KEYWORD_LENGTH}
                  placeholder="搜尋缺失描述、責任人、部門、檢查日期…"
                  aria-label="關鍵字搜尋"
                  className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset pl-9 pr-11 text-xs text-ink placeholder:text-ink-faint transition focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                />
                {keywordInput !== "" && (
                  <button
                    type="button"
                    onClick={() => setKeywordInput("")}
                    aria-label="清除關鍵字"
                    className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md text-ink-faint transition hover:bg-surface-raised hover:text-ink"
                  >
                    <Icon name="close" size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* 第二列細部篩選：年度、危害等級、責任部門、排序 */}
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                aria-label="統計年度篩選"
                className="min-h-11 rounded-md border border-line-strong bg-surface px-3 text-xs font-semibold text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={String(y)}>{y} 年</option>
                ))}
                <option value="ALL">全部年度</option>
              </select>

              <select
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value)}
                aria-label="危害等級篩選"
                className="min-h-11 rounded-md border border-line-strong bg-surface px-3 text-xs text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              >
                <option value="">全部危害等級</option>
                {HAZARD_LEVEL_OPTIONS.map((lv) => (
                  <option key={lv} value={lv}>{lv}</option>
                ))}
              </select>

              <input
                type="text"
                value={deptInput}
                onChange={(e) => setDeptInput(e.target.value)}
                maxLength={50}
                placeholder="篩選責任部門…"
                aria-label="責任部門篩選"
                className="min-h-11 w-40 rounded-md border border-line-strong bg-surface px-3 text-xs text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />

              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                aria-label="排序方式"
                className="min-h-11 rounded-md border border-line-strong bg-surface px-3 text-xs text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent sm:ml-auto"
              >
                <option value="urgency">排序：逾期與近期到期優先</option>
                <option value="date">排序：檢查日期由新到舊</option>
              </select>
            </div>

            {/* 筆數與比對範圍（CLAUDE.md D2 必留說明） */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-faint">
              <span>{loading ? "載入中…" : `顯示 ${records.length} / ${totalMatching} 筆`}</span>
              {keyword !== "" && !loading && (
                <span className="text-ink-muted">
                  · 關鍵字「{keyword}」比對全部紀錄（非僅已載入頁面）
                  {parseDatePrefix(keyword) !== null && "，並比對檢查日期"}
                  ；上方統計卡不受關鍵字影響
                </span>
              )}
            </div>
          </div>

          {loadError && !loading && (
            <div className="flex flex-col gap-3 rounded-lg border border-danger-line bg-danger-soft px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-danger">清單載入失敗</p>
                <p className="mt-0.5 text-xs text-danger">{loadError}</p>
              </div>
              <button
                onClick={() => fetchPage(1, false)}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-md border border-danger-line bg-surface px-4 text-xs font-semibold text-danger transition hover:bg-danger-soft"
              >
                <Icon name="refresh" size={14} />重新載入
              </button>
            </div>
          )}

          {/* 清單 */}
          {loading ? (
            <div className="space-y-2">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="h-16 animate-pulse rounded-lg bg-surface-raised" />
              ))}
            </div>
          ) : records.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-24 text-center text-ink-faint">
              {keyword !== "" ? (
                <>
                  <p className="text-sm font-semibold text-ink-muted">找不到符合「{keyword}」的缺失項目</p>
                  <p className="text-xs">已比對全部紀錄的缺失描述、危害類型、責任部門與人員、檢查人員與機構、原因與對策欄位；<br className="hidden sm:block" />輸入 <code className="rounded bg-surface-inset px-1">2026</code>、<code className="rounded bg-surface-inset px-1">2026-03</code>、<code className="rounded bg-surface-inset px-1">2026/03/05</code> 可比對<strong>檢查日期</strong>。</p>
                  <button
                    type="button"
                    onClick={() => setKeywordInput("")}
                    className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-4 text-xs font-semibold text-ink-muted transition hover:border-accent hover:text-accent"
                  >
                    <Icon name="close" size={13} />清除關鍵字
                  </button>
                </>
              ) : (
                <p className="text-sm font-semibold">目前沒有符合條件的缺失項目</p>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {records.map((record) => {
                const sc = getStatusColor(record.status);
                const lc = getLevelColor(record.hazardLevel);
                const diffDays = daysUntilDue(record.targetCompletionDate, record.status);
                const overdue = diffDays !== null && diffDays < 0;
                const dueSoon = diffDays !== null && diffDays >= 0 && diffDays < 7;
                const isOpen = expandedId === record.id;
                const es = editState[record.id];
                const rs = reopenState[record.id];
                const closureQuality =
                  es && es.status === "已結案" && es.correctiveAction.trim()
                    ? evaluateClosureQuality(record.hazardLevel, es.correctiveAction, record.preventiveAction)
                    : null;

                return (
                  <div
                    key={record.id}
                    className={`rounded-lg border bg-surface shadow-sm transition-colors ${
                      overdue ? "border-danger-line" : dueSoon ? "border-warn-line" : "border-line"
                    }`}
                  >
                    {/* 所有角色與所有狀態皆可點擊展開檢視完整明細 */}
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      className="flex w-full flex-col gap-2 rounded-lg px-4 py-3.5 text-left transition hover:bg-surface-raised md:flex-row md:items-center md:gap-3 md:px-5 md:py-4"
                      onClick={() => {
                        if (isOpen) {
                          setExpandedId(null);
                        } else {
                          setExpandedId(record.id);
                          if (canEdit && record.status !== "已結案") initEdit(record);
                          if (canReopen && record.status === "已結案") initReopen(record.id);
                        }
                      }}
                    >
                      <div className="flex w-full items-center gap-2.5 md:w-auto md:shrink-0">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${sc.dot}`} />
                        <div className="min-w-0 md:w-28">
                          <p className="truncate text-xs font-semibold text-ink">{record.plantId}</p>
                          <p className="text-2xs text-ink-faint">{fmtDate(record.inspectionDate)}</p>
                        </div>
                        <span title={record.hazardLevel} className={`ml-auto shrink-0 rounded-full border px-2 py-0.5 text-2xs font-semibold md:hidden ${lc}`}>
                          {shortLevel(record.hazardLevel)}
                        </span>
                        <span className={`shrink-0 rounded-md border px-2.5 py-1 text-2xs font-semibold md:hidden ${sc.bg} ${sc.text}`}>
                          {record.status}
                        </span>
                        <Icon name="chevron-down" size={16} className={`shrink-0 text-ink-faint transition-transform md:hidden ${isOpen ? "rotate-180" : ""}`} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold leading-snug text-ink md:truncate">{record.hazardDescription}</p>
                        <p className="truncate text-2xs text-ink-faint">
                          {record.hazardType} · {record.responsibleDept}
                        </p>
                      </div>

                      <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-ink-muted md:hidden">
                        <span>責任人 {record.responsiblePerson ?? "—"}</span>
                        <span className={overdue ? "font-semibold text-danger" : dueSoon ? "font-semibold text-warn" : ""}>
                          目標日 {fmtDate(record.targetCompletionDate)}
                          {overdue ? `（逾期 ${Math.abs(diffDays!)} 天）` : dueSoon ? `（剩 ${diffDays} 天）` : ""}
                        </span>
                      </div>

                      <span title={record.hazardLevel} className={`hidden shrink-0 rounded-full border px-2 py-0.5 text-2xs font-semibold md:inline-block ${lc}`}>
                        {shortLevel(record.hazardLevel)}
                      </span>

                      <div className="hidden w-20 shrink-0 text-right md:block">
                        <p className="truncate text-2xs text-ink-muted">{record.responsiblePerson ?? "—"}</p>
                      </div>

                      <div className="hidden w-28 shrink-0 text-right lg:block">
                        <p className={`text-2xs font-semibold ${overdue ? "text-danger" : dueSoon ? "text-warn" : "text-ink-muted"}`}>
                          {fmtDate(record.targetCompletionDate)}
                        </p>
                        <p className={`text-2xs ${overdue ? "text-danger" : dueSoon ? "text-warn" : "text-ink-faint"}`}>
                          {overdue ? `逾期 ${Math.abs(diffDays!)} 天` : dueSoon ? `剩 ${diffDays} 天到期` : "目標日"}
                        </p>
                      </div>

                      <span className={`hidden shrink-0 rounded-md border px-2.5 py-1 text-2xs font-semibold md:inline-block ${sc.bg} ${sc.text}`}>
                        {record.status}
                      </span>

                      <Icon name="chevron-down" size={16} className={`hidden shrink-0 text-ink-faint transition-transform md:block ${isOpen ? "rotate-180" : ""}`} />
                    </button>

                    {/* 展開區：完整唯讀明細（全角色、含已結案皆可看）＋依權限顯示更新或退回表單 */}
                    {isOpen && (
                      <div className="animate-fadeIn space-y-4 border-t border-line px-4 py-4 md:px-5">
                        {/* 完整唯讀明細 */}
                        <div className="grid grid-cols-1 gap-3 rounded-md border border-line bg-surface-inset p-3.5 md:grid-cols-2 lg:grid-cols-4">
                          <div className="md:col-span-2 lg:col-span-4">
                            <p className="text-2xs font-medium text-ink-faint">完整缺失描述</p>
                            <p className="mt-0.5 whitespace-pre-wrap text-xs leading-relaxed text-ink">{record.hazardDescription}</p>
                          </div>
                          <div>
                            <p className="text-2xs font-medium text-ink-faint">危害類型／等級</p>
                            <p className="mt-0.5 text-xs font-medium text-ink-muted">{record.hazardType} · {record.hazardLevel}</p>
                          </div>
                          <div>
                            <p className="text-2xs font-medium text-ink-faint">責任部門／責任人</p>
                            <p className="mt-0.5 text-xs font-medium text-ink-muted">{record.responsibleDept} ／ {record.responsiblePerson ?? "—"}</p>
                          </div>
                          <div>
                            <p className="text-2xs font-medium text-ink-faint">檢查人員{record.inspectingAgency ? "／機構" : ""}</p>
                            <p className="mt-0.5 text-xs font-medium text-ink-muted">
                              {record.inspectorName}{record.inspectingAgency ? `（${record.inspectingAgency}）` : ""}
                            </p>
                          </div>
                          <div>
                            <p className="text-2xs font-medium text-ink-faint">目標完成日／實際完成日</p>
                            <p className="mt-0.5 font-numeric text-xs font-medium text-ink-muted">
                              {fmtDate(record.targetCompletionDate)} ／ {fmtDate(record.actualCompletionDate)}
                            </p>
                          </div>
                          {record.rootCause && (
                            <div className="md:col-span-2">
                              <p className="text-2xs font-medium text-ink-faint">根本原因</p>
                              <p className="mt-0.5 whitespace-pre-wrap text-xs text-ink-muted">{record.rootCause}</p>
                            </div>
                          )}
                          {record.correctiveAction && (
                            <div className="md:col-span-2">
                              <p className="text-2xs font-medium text-ink-faint">目前記錄之改善／矯正措施</p>
                              <p className="mt-0.5 whitespace-pre-wrap text-xs text-ink-muted">{record.correctiveAction}</p>
                            </div>
                          )}
                          {record.preventiveAction && (
                            <div className="md:col-span-2 lg:col-span-4">
                              <p className="text-2xs font-medium text-ink-faint">預防再發措施</p>
                              <p className="mt-0.5 whitespace-pre-wrap text-xs text-ink-muted">{record.preventiveAction}</p>
                            </div>
                          )}
                        </div>

                        {/* 分支 A：未結案且可編輯 → 更新進度／結案（含高風險結案品質卡控） */}
                        {canEdit && record.status !== "已結案" && es && (
                          <div className="space-y-4 border-t border-line pt-4">
                            <p className="text-xs font-semibold text-ink">更新改善狀態</p>
                            <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
                              <div>
                                <label className="mb-1 block text-2xs text-ink-faint">改善狀態</label>
                                <div className="flex gap-2">
                                  {(["改善中", "已結案"] as const).map((s) => (
                                    <button
                                      key={s}
                                      type="button"
                                      onClick={() => setEditState(prev => ({
                                        ...prev,
                                        [record.id]: { ...prev[record.id], status: s, ackLowQuality: false, error: null },
                                      }))}
                                      className={`inline-flex min-h-11 items-center rounded-md border px-4 text-xs font-semibold transition ${
                                        es.status === s
                                          ? "border-accent bg-accent text-accent-fg"
                                          : "border-line-strong bg-surface text-ink-muted hover:border-accent hover:text-accent"
                                      }`}
                                    >
                                      {s}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {es.status === "已結案" && (
                                <div>
                                  <label className="mb-1 block text-2xs text-ink-faint">
                                    實際完成日期 <span className="text-danger">*</span>
                                  </label>
                                  <input
                                    type="date"
                                    value={es.actualDate}
                                    onChange={(e) => setEditState(prev => ({ ...prev, [record.id]: { ...prev[record.id], actualDate: e.target.value, error: null } }))}
                                    className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 text-xs text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent sm:w-auto"
                                  />
                                </div>
                              )}
                            </div>

                            <div>
                              <label htmlFor={`corrective-${record.id}`} className="mb-1 block text-2xs text-ink-faint">
                                改善方式 <span className="text-danger">*</span>
                              </label>
                              <textarea
                                id={`corrective-${record.id}`}
                                rows={3}
                                required
                                maxLength={2000}
                                value={es.correctiveAction}
                                onChange={(e) => setEditState(prev => ({
                                  ...prev,
                                  [record.id]: { ...prev[record.id], correctiveAction: e.target.value, ackLowQuality: false, error: null },
                                }))}
                                placeholder="請說明實際採取的改善作為，例如：已加裝防護欄杆並完成現場點檢確認"
                                className="w-full rounded-md border border-line-strong bg-surface-inset px-3 py-2 text-xs leading-relaxed text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                              />
                              <p className="mt-1 text-2xs text-ink-faint">
                                未填寫無法送出。此欄會覆寫填報時的矯正措施，原內容保留在稽核日誌。
                              </p>
                            </div>

                            {/* 高風險結案品質卡控提醒 */}
                            {closureQuality?.isLowQualityHighRisk && (
                              <div className="space-y-2.5 rounded-md border border-warn-line bg-warn-soft p-3.5 text-xs text-warn">
                                <p className="flex items-start gap-2 font-semibold">
                                  <Icon name="alert-triangle" size={15} className="mt-0.5 shrink-0" />
                                  <span>{closureQuality.warningMessage}</span>
                                </p>
                                <label className="flex cursor-pointer items-center gap-2 text-2xs text-ink">
                                  <input
                                    type="checkbox"
                                    checked={es.ackLowQuality}
                                    onChange={(e) => setEditState(prev => ({
                                      ...prev,
                                      [record.id]: { ...prev[record.id], ackLowQuality: e.target.checked, error: null },
                                    }))}
                                    className="h-4 w-4 rounded accent-accent"
                                  />
                                  <span>我已確認現場條件僅能採取上述作為，仍要以此內容結案</span>
                                </label>
                              </div>
                            )}

                            <div className="flex">
                              <button
                                type="button"
                                onClick={() => handleSave(record)}
                                disabled={es.saving || !es.correctiveAction.trim()}
                                className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md bg-accent px-4 text-xs font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 sm:ml-auto sm:w-auto"
                              >
                                {es.saving ? "儲存中…" : <><Icon name="check" size={14} />確認更新</>}
                              </button>
                            </div>

                            {es.error && (
                              <p className="flex items-center gap-1.5 text-xs text-danger">
                                <Icon name="alert-circle" size={14} />{es.error}
                              </p>
                            )}

                            <p className="flex items-center gap-1.5 text-2xs text-ink-faint">
                              <Icon name="lock" size={12} />其他欄位已鎖定。如需更正請聯繫總處管理員。
                            </p>
                          </div>
                        )}

                        {/* 分支 B：已結案且具退回權（總處管理員／所屬廠區主管）→ 退回重新改善 */}
                        {canReopen && record.status === "已結案" && rs && (
                          <div className="space-y-3 border-t border-line pt-4">
                            <p className="text-xs font-semibold text-ink">結案品質複核：退回重新改善</p>
                            <p className="text-2xs text-ink-faint">
                              若確認現場改善未落實或僅為表面宣導，可將本筆缺失退回「改善中」（清除實際完成日，並將退回理由寫入稽核日誌）。
                            </p>
                            <textarea
                              rows={2}
                              maxLength={500}
                              value={rs.reason}
                              onChange={(e) => setReopenState(prev => ({
                                ...prev,
                                [record.id]: { ...prev[record.id], reason: e.target.value, error: null },
                              }))}
                              placeholder="請輸入退回理由（至少 5 字，例如：僅口頭宣導，請補裝防護護罩並複查）"
                              className="w-full rounded-md border border-line-strong bg-surface-inset px-3 py-2 text-xs text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                            />
                            {rs.error && (
                              <p className="flex items-center gap-1.5 text-xs text-danger">
                                <Icon name="alert-circle" size={14} />{rs.error}
                              </p>
                            )}
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => handleReopen(record.id)}
                                disabled={rs.saving || rs.reason.trim().length < 5}
                                className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-warn-line bg-warn-soft px-4 text-xs font-semibold text-warn transition hover:bg-warn hover:text-accent-fg disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <Icon name="refresh" size={14} />
                                {rs.saving ? "退回處理中…" : "退回至改善中"}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {!loading && hasMore && (
            <div className="flex justify-center pt-2">
              <button
                onClick={() => fetchPage(loadedPages + 1, true)}
                disabled={loadingMore}
                className="inline-flex min-h-11 items-center gap-2 rounded-md border border-line-strong bg-surface px-6 text-xs font-semibold text-ink-muted transition hover:border-accent hover:text-accent disabled:opacity-50"
              >
                {loadingMore
                  ? <><Icon name="refresh" size={14} className="animate-spin" />載入中…</>
                  : <><Icon name="chevron-down" size={14} />載入更多（尚有 {totalMatching - records.length} 筆）</>}
              </button>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

export default function ImprovementTrackingPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-base">
        <div className="animate-pulse text-sm text-ink-faint">載入中…</div>
      </div>
    }>
      <ImprovementTrackingContent />
    </Suspense>
  );
}
