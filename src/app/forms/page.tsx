"use client";

import React, { Suspense, useState, useMemo, useCallback, useEffect } from "react";
import { fetchApi, type ApiResponse } from "@/lib/fetchApi";
import { useSession } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { Icon } from "@/components/ui/Icon";
import { HazardForm } from "@/components/forms/HazardForm";
import { ContractorViolationForm } from "@/components/forms/ContractorViolationForm";
import { TrainingForm } from "@/components/forms/TrainingForm";
import { IncidentForm } from "@/components/forms/IncidentForm";
import { MonthlyHSEPersonnelForm } from "@/components/forms/MonthlyHSEPersonnelForm";
import { getISOWeek, resolveFormTab, type FormTab } from "@/data/formOptions";
import { ALL_PLANTS } from "@/lib/plants";
import { getISOWeekDateRange, isDateOutsideISOWeek } from "@/lib/monthlyHoursCheck";
import { getPlatformYearOptions, getTaipeiISOWeekInfo } from "@/lib/yearOptions";

const TABS: { key: FormTab; label: string }[] = [
  { key: "hazard",     label: "安衛檢查缺失" },
  { key: "contractor", label: "承攬商違規" },
  { key: "training",   label: "教育訓練" },
  { key: "incident",   label: "職災與虛驚" },
  { key: "personnel",  label: "人力配置月報" },
];

interface WeeklyConfirmationRecord {
  id: string;
  plantId: string;
  reportYear: number;
  reportWeek: number;
  module: string;
  confirmedBy: string;
  confirmedAt: string;
}

const TAB_PRINT_CONFIG: Record<
  string,
  { api: string; dateField: string; title: string; columns: string[]; fields: string[] }
> = {
  hazard: {
    api: "/api/hazard-inspections",
    dateField: "inspectionDate",
    title: "安衛檢查缺失清單",
    columns: ["廠區", "檢查日期", "危害類型", "缺失描述", "危害等級", "責任部門", "責任人", "目標日", "狀態"],
    fields: ["plantId", "inspectionDate", "hazardType", "hazardDescription", "hazardLevel", "responsibleDept", "responsiblePerson", "targetCompletionDate", "status"],
  },
  contractor: {
    api: "/api/contractor-violations",
    dateField: "violationDate",
    title: "承攬商違規紀錄清單",
    columns: ["廠區", "違規日期", "承攬商名稱", "作業區域", "違規描述", "處置措施", "罰款金額", "改善計畫", "改善期限"],
    fields: ["plantId", "violationDate", "contractorName", "workArea", "violationDetail", "actionTaken", "fineAmount", "improvementPlan", "improvementDeadline"],
  },
  training: {
    api: "/api/safety-training-records",
    dateField: "trainingDate",
    title: "教育訓練課程清單",
    columns: ["廠區", "訓練日期", "訓練主題", "參訓對象", "主辦部門", "講師", "訓練地點", "參訓人數", "時數", "總人時"],
    fields: ["plantId", "trainingDate", "trainingTopic", "targetAudience", "organizingDept", "trainer", "trainingLocation", "attendeeCount", "durationHours", "totalManHours"],
  },
  incident: {
    api: "/api/occupational-incidents",
    dateField: "incidentDate",
    title: "職災與虛驚通報清單",
    columns: ["廠區", "發生日期", "發生時間", "事件等級", "發生部門", "危害類型", "媒介物", "事故描述", "受傷部位", "失能日數"],
    fields: ["plantId", "incidentDate", "incidentTime", "incidentLevel", "department", "hazardCategory", "agent", "description", "injuredPart", "disabledDays"],
  },
};

function escHtml(s: unknown) {
  return String(s ?? "—")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtVal(val: unknown): string {
  if (val === null || val === undefined || val === "") return "—";
  const s = String(val);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
    }
  }
  return s;
}

function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

