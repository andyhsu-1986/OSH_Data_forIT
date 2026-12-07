"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { Icon } from "@/components/ui/Icon";
import { ApiError, fetchApi, type ApiResponse } from "@/lib/fetchApi";
import { PLANT_GROUPS } from "@/lib/plants";
import { getPlatformYearOptions } from "@/lib/yearOptions";

/** 與全站共用年度選單（2025 起至當年，跨年免改程式） */
const YEARS = getPlatformYearOptions();

const FORM_LABELS: Record<string, string> = {
  hazard: "安衛檢查缺失",
  contractor: "承攬商違規",
  training: "教育訓練",
};

interface RowIssue { field: string; message: string; severity: "error" | "warning" }
interface SheetReport {
  sheetName: string;
  form: string;
  total: number;
  skipped: number;
  problems: { rowNumber: number; issues: RowIssue[] }[];
}
interface Preview {
  fileName: string;
  plantId: string;
  year: number;
  summary: {
    ready: number;
    blocked: number;
    withWarnings: number;
    byForm: Record<string, { ready: number; blocked: number }>;
    skippedByReason: Record<string, number>;
    unknownValues: string[];
  };
  existing: { hazard: number; contractor: number; training: number };
  sheets: SheetReport[];
  skippedSheets: string[];
  unknownSheets: string[];
  noHeaderSheets: string[];
}

