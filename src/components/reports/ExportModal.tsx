"use client";

import { Icon, type IconName } from "@/components/ui/Icon";
import React, { useState, useCallback, useId } from "react";
import { useSession } from "next-auth/react";
import { fetchApi } from "@/lib/fetchApi";
import { formatPlantFine } from "@/lib/contractorRules";
import { ALL_PLANTS } from "@/lib/plants";
import { getPlatformYearOptions } from "@/lib/yearOptions";
import { useDialogA11y } from "@/hooks/useDialogA11y";

// ─── 型別 ────────────────────────────────────────────────────────
type Granularity = "日" | "週" | "月" | "季" | "YTD";

interface ModuleSelection {
  hazard:     boolean; // 安衛檢查缺失
  contractor: boolean; // 承攬商違規
  incident:   boolean; // 職災明細
  training:   boolean; // 訓練紀錄
  personnel:  boolean; // 人力月報
}

interface ExportModalProps {
  onClose: () => void;
  /** 目前檢視的廠區；未傳或 "ALL" 代表全公司 */
  plantId?: string;
}

// ─── 輔助：日期格式化 ─────────────────────────────────────────────
function fmtDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

function fmtDisplay(iso: string): string {
  return iso.replace(/-/g, "/");
}

function escapeHtml(unsafe: unknown): string {
  if (unsafe == null) return "";
  return String(unsafe)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// ─── 依粒度自動計算預設區間 ───────────────────────────────────────
function defaultRange(g: Granularity): { start: string; end: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth(); // 0-indexed

  switch (g) {
    case "日":
      return { start: fmtDate(now), end: fmtDate(now) };

    case "週": {
      const dow = now.getDay() === 0 ? 6 : now.getDay() - 1; // Mon=0
      const mon = new Date(now); mon.setDate(now.getDate() - dow);
      const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
      return { start: fmtDate(mon), end: fmtDate(sun) };
    }

    case "月": {
      const first = new Date(y, m, 1);
      const last  = new Date(y, m + 1, 0);
      return { start: fmtDate(first), end: fmtDate(last) };
    }

    case "季": {
      const q = Math.floor(m / 3);
      const qStart = new Date(y, q * 3, 1);
      const qEnd   = new Date(y, q * 3 + 3, 0);
      return { start: fmtDate(qStart), end: fmtDate(qEnd) };
    }

    case "YTD":
      return { start: `${y}-01-01`, end: fmtDate(now) };
  }
}

// ─── HTML 產生器（列印範本）────────────────────────────────────────
function buildPrintHTML(opts: {
  start: string;
  end: string;
  granularity: Granularity;
  modules: ModuleSelection;
  plantLabel: string;
  generatedBy: string;
  data: {
    hazard:     Record<string, unknown>[];
    contractor: Record<string, unknown>[];
    incident:   Record<string, unknown>[];
    training:   Record<string, unknown>[];
    personnel:  Record<string, unknown>[];
  };
}): string {
  const { start, end, granularity, modules, data, plantLabel, generatedBy } = opts;
  const now    = new Date();
  const genTime = `${now.getFullYear()}/${String(now.getMonth()+1).padStart(2,"0")}/${String(now.getDate()).padStart(2,"0")} ${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;

  const css = `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: "Microsoft JhengHei", "Microsoft YaHei", "PingFang TC", "PingFang SC", "Noto Sans TC", "Noto Sans SC", sans-serif; font-size: 11px; color: #1a1a1a; background: #fff; padding: 24px 28px; }
    .header { border-bottom: 2.5px solid #1a1a1a; padding-bottom: 12px; margin-bottom: 18px; }
    .header h1 { font-size: 18px; font-weight: 900; letter-spacing: 2px; }
    .header .meta { margin-top: 6px; color: #444; display: flex; gap: 24px; font-size: 10.5px; }
    .header .meta span b { color: #1a1a1a; }
    .section { margin-bottom: 24px; page-break-inside: avoid; }
    .section-title { font-size: 13px; font-weight: 900; border-left: 4px solid #1a1a1a; padding-left: 8px; margin-bottom: 8px; }
    .section-count { font-weight: 400; color: #555; font-size: 11px; margin-left: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    th { background: #f0f0f0; border: 1px solid #bbb; padding: 5px 8px; font-weight: 700; text-align: left; white-space: nowrap; }
    td { border: 1px solid #ccc; padding: 4px 8px; vertical-align: top; line-height: 1.45; }
    tr:nth-child(even) td { background: #fafafa; }
    .empty { text-align: center; color: #888; padding: 12px; font-style: italic; }
    .footer { border-top: 1px solid #bbb; margin-top: 24px; padding-top: 8px; font-size: 10px; color: #777; display: flex; justify-content: space-between; }
    .badge { display: inline-block; border-radius: 3px; padding: 1px 5px; font-size: 9.5px; font-weight: 700; }
    .badge-danger  { background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
    .badge-warn    { background: #fef9c3; color: #854d0e; border: 1px solid #fde047; }
    .badge-ok      { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
    .badge-info    { background: #dbeafe; color: #1e40af; border: 1px solid #93c5fd; }
    @media print {
      body { padding: 10mm 12mm; }
      .no-print { display: none; }
      @page { margin: 12mm; size: A4; }
    }
  `;

  // 粒度文字
  const granularityLabel: Record<Granularity, string> = {
    "日": "每日報表", "週": "每週報表", "月": "月度報表", "季": "季度報表", "YTD": "年度累計報表",
  };

  // ── 各模組 HTML ────────────────────────────────────────
  let sections = "";
  let sectionIdx = 1;

  // 1. 安衛缺失
  if (modules.hazard) {
    const rows = data.hazard;
    const tableRows = rows.length === 0
      ? `<tr><td colspan="7" class="empty">本區間無紀錄</td></tr>`
      : rows.map(r => `
        <tr>
          <td>${escapeHtml(String(r.inspectionDate ?? "").slice(0, 10))}</td>
          <td>${escapeHtml(r.plantId)}</td>
          <td>${escapeHtml(r.inspectionSource)}</td>
          <td>${escapeHtml(r.hazardType)}</td>
          <td><span class="badge ${String(r.hazardLevel ?? '').startsWith('高') ? 'badge-danger' : String(r.hazardLevel ?? '').startsWith('中') ? 'badge-warn' : 'badge-info'}">${escapeHtml(r.hazardLevel)}</span></td>
          <td>${escapeHtml(r.responsibleDept)}</td>
          <td><span class="badge ${r.status === '已結案' ? 'badge-ok' : r.status === '改善中' ? 'badge-warn' : 'badge-danger'}">${escapeHtml(r.status)}</span></td>
        </tr>`).join("");
    sections += `
      <div class="section">
        <div class="section-title">
          ${sectionIdx++}、安衛檢查缺失紀錄
          <span class="section-count">（共 ${rows.length} 筆）</span>
        </div>
        <table>
          <thead><tr>
            <th>檢查日期</th><th>廠區</th><th>來源</th><th>危害類型</th><th>等級</th><th>責任部門</th><th>狀態</th>
          </tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>`;
  }

  // 2. 承攬商違規
  if (modules.contractor) {
    const rows = data.contractor;
    const tableRows = rows.length === 0
      ? `<tr><td colspan="5" class="empty">本區間無紀錄</td></tr>`
      : rows.map(r => `
        <tr>
          <td>${escapeHtml(String(r.violationDate ?? "").slice(0, 10))}</td>
          <td>${escapeHtml(r.plantId)}</td>
          <td>${escapeHtml(r.contractorName)}</td>
          <td style="max-width:200px">${escapeHtml(String(r.violationDetail ?? "").slice(0, 60))}${String(r.violationDetail ?? "").length > 60 ? "…" : ""}</td>
          <td>${escapeHtml(formatPlantFine(r.fineAmount, String(r.plantId ?? "")))}</td>
        </tr>`).join("");
    sections += `
      <div class="section">
        <div class="section-title">
          ${sectionIdx++}、承攬商違規紀錄
          <span class="section-count">（共 ${rows.length} 筆）</span>
        </div>
        <table>
          <thead><tr>
            <th>違規日期</th><th>廠區</th><th>承攬商</th><th>違規事項</th><th>罰款金額</th>
          </tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>`;
  }

  // 3. 職災明細
  if (modules.incident) {
    const rows = data.incident;
    const tableRows = rows.length === 0
      ? `<tr><td colspan="6" class="empty">本區間無紀錄</td></tr>`
      : rows.map(r => `
        <tr>
          <td>${escapeHtml(String(r.incidentDate ?? "").slice(0, 10))}</td>
          <td>${escapeHtml(r.plantId)}</td>
          <td><span class="badge ${r.incidentLevel === '失能' ? 'badge-danger' : r.incidentLevel === '輕傷' ? 'badge-warn' : 'badge-info'}">${escapeHtml(r.incidentLevel)}</span></td>
          <td>${escapeHtml(r.department)}</td>
          <td>${escapeHtml(r.hazardCategory)}</td>
          <td style="max-width:180px">${escapeHtml(String(r.description ?? "").slice(0, 50))}${String(r.description ?? "").length > 50 ? "…" : ""}</td>
        </tr>`).join("");
    sections += `
      <div class="section">
        <div class="section-title">
          ${sectionIdx++}、職業災害暨虛驚通報明細
          <span class="section-count">（共 ${rows.length} 筆）</span>
        </div>
        <table>
          <thead><tr>
            <th>發生日期</th><th>廠區</th><th>等級</th><th>部門</th><th>危害類別</th><th>事故摘要</th>
          </tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>`;
  }

  // 4. 訓練紀錄
  if (modules.training) {
    const rows = data.training;
    const totalAttendees = rows.reduce((s, r) => s + (Number(r.attendeeCount) || 0), 0);
    const totalHours     = rows.reduce((s, r) => s + (Number(r.totalManHours) || 0), 0);
    const tableRows = rows.length === 0
      ? `<tr><td colspan="6" class="empty">本區間無紀錄</td></tr>`
      : rows.map(r => `
        <tr>
          <td>${escapeHtml(String(r.trainingDate ?? "").slice(0, 10))}</td>
          <td>${escapeHtml(r.plantId)}</td>
          <td>${escapeHtml(r.trainingTopic)}</td>
          <td>${escapeHtml(r.targetAudience)}</td>
          <td style="text-align:right">${escapeHtml(r.attendeeCount ?? 0)}</td>
          <td style="text-align:right">${escapeHtml(Number(r.totalManHours ?? 0).toFixed(1))}</td>
        </tr>`).join("");
    sections += `
      <div class="section">
        <div class="section-title">
          ${sectionIdx++}、教育訓練紀錄
          <span class="section-count">（共 ${rows.length} 場次 · 總參訓 ${totalAttendees} 人次 · 總人時 ${totalHours.toFixed(1)} hr）</span>
        </div>
        <table>
          <thead><tr>
            <th>訓練日期</th><th>廠區</th><th>訓練主題</th><th>對象</th><th style="text-align:right">參訓人數</th><th style="text-align:right">人時數(hr)</th>
          </tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>`;
  }

  // 5. 人力月報
  if (modules.personnel) {
    const rows = data.personnel;
    const tableRows = rows.length === 0
      ? `<tr><td colspan="6" class="empty">本區間無紀錄</td></tr>`
      : rows.map(r => {
          const compliant = Number(r.actualCount) >= Number(r.requiredCount);
          return `
            <tr>
              <td>${escapeHtml(r.reportMonth)}</td>
              <td>${escapeHtml(r.plantId)}</td>
              <td style="text-align:right">${escapeHtml(r.totalWorkManHours ? Number(r.totalWorkManHours).toLocaleString() : "未申報")}</td>
              <td style="text-align:right">${escapeHtml(r.requiredCount ?? 0)}</td>
              <td style="text-align:right">${escapeHtml(r.actualCount ?? 0)}</td>
              <td><span class="badge ${compliant ? "badge-ok" : "badge-danger"}">${compliant ? "達標" : "不足"}</span></td>
            </tr>`;
        }).join("");
    sections += `
      <div class="section">
        <div class="section-title">
          ${sectionIdx++}、職業安全衛生人力月報
          <span class="section-count">（共 ${rows.length} 筆）</span>
        </div>
        <table>
          <thead><tr>
            <th>申報月份</th><th>廠區</th><th style="text-align:right">當月總工時</th><th style="text-align:right">應配置</th><th style="text-align:right">實際配置</th><th>合規狀態</th>
          </tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>`;
  }

  if (!sections) {
    sections = `<p style="color:#888;text-align:center;padding:24px">未選擇任何模組</p>`;
  }

  return `<!DOCTYPE html>
<html lang="zh-TW">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
  <title>職業安全衛生管理報告 ${escapeHtml(fmtDisplay(start))}–${escapeHtml(fmtDisplay(end))}</title>
  <style>${css}</style>
</head>
<body>
  <div class="header">
    <h1>職業安全衛生管理報告</h1>
    <div class="meta">
      <span>報告類型：<b>${escapeHtml(granularityLabel[granularity])}</b></span>
      <span>報告區間：<b>${escapeHtml(fmtDisplay(start))} ～ ${escapeHtml(fmtDisplay(end))}</b></span>
      <span>統計範圍：<b>${escapeHtml(plantLabel)}</b></span>
      <span>產生時間：<b>${escapeHtml(genTime)}</b></span>
      <span>產出人員：<b>${escapeHtml(generatedBy)}</b></span>
    </div>
  </div>

  ${sections}

  <div class="footer">
    <span>內部限閱 ／ 列印時間：${genTime}</span>
    <span>職業安全衛生資訊管理平台</span>
  </div>
</body>
</html>`;
}

// ─── 主元件 ──────────────────────────────────────────────────────
export function ExportModal({ onClose, plantId = "ALL" }: ExportModalProps) {
  const { data: session } = useSession();
  const isHeadquarters = session?.user?.role === "總處管理員";
  const archiveYears = getPlatformYearOptions();

  const [granularity, setGranularity] = useState<Granularity>("月");
  const initialRange = defaultRange("月");
  const [startDate, setStartDate]     = useState(initialRange.start);
  const [endDate, setEndDate]         = useState(initialRange.end);
  const [archiveYear, setArchiveYear] = useState(archiveYears[0]);
  const [modules, setModules]         = useState<ModuleSelection>({
    hazard: true, contractor: true, incident: true, training: true, personnel: true,
  });
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError]         = useState("");
  const titleId = useId();
  const dialogRef = useDialogA11y(onClose, isGenerating);

  // 切換粒度 → 自動填區間
  const handleGranularity = (g: Granularity) => {
    setGranularity(g);
    const r = defaultRange(g);
    setStartDate(r.start);
    setEndDate(r.end);
  };

  const toggleModule = (key: keyof ModuleSelection) => {
    setModules((p) => ({ ...p, [key]: !p[key] }));
  };

  const anyModuleSelected = Object.values(modules).some(Boolean);

  // ── 產生 PDF ──────────────────────────────────────────────────
  const handleGenerate = useCallback(async () => {
    if (!anyModuleSelected) { setGenError("請至少勾選一個項目"); return; }
    setGenError("");
    setIsGenerating(true);

    try {
      // 由後端依日期區間與勾選模組直接查詢，避免把全部歷史紀錄
      // 整包抓回瀏覽器再過濾（資料量大時會非常慢）
      const selected = (Object.keys(modules) as (keyof ModuleSelection)[])
        .filter((k) => modules[k])
        .join(",");

      const params = new URLSearchParams({
        start: startDate,
        end: endDate,
        modules: selected,
      });
      if (plantId && plantId !== "ALL") params.set("plantId", plantId);

      const json = await fetchApi<{
        success: boolean;
        error?: string;
        meta: { generatedBy: string };
        data: {
          hazard: Record<string, unknown>[];
          contractor: Record<string, unknown>[];
          incident: Record<string, unknown>[];
          training: Record<string, unknown>[];
          personnel: Record<string, unknown>[];
        };
      }>(`/api/reports/export?${params.toString()}`);

      if (!json.success) {
        setGenError(json.error ?? "資料查詢失敗，請稍後再試");
        return;
      }

      const html = buildPrintHTML({
        start: startDate,
        end: endDate,
        granularity,
        modules,
        data: json.data,
        plantLabel: plantId && plantId !== "ALL" ? plantId : "全公司（所有可檢視廠區）",
        generatedBy: json.meta?.generatedBy ?? "",
      });

      // 用 Blob URL 開新視窗，避免 document.write()（deprecated）與 CSP 風險
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const blobUrl = URL.createObjectURL(blob);
      const win = window.open(blobUrl, "_blank", "width=900,height=700,scrollbars=yes");
      if (!win) {
        URL.revokeObjectURL(blobUrl);
        setGenError("瀏覽器封鎖了彈出視窗，請允許後再試");
        return;
      }
      win.opener = null;
      // 等視窗載入完成後列印，再釋放 Blob URL
      setTimeout(() => { win.focus(); win.print(); }, 800);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
      onClose();
    } catch (err) {
      setGenError(err instanceof Error && err.message ? err.message : "資料載入失敗，請確認網路連線後重試");
    } finally {
      setIsGenerating(false);
    }
    // plantId 必須列入相依：它同時決定「撈哪一廠的資料」與「PDF 上印的廠別標題」，
    // 漏掉會在切換廠別後沿用舊值，印出標題與內容不同廠的報表
  }, [modules, startDate, endDate, granularity, anyModuleSelected, onClose, plantId]);

  /**
   * 下載 Excel。
   *
   * 與「產生 PDF」用途不同：PDF 是給人看的排版，Excel 是給人再加工的原始資料
   * —— 總處要自己做樞紐分析或交件給主管機關時用。
   * 檔案由後端直接產生，前端只負責觸發下載。
   */
  const handleDownloadExcel = useCallback(() => {
    if (!anyModuleSelected) { setGenError("請至少勾選一個項目"); return; }
    setGenError("");

    const selected = (Object.keys(modules) as (keyof ModuleSelection)[])
      .filter((k) => modules[k])
      .join(",");

    const params = new URLSearchParams({
      start: startDate, end: endDate, modules: selected, format: "xlsx",
    });
    if (plantId && plantId !== "ALL") params.set("plantId", plantId);

    // 交給瀏覽器自己下載，不經過 fetch，避免把整個檔案讀進記憶體。
    // 這裡的網址是「回傳檔案的 API」不是頁面，用 router.push() 會變成想把 xlsx
    // 當頁面渲染而失敗，故此規則在這個情境屬誤報。
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `/api/reports/export?${params.toString()}`;
  }, [modules, startDate, endDate, anyModuleSelected, plantId]);

  const handleDownloadAnnualArchive = useCallback(() => {
    // 年度 43 廠 ZIP 封存檔直接由瀏覽器下載
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `/api/reports/annual-archive?year=${archiveYear}`;
  }, [archiveYear]);

  const GRANULARITIES: Granularity[] = ["日", "週", "月", "季", "YTD"];

  const MODULE_OPTIONS: { key: keyof ModuleSelection; icon: IconName; label: string; desc: string }[] = [
    { key: "hazard",     icon: "clipboard",  label: "安衛檢查缺失", desc: "內部與外部巡檢缺失紀錄" },
    { key: "contractor", icon: "hardhat",    label: "承攬商違規",   desc: "違規紀錄與罰款" },
    { key: "incident",   icon: "siren",      label: "職災明細",     desc: "事故與虛驚通報" },
    { key: "training",   icon: "graduation", label: "訓練紀錄",     desc: "教育訓練出席人時" },
    { key: "personnel",  icon: "users",      label: "人力月報",     desc: "職安人力配置與總工時" },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* 背景遮罩 */}
      <div className="absolute inset-0 bg-black/60" onClick={onClose} aria-hidden />

      {/* Modal。內容比螢幕高時，標題與底部按鈕固定、中間捲動，
          否則在筆電或手機橫放時會上下各被切掉一截，連「取消」都按不到 */}
      <div className="relative z-10 flex max-h-[90vh] w-full max-w-lg animate-fadeIn flex-col">
        <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="flex max-h-full flex-col overflow-hidden rounded-lg border border-line-strong bg-surface shadow-lg">

          {/* 標題 */}
          <div className="flex shrink-0 items-center justify-between border-b border-line bg-surface-inset px-6 py-4">
            <div>
              <h3 id={titleId} className="text-base font-bold text-ink">匯出報表</h3>
              <p className="mt-0.5 text-xs text-ink-muted">選擇區間與項目，下載 Excel 或列印 PDF</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-ink-faint transition hover:bg-surface-raised hover:text-ink"
            >
              <Icon name="close" size={18} />
            </button>
          </div>

          {/* 內容（可捲動） */}
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">

            {/* 時間粒度 */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink-muted">時間粒度</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {GRANULARITIES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => handleGranularity(g)}
                    className={`inline-flex min-h-11 items-center rounded-md px-4 text-xs font-semibold transition-colors ${
                      granularity === g
                        ? "bg-accent text-accent-fg shadow-sm"
                        : "border border-line-strong bg-surface-raised text-ink-muted hover:text-ink"
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            {/* 日期區間 */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink-muted">日期區間</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="export-start-date" className="text-xs text-ink-muted">起始日期</label>
                  <input
                    id="export-start-date"
                    type="date"
                    value={startDate}
                    max={endDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 py-2 text-sm text-ink transition focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="export-end-date" className="text-xs text-ink-muted">結束日期</label>
                  <input
                    id="export-end-date"
                    type="date"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 py-2 text-sm text-ink transition focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                  />
                </div>
              </div>
              <p className="text-2xs text-ink-faint">已選區間：{fmtDisplay(startDate)} ～ {fmtDisplay(endDate)}</p>
            </div>

            {/* 項目選擇 */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-ink-muted">匯出項目</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModules({ hazard: true, contractor: true, incident: true, training: true, personnel: true })}
                    className="inline-flex min-h-11 items-center px-1.5 text-2xs font-medium text-accent transition hover:underline sm:min-h-0"
                  >
                    全選
                  </button>
                  <span className="text-ink-faint">·</span>
                  <button
                    type="button"
                    onClick={() => setModules({ hazard: false, contractor: false, incident: false, training: false, personnel: false })}
                    className="inline-flex min-h-11 items-center px-1.5 text-2xs text-ink-faint transition hover:text-ink hover:underline sm:min-h-0"
                  >
                    清除
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                {MODULE_OPTIONS.map(({ key, icon, label, desc }) => (
                  <label
                    key={key}
                    className={`flex cursor-pointer items-center gap-3 rounded-md border px-4 py-2.5 transition-colors ${
                      modules[key]
                        ? "border-accent-line bg-accent-soft"
                        : "border-line bg-surface-inset hover:border-line-strong"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={modules[key]}
                      onChange={() => toggleModule(key)}
                      className="h-4 w-4 rounded accent-accent"
                    />
                    <Icon name={icon} size={16} className={modules[key] ? "text-accent" : "text-ink-faint"} />
                    <div className="min-w-0">
                      <p className={`text-xs font-semibold ${modules[key] ? "text-ink" : "text-ink-muted"}`}>{label}</p>
                      <p className="text-2xs text-ink-faint">{desc}</p>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* 說明 */}
            <div className="space-y-0.5 rounded-md border border-line bg-surface-inset px-4 py-2.5 text-2xs text-ink-faint">
              <p>· <span className="font-semibold text-ink-muted">產生 PDF</span>：白底列印格式，適合會議與存查</p>
              <p>· <span className="font-semibold text-ink-muted">下載 Excel</span>：完整原始欄位，適合自行分析或交件</p>
              <p>· Excel 中的空白欄位代表該筆未填寫，不等於 0</p>
            </div>

            {/* 年度全廠一鍵封存（ZIP）— 總處限定 */}
            {isHeadquarters && (
              <div className="space-y-3 rounded-lg border border-accent-line bg-accent-soft p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-ink">
                    <Icon name="building" size={15} className="text-accent" />
                    年度 {ALL_PLANTS.length} 廠一鍵封存（ZIP）
                  </p>
                  <span className="rounded-full border border-accent-line bg-surface px-2 py-0.5 text-2xs font-semibold text-accent">
                    總處限定
                  </span>
                </div>
                <p className="text-2xs leading-relaxed text-ink-muted">
                  一次打包 {ALL_PLANTS.length} 廠各一份獨立 Excel（.xlsx）、全集團彙總表與封存筆數檢核表，免除逐廠切換下載。
                </p>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-2">
                    <label htmlFor="annual-archive-year" className="shrink-0 text-xs font-semibold text-ink-muted">
                      封存年度
                    </label>
                    <select
                      id="annual-archive-year"
                      value={archiveYear}
                      onChange={(e) => setArchiveYear(Number(e.target.value))}
                      className="min-h-11 rounded-md border border-line-strong bg-surface px-3 text-xs font-semibold text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                    >
                      {archiveYears.map((y) => (
                        <option key={y} value={y}>{y} 年</option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadAnnualArchive}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md border border-accent bg-surface px-4 text-xs font-semibold text-accent transition hover:bg-accent hover:text-accent-fg"
                  >
                    <Icon name="download" size={14} />
                    下載 {archiveYear} 年度封存 ZIP
                  </button>
                </div>
              </div>
            )}

            {/* 錯誤 */}
            {genError && (
              <div className="rounded-md border border-danger-line bg-danger-soft px-4 py-2 text-xs text-danger">
                {genError}
              </div>
            )}

          </div>

          {/* 底部按鈕：釘在視窗底部，內容再長也按得到 */}
          <div className="flex shrink-0 flex-col gap-3 border-t border-line bg-surface-inset px-6 py-4 sm:flex-row">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-md border border-line-strong bg-surface px-5 text-sm font-semibold text-ink-muted transition hover:bg-surface-raised"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleDownloadExcel}
              disabled={isGenerating || !anyModuleSelected}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md border border-accent-line bg-accent-soft text-sm font-semibold text-accent transition hover:border-accent disabled:opacity-50"
            >
              <Icon name="download" size={15} />下載 Excel
            </button>
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating || !anyModuleSelected}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md bg-accent text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover disabled:opacity-50"
            >
              {isGenerating ? (
                <><Icon name="refresh" size={15} className="animate-spin" />載入資料中…</>
              ) : (
                <><Icon name="report" size={15} />產生 PDF</>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