/** 取得該年所有週次清單（1–53） */
function buildWeekOptions(year: number) {
  const opts: { week: number; label: string }[] = [];
  const d = new Date(year, 0, 4); // 確保落在第一週
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // 調到該週一
  while (d.getFullYear() <= year) {
    const w = getISOWeek(d);
    const mon = new Date(d);
    const sun = new Date(d);
    sun.setDate(sun.getDate() + 6);
    opts.push({
      week: w,
      label: `第 ${String(w).padStart(2, "0")} 週（${mon.getMonth() + 1}/${mon.getDate()} — ${sun.getMonth() + 1}/${sun.getDate()}）`,
    });
    d.setDate(d.getDate() + 7);
    if (w === 1 && d.getMonth() > 0) break; // 跨年停止
  }
  return opts;
}

function FormsContent() {
  const yearOptions = useMemo(() => getPlatformYearOptions(), []);
  const { isoYear: currentIsoYear, isoWeek: currentWeek } = useMemo(
    () => getTaipeiISOWeekInfo(),
    []
  );
  const defaultYear = yearOptions.includes(currentIsoYear) ? currentIsoYear : yearOptions[0];
  const searchParams = useSearchParams();
  const initialTab = resolveFormTab(searchParams.get("tab"));
  const rawQueryMonth = searchParams.get("month")?.trim() || "";
  const validQueryMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(rawQueryMonth) ? rawQueryMonth : undefined;

  const [selectedYear, setSelectedYear] = useState(defaultYear);
  const [selectedWeek, setSelectedWeek] = useState(currentWeek);
  const [activeTab, setActiveTab] = useState<FormTab>(initialTab);

  const { data: session } = useSession();
  const userPlantId = (session?.user as { plantId?: string })?.plantId || "";
  const userEmail = session?.user?.email ?? "";
  const userRole = session?.user?.role ?? "";
  const isSupervisor = userRole === "廠區主管";
  const isHQ = userPlantId === "HQ" || userRole === "總處管理員";

  // 總處由儀表板「去催辦／補填」連結進來時可帶 ?plant=，驗證屬於 43 廠後預填表單
  const queryPlant = searchParams.get("plant")?.trim() || "";
  const validQueryPlant = isHQ && ALL_PLANTS.includes(queryPlant) ? queryPlant : "";

  const [selectedHqPlant, setSelectedHqPlant] = useState<string>("");
  useEffect(() => {
    if (validQueryPlant) {
      setSelectedHqPlant((prev) => prev || validQueryPlant);
    }
  }, [validQueryPlant]);

  const formDefaultPlantId = isHQ ? (validQueryPlant || "HQ") : userPlantId;
  const isPlantLocked = !isHQ && Boolean(userPlantId) && userPlantId !== "HQ";
  const effectivePlantId = isHQ
    ? (ALL_PLANTS.includes(selectedHqPlant) ? selectedHqPlant : "")
    : (ALL_PLANTS.includes(userPlantId) ? userPlantId : "");

  const weekOptions = useMemo(() => buildWeekOptions(selectedYear), [selectedYear]);

  // ─── 本週零通報簽認狀態 ─────────────────────────────────────────────
  const [confirmations, setConfirmations] = useState<WeeklyConfirmationRecord[]>([]);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);

  useEffect(() => {
    if (!effectivePlantId) {
      setConfirmations([]);
      setConfirmError(null);
      return;
    }
    let alive = true;
    setConfirmLoading(true);
    setConfirmError(null);
    const qs = new URLSearchParams({
      year: String(selectedYear),
      week: String(selectedWeek),
      plantId: effectivePlantId,
    });
    fetchApi<ApiResponse<WeeklyConfirmationRecord[]>>(`/api/weekly-confirmations?${qs.toString()}`)
      .then((res) => {
        if (!alive) return;
        if (res.success && Array.isArray(res.data)) {
          setConfirmations(res.data);
        } else {
          setConfirmations([]);
        }
      })
      .catch(() => {
        if (alive) setConfirmations([]);
      })
      .finally(() => {
        if (alive) setConfirmLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [effectivePlantId, selectedYear, selectedWeek]);

  const handleZeroReportConfirm = useCallback(async () => {
    if (!effectivePlantId || activeTab === "personnel" || isSupervisor) return;
    setConfirmSubmitting(true);
    setConfirmError(null);
    try {
      const res = await fetchApi<ApiResponse<WeeklyConfirmationRecord>>("/api/weekly-confirmations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plantId: effectivePlantId,
          reportYear: selectedYear,
          reportWeek: selectedWeek,
          module: activeTab,
        }),
      });
      if (res.success && res.data) {
        setConfirmations((prev) =>
          prev.some((c) => c.module === res.data.module) ? prev : [...prev, res.data]
        );
      } else {
        setConfirmError(res.error || "零通報簽認失敗，請稍後再試");
      }
    } catch (err: unknown) {
      setConfirmError(err instanceof Error ? err.message : "網路連線異常，請稍後再試");
    } finally {
      setConfirmSubmitting(false);
    }
  }, [effectivePlantId, activeTab, isSupervisor, selectedYear, selectedWeek]);

  // ─── 批次列印功能 ────────────────────────────────────────────────────
  const handlePrintTab = useCallback(async () => {
    const cfg = TAB_PRINT_CONFIG[activeTab];
    if (!cfg) return;
    setPrintError(null);
    try {
      const { startYmd, endYmd } = getISOWeekDateRange(selectedYear, selectedWeek);
      const qs = new URLSearchParams({
        start: shiftYmd(startYmd, -7),
        end: shiftYmd(endYmd, 7),
        limit: "200",
      });
      if (effectivePlantId) {
        qs.set("plantId", effectivePlantId);
      }

      const json = await fetchApi<ApiResponse<Record<string, unknown>[]>>(`${cfg.api}?${qs.toString()}`);
      const allRows: Record<string, unknown>[] = json.success ? json.data ?? [] : [];
      const rows = allRows.filter((r) => {
        const rYear = typeof r.reportYear === "number" ? r.reportYear : null;
        const rWeek = typeof r.reportWeek === "number" ? r.reportWeek : null;
        if (rYear !== null && rWeek !== null) {
          return rYear === selectedYear && rWeek === selectedWeek;
        }
        const rawDate = typeof r[cfg.dateField] === "string" ? String(r[cfg.dateField]).slice(0, 10) : "";
        return rawDate !== "" && !isDateOutsideISOWeek(rawDate, selectedYear, selectedWeek);
      });

      const periodLabel = `${selectedYear} 年 第 ${String(selectedWeek).padStart(2, "0")} 週（${startYmd} — ${endYmd}）`;
      const plantLabel = effectivePlantId || "全部廠區";
      const thead = cfg.columns.map((c) => `<th>${escHtml(c)}</th>`).join("");
      const tbody =
        rows.length > 0
          ? rows
              .map((r) => `<tr>${cfg.fields.map((f) => `<td>${escHtml(fmtVal(r[f]))}</td>`).join("")}</tr>`)
              .join("")
          : `<tr><td colspan="${cfg.columns.length}" style="text-align:center;color:#666;padding:16px">本申報期間尚無紀錄</td></tr>`;

      const html = `<!DOCTYPE html><html lang="zh-TW"><head><meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';">
        <title>${escHtml(cfg.title)}</title>
        <style>body{font-family:system-ui,-apple-system,"Microsoft JhengHei","Microsoft YaHei","PingFang TC","PingFang SC","Noto Sans TC","Noto Sans SC",sans-serif;font-size:11px;color:#111}
        h2{font-size:14px;margin-bottom:4px}p.sub{font-size:10px;color:#555;margin:0 0 12px}
        table{width:100%;border-collapse:collapse}
        th{background:#1e293b;color:#fff;padding:6px 8px;text-align:left;font-size:10px}
        td{padding:5px 8px;border-bottom:1px solid #e2e8f0;vertical-align:top}
        tr:nth-child(even) td{background:#f8fafc}</style></head><body>
        <h2>${escHtml(cfg.title)}</h2>
        <p class="sub">申報期間：${escHtml(periodLabel)} ／ 廠區：${escHtml(plantLabel)} ／ 列印時間：${escHtml(new Date().toLocaleString("zh-TW"))} ／ 共 ${rows.length} 筆</p>
        <table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table>
      </body></html>`;

      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const win = window.open(url, "_blank");
      if (win) {
        win.opener = null;
        setTimeout(() => {
          win.focus();
          win.print();
        }, 800);
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } else {
        URL.revokeObjectURL(url);
        setPrintError("瀏覽器封鎖了列印視窗，請允許彈出視窗後再試");
      }
    } catch (err: unknown) {
      setPrintError(err instanceof Error ? err.message : "資料載入失敗，請確認網路連線後重試");
    }
  }, [activeTab, effectivePlantId, selectedYear, selectedWeek]);

  if (isSupervisor) {
    return (
      <AppShell activeTab="forms">
        <div className="min-h-screen px-4 py-6 sm:px-6 sm:py-8">
          <div className="mx-auto max-w-4xl rounded-lg border border-accent-line bg-accent-soft px-6 py-8 text-center" role="status">
            <Icon name="eye" size={28} className="mx-auto mb-3 text-accent" />
            <h2 className="text-base font-bold text-ink">廠區主管帳號為唯讀權限</h2>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-ink-muted">
              您可以查看所屬廠區的儀表板、改善狀態與歷史報表，但不能新增或修改填報紀錄。
              如需填報，請由廠區填報員操作。
            </p>
          </div>
        </div>
      </AppShell>
    );
  }

  const activeTabLabel = TABS.find((t) => t.key === activeTab)?.label ?? "";
  const activeConfirmation = confirmations.find((c) => c.module === activeTab) ?? null;

  return (
    <AppShell activeTab="forms">
      <div className="min-h-screen px-4 py-6 sm:px-6 sm:py-8">
        <div className="mx-auto max-w-4xl space-y-5">

          {/* ── 頁面標頭與申報週期 ── */}
          <div className="flex flex-col gap-3 border-b border-line pb-4 lg:flex-row lg:items-center lg:justify-between">
            <h1 className="text-xl font-bold tracking-tight text-ink">
              {activeTab === "personnel" ? "人力配置月報填報" : "週報表單填報"}
            </h1>

            {activeTab === "personnel" ? (
              <div className="inline-flex items-center gap-1.5 self-start rounded-md border border-line bg-surface-raised px-3 py-2 text-xs text-ink-muted lg:self-center">
                <Icon name="calendar" size={14} className="text-accent" />
                <span>月度申報 · 預設帶入最近已結算月份，當月於每月 25 日起開放</span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="report-year" className="text-xs font-semibold text-ink-muted whitespace-nowrap">
                  申報期間
                </label>
                <select
                  id="report-year"
                  aria-label="申報年度"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="min-h-11 rounded-md border border-line-strong bg-surface px-3 py-2 text-sm font-semibold text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>{y} 年</option>
                  ))}
                </select>

                <select
                  id="report-week"
                  aria-label="申報週次"
                  value={selectedWeek}
                  onChange={(e) => setSelectedWeek(Number(e.target.value))}
                  className="min-h-11 rounded-md border border-line-strong bg-surface px-3 py-2 text-sm font-semibold text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                >
                  {weekOptions.map((w) => (
                    <option key={w.week} value={w.week}>{w.label}</option>
                  ))}
                </select>

                {["hazard", "contractor", "training", "incident"].includes(activeTab) && (
                  <button
                    type="button"
                    onClick={handlePrintTab}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-raised hover:text-ink"
                  >
                    <Icon name="report" size={14} />
                    列印清單
                  </button>
                )}
              </div>
            )}
          </div>

          {printError && (
            <div role="alert" className="flex items-center justify-between gap-2 rounded-md border border-danger-line bg-danger-soft px-4 py-2.5 text-xs font-medium text-danger">
              <span>{printError}</span>
              <button
                type="button"
                onClick={() => setPrintError(null)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded text-danger"
                aria-label="關閉錯誤訊息"
              >
                <Icon name="close" size={14} />
              </button>
            </div>
          )}

          {/* ── 表單模組頁籤 ── */}
          <div role="tablist" aria-label="表單模組" className="flex overflow-x-auto border-b border-line">
            {TABS.map((t) => {
              const isActive = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    setActiveTab(t.key);
                    setConfirmError(null);
                  }}
                  className={`-mb-px min-h-11 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
                    isActive
                      ? "border-accent text-accent"
                      : "border-transparent text-ink-muted hover:border-line-strong hover:text-ink"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* ── 本週零通報確認條（僅四大週報模組且已指定廠區時顯示） ── */}
          {activeTab !== "personnel" && effectivePlantId && (
            <div
              className={`rounded-lg border px-4 py-3 ${
                activeConfirmation
                  ? "border-ok-line bg-ok-soft"
                  : "border-line bg-surface-raised"
              }`}
            >
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                {activeConfirmation ? (
                  <div className="flex items-start gap-2 text-xs text-ok">
                    <Icon name="check-circle" size={16} className="mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold">
                        已簽認本週零通報（{effectivePlantId} · {selectedYear} 年第 {selectedWeek} 週 · {activeTabLabel}）
                      </p>
                      <p className="mt-0.5 text-2xs text-ink-muted">
                        簽認人：{activeConfirmation.confirmedBy}
                        {activeConfirmation.confirmedAt ? ` · ${fmtDateTime(activeConfirmation.confirmedAt)}` : ""}
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start gap-2 text-xs text-ink-muted">
                      <Icon name="info" size={15} className="mt-0.5 shrink-0 text-ink-faint" />
                      <p className="leading-relaxed">
                        <span className="font-semibold text-ink">本週零通報確認</span>：
                        {effectivePlantId}於 {selectedYear} 年第 {selectedWeek} 週「{activeTabLabel}」若確認無新增案件，可先簽認零通報，供總處區分「零案件」與「尚未填報」。
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleZeroReportConfirm}
                      disabled={confirmSubmitting || confirmLoading}
                      className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-md border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
                    >
                      <Icon name="check" size={14} />
                      {confirmSubmitting ? "簽認中…" : "本週無新增案件（零通報確認）"}
                    </button>
                  </>
                )}
              </div>
              {confirmError && (
                <p role="alert" className="mt-2 text-xs font-medium text-danger">
                  {confirmError}
                </p>
              )}
            </div>
          )}

          {/* ── 表單內容 ── */}
          <div className="animate-fadeIn">
            {activeTab === "hazard" && (
              <HazardForm
                reportWeek={selectedWeek}
                reportYear={selectedYear}
                defaultPlantId={formDefaultPlantId}
                lockPlant={isPlantLocked}
                userEmail={userEmail}
                onPlantChange={isHQ ? setSelectedHqPlant : undefined}
              />
            )}
            {activeTab === "contractor" && (
              <ContractorViolationForm
                reportWeek={selectedWeek}
                reportYear={selectedYear}
                defaultPlantId={formDefaultPlantId}
                lockPlant={isPlantLocked}
                userEmail={userEmail}
                onPlantChange={isHQ ? setSelectedHqPlant : undefined}
              />
            )}
            {activeTab === "training" && (
              <TrainingForm
                reportWeek={selectedWeek}
                reportYear={selectedYear}
                defaultPlantId={formDefaultPlantId}
                lockPlant={isPlantLocked}
                userEmail={userEmail}
                onPlantChange={isHQ ? setSelectedHqPlant : undefined}
              />
            )}
            {activeTab === "incident" && (
              <IncidentForm
                reportWeek={selectedWeek}
                reportYear={selectedYear}
                defaultPlantId={formDefaultPlantId}
                lockPlant={isPlantLocked}
                userEmail={userEmail}
                onPlantChange={isHQ ? setSelectedHqPlant : undefined}
              />
            )}
            {activeTab === "personnel" && (
              <MonthlyHSEPersonnelForm
                defaultPlantId={formDefaultPlantId}
                lockPlant={isPlantLocked}
                userEmail={userEmail}
                defaultReportMonth={validQueryMonth}
                onPlantChange={isHQ ? setSelectedHqPlant : undefined}
              />
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

export default function FormsPortalPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-base">
        <div className="text-sm text-ink-muted">載入表單中…</div>
      </div>
    }>
      <FormsContent />
    </Suspense>
  );
}