function WeeklyReportImportContent() {
  const [plantId, setPlantId] = useState("");
  const [year, setYear] = useState(YEARS[0]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<"" | "preview" | "commit">("");
  const [error, setError] = useState("");
  const [duplicate, setDuplicate] = useState("");
  const [done, setDone] = useState<{ hazard: number; contractor: number; training: number } | null>(null);

  const reset = () => { setPreview(null); setError(""); setDuplicate(""); setDone(null); };

  async function send(mode: "preview" | "commit", allowDuplicate = false) {
    if (!file || !plantId) return;
    setBusy(mode);
    setError("");
    setDuplicate("");
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("plantId", plantId);
      body.append("year", String(year));
      body.append("mode", mode);
      if (allowDuplicate) body.append("allowDuplicate", "yes");

      if (mode === "preview") {
        const json = await fetchApi<ApiResponse<Preview>>("/api/import/weekly-report", { method: "POST", body });
        if (!json.success) {
          setError(json.error ?? "處理失敗");
          return;
        }
        setPreview(json.data);
      } else {
        const json = await fetchApi<ApiResponse<{ written: { hazard: number; contractor: number; training: number }; blocked: number }>>(
          "/api/import/weekly-report",
          { method: "POST", body }
        );
        if (!json.success) {
          setError(json.error ?? "處理失敗");
          return;
        }
        setDone(json.data.written);
        setPreview(null);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === "ALREADY_IMPORTED") {
        setDuplicate(err.message);
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("網路錯誤或檔案無法讀取，請稍後再試");
      }
    } finally {
      setBusy("");
    }
  }

  const canPreview = Boolean(plantId && file && !busy);
  const s = preview?.summary;

  return (
    <AppShell activeTab="dashboard">
      <div className="min-h-screen px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-4xl space-y-6">

          {/* 標題 */}
          <div className="border-b border-line pb-5">
            <h2 className="text-xl font-bold tracking-tight text-ink">週報批次匯入</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              一次匯入一個廠一個年度的職安週報。日常填報請走
              <Link href="/forms" className="mx-1 text-accent underline">線上表單</Link>
              ，此頁僅供總處補登歷史資料。
            </p>
          </div>

          {/* 匯入範圍說明 */}
          <div className="space-y-1 rounded-lg border border-line bg-surface-inset px-5 py-4 text-2xs leading-relaxed text-ink-muted">
            <p className="flex items-center gap-1.5 font-semibold text-ink">
              <Icon name="info" size={13} />這個工具會匯入什麼
            </p>
            <p>· 安衛檢查缺失（內部＋外部）、承攬商違規、教育訓練</p>
            <p>· <span className="font-semibold text-ink">職災與虛驚不匯入</span>：週報沒有失能損失日數，「結果」欄也分不出輕傷與失能，匯入會讓 FR／SR 低於實際。請改用線上表單填報。</p>
            <p>· 人力配置月報不匯入（版面不同，需另行處理）</p>
            <p>· 週報是「從一月累積到當週」，<span className="font-semibold text-ink">每個廠每年只需匯入日期最新的那一份</span></p>
          </div>

          {/* Step 1：指定廠別與年度 */}
          <div className="space-y-4 rounded-lg border border-line bg-surface p-4 shadow-sm sm:p-6">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-2xs font-bold text-accent-fg">1</span>
              指定廠別與年度
            </h3>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="plant" className="block text-xs font-semibold text-ink-muted">
                  廠別 <span className="text-danger">*</span>
                </label>
                <select
                  id="plant"
                  value={plantId}
                  onChange={(e) => { setPlantId(e.target.value); reset(); }}
                  className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                >
                  <option value="">— 請選擇廠別 —</option>
                  {PLANT_GROUPS.map((g) => (
                    <optgroup key={g.label} label={g.label}>
                      {g.plants.map((p) => <option key={p} value={p}>{p}</option>)}
                    </optgroup>
                  ))}
                </select>
                {/* 檔案裡的廠名與系統對不上，有一份的標題甚至是範本佔位字，所以不自動判讀 */}
                <p className="text-2xs text-ink-faint">
                  系統不會自動判讀廠別。檔案裡的廠名寫法不一致，猜錯會把資料寫到別的廠且無法刪除。
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="year" className="block text-xs font-semibold text-ink-muted">
                  年度 <span className="text-danger">*</span>
                </label>
                <select
                  id="year"
                  value={year}
                  onChange={(e) => { setYear(Number(e.target.value)); reset(); }}
                  className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                >
                  {YEARS.map((y) => <option key={y} value={y}>{y} 年</option>)}
                </select>
                <p className="text-2xs text-ink-faint">只會匯入日期落在該年度的資料列。</p>
              </div>
            </div>
          </div>

          {/* Step 2：選擇檔案 */}
          <div className="space-y-4 rounded-lg border border-line bg-surface p-4 shadow-sm sm:p-6">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-2xs font-bold text-accent-fg">2</span>
              選擇週報檔案
            </h3>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <label className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border border-line-strong bg-surface-inset px-4 text-xs font-semibold text-ink-muted transition hover:border-accent hover:text-accent">
                <Icon name="upload" size={14} />選擇檔案
                <input
                  type="file"
                  accept=".xlsx"
                  className="hidden"
                  onChange={(e) => { setFile(e.target.files?.[0] ?? null); reset(); }}
                />
              </label>
              <p className="min-w-0 truncate text-xs text-ink-muted">
                {file ? `${file.name}（${(file.size / 1024).toFixed(0)} KB）` : "尚未選擇檔案，限 .xlsx"}
              </p>
            </div>

            <button
              onClick={() => send("preview")}
              disabled={!canPreview}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-accent px-5 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              {busy === "preview"
                ? <><Icon name="refresh" size={15} className="animate-spin" />檢查中…</>
                : <><Icon name="eye" size={15} />檢查檔案內容</>}
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-danger-line bg-danger-soft px-5 py-4 text-sm text-danger">
              <Icon name="alert-triangle" size={16} className="mt-0.5 shrink-0" />
              <p>{error}</p>
            </div>
          )}

          {/* 匯入完成 */}
          {done && (
            <div className="space-y-3 rounded-lg border border-ok-line bg-ok-soft p-6 text-center">
              <Icon name="check-circle" size={30} className="mx-auto text-ok" />
              <p className="text-base font-bold text-ink">匯入完成</p>
              <p className="text-xs text-ink-muted">
                安衛缺失 {done.hazard} 筆 ／ 承攬違規 {done.contractor} 筆 ／ 教育訓練 {done.training} 筆
              </p>
              <p className="text-2xs text-ink-faint">資料已送出並鎖定，如需更正請聯繫系統管理員。</p>
            </div>
          )}

          {/* 預覽結果 */}
          {preview && s && (
            <div className="space-y-4 rounded-lg border border-line bg-surface p-4 shadow-sm sm:p-6">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-2xs font-bold text-accent-fg">3</span>
                確認匯入內容
              </h3>
              <p className="text-2xs text-ink-faint">
                {preview.plantId} ／ {preview.year} 年 ／ {preview.fileName}
              </p>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-line bg-surface px-4 py-3 text-center shadow-sm">
                  <p className="font-numeric text-2xl font-bold text-ink">{s.ready}</p>
                  <p className="mt-0.5 text-2xs text-ink-faint">可匯入</p>
                </div>
                <div className="rounded-lg border border-line bg-surface px-4 py-3 text-center shadow-sm">
                  <p className={`font-numeric text-2xl font-bold ${s.blocked > 0 ? "text-danger" : "text-ink"}`}>{s.blocked}</p>
                  <p className="mt-0.5 text-2xs text-ink-faint">被擋下</p>
                </div>
                <div className="rounded-lg border border-line bg-surface px-4 py-3 text-center shadow-sm">
                  <p className={`font-numeric text-2xl font-bold ${s.withWarnings > 0 ? "text-warn" : "text-ink"}`}>{s.withWarnings}</p>
                  <p className="mt-0.5 text-2xs text-ink-faint">有提醒</p>
                </div>
              </div>

              {/* 各表單筆數 */}
              <div className="overflow-hidden rounded-lg border border-line">
                {preview.sheets.map((sheet) => (
                  <div key={sheet.sheetName} className="flex flex-col gap-1 border-b border-line px-4 py-3 last:border-0 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-ink">{sheet.sheetName}</p>
                      <p className="text-2xs text-ink-faint">→ {FORM_LABELS[sheet.form] ?? sheet.form}</p>
                    </div>
                    <p className="shrink-0 font-numeric text-2xs text-ink-muted">
                      讀到 {sheet.total} 列 ／ 跳過 {sheet.skipped} 列
                    </p>
                  </div>
                ))}
              </div>

              {/* 跳過原因 */}
              {Object.keys(s.skippedByReason).length > 0 && (
                <div className="rounded-lg border border-line bg-surface-inset px-4 py-3">
                  <p className="mb-1 text-2xs font-semibold text-ink-muted">跳過的列與原因</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-2xs text-ink-faint">
                    {Object.entries(s.skippedByReason).map(([reason, n]) => (
                      <span key={reason}>{reason} {n} 列</span>
                    ))}
                  </div>
                </div>
              )}

              {/* 不在對照表裡的分類值 */}
              {s.unknownValues.length > 0 && (
                <div className="rounded-lg border border-warn-line bg-warn-soft px-4 py-3">
                  <p className="mb-1 flex items-center gap-1.5 text-2xs font-semibold text-warn">
                    <Icon name="alert-circle" size={12} />這些寫法不在對照表裡，相關資料列已被擋下
                  </p>
                  <p className="text-2xs text-warn">{s.unknownValues.join("、")}</p>
                </div>
              )}

              {/* 認不得或讀不到的分頁 */}
              {(preview.unknownSheets.length > 0 || preview.noHeaderSheets.length > 0) && (
                <div className="rounded-lg border border-warn-line bg-warn-soft px-4 py-3 text-2xs text-warn">
                  {preview.unknownSheets.length > 0 && <p>認不得的分頁：{preview.unknownSheets.join("、")}</p>}
                  {preview.noHeaderSheets.length > 0 && <p>找不到欄位標題列：{preview.noHeaderSheets.join("、")}</p>}
                </div>
              )}

              {/* 逐列問題 */}
              {preview.sheets.some((sh) => sh.problems.length > 0) && (
                <details className="rounded-lg border border-line bg-surface-inset px-4 py-3">
                  <summary className="cursor-pointer text-2xs font-semibold text-ink-muted">
                    查看有問題的資料列（對得回 Excel 的列號）
                  </summary>
                  <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                    {preview.sheets.map((sheet) => sheet.problems.map((p) => (
                      <div key={`${sheet.sheetName}-${p.rowNumber}`} className="text-2xs">
                        <p className="font-semibold text-ink">{sheet.sheetName} 第 {p.rowNumber} 列</p>
                        {p.issues.map((iss, i) => (
                          <p key={i} className={iss.severity === "error" ? "text-danger" : "text-warn"}>
                            · {iss.message}
                          </p>
                        ))}
                      </div>
                    )))}
                  </div>
                </details>
              )}

              {/* 已有資料的提醒 */}
              {(preview.existing.hazard + preview.existing.contractor + preview.existing.training) > 0 && (
                <div className="rounded-lg border border-danger-line bg-danger-soft px-4 py-3 text-2xs text-danger">
                  <p className="font-semibold">此廠該年度已有資料</p>
                  <p className="mt-0.5">
                    安衛缺失 {preview.existing.hazard} 筆、承攬違規 {preview.existing.contractor} 筆、
                    教育訓練 {preview.existing.training} 筆。再次匯入會產生重複紀錄，且送出後無法刪除。
                  </p>
                </div>
              )}

              {duplicate && (
                <div className="space-y-3 rounded-lg border border-danger-line bg-danger-soft px-4 py-3">
                  <p className="text-2xs text-danger">{duplicate}</p>
                  <button
                    onClick={() => send("commit", true)}
                    disabled={busy !== ""}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-danger-line bg-surface px-4 text-xs font-semibold text-danger transition hover:bg-danger-soft disabled:opacity-50"
                  >
                    我確定要重複匯入
                  </button>
                </div>
              )}

              <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row">
                <button
                  onClick={reset}
                  className="min-h-11 flex-1 rounded-md border border-line-strong bg-surface-raised text-sm font-semibold text-ink-muted transition hover:bg-surface-inset"
                >
                  取消
                </button>
                <button
                  onClick={() => send("commit")}
                  disabled={busy !== "" || s.ready === 0}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md bg-accent text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy === "commit"
                    ? <><Icon name="refresh" size={15} className="animate-spin" />匯入中…</>
                    : <><Icon name="check" size={15} />確認匯入 {s.ready} 筆</>}
                </button>
              </div>
              <p className="text-2xs text-ink-faint">
                送出後資料即鎖定，只有「缺失改善追蹤」的狀態與完成日期可再修改。
              </p>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

export default function WeeklyReportImportPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-base">
        <div className="animate-pulse text-sm text-ink-faint">載入中…</div>
      </div>
    }>
      <WeeklyReportImportContent />
    </Suspense>
  );
}
