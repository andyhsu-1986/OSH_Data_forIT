"use client";

import React, { useState, useId } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { useDialogA11y } from "@/hooks/useDialogA11y";
import { ApiError, fetchApi } from "@/lib/fetchApi";
import { formatPlantFine } from "@/lib/contractorRules";

export type ReportRecordType =
  | "hazard"
  | "contractor"
  | "training"
  | "incident"
  | "personnel";

export interface ReportRecordItem {
  id: string;
  type: ReportRecordType;
  plantId: string;
  createdAt: string;
  summary: string;
  detail: string;
  status?: string;
  targetDate?: string;
  actualDate?: string;
  voidedAt?: string | null;
  voidedBy?: string | null;
  voidReason?: string | null;
  raw: Record<string, unknown>;
}

const TYPE_META: Record<
  ReportRecordType,
  { label: string; icon: IconName; badgeClass: string }
> = {
  hazard: {
    label: "安衛缺失",
    icon: "clipboard",
    badgeClass: "bg-ok-soft text-ok border-ok-line",
  },
  contractor: {
    label: "承攬違規",
    icon: "hardhat",
    badgeClass: "bg-warn-soft text-warn border-warn-line",
  },
  training: {
    label: "教育訓練",
    icon: "graduation",
    badgeClass: "bg-accent-soft text-accent border-accent-line",
  },
  incident: {
    label: "職災通報",
    icon: "siren",
    badgeClass: "bg-danger-soft text-danger border-danger-line",
  },
  personnel: {
    label: "人力配置月報",
    icon: "users",
    badgeClass: "bg-surface-raised text-ink border-line-strong",
  },
};

function fmtDate(val: unknown): string {
  if (!val) return "—";
  const d = new Date(String(val));
  if (Number.isNaN(d.getTime())) return String(val);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
}

function fmtDateTimeFull(val: unknown): string {
  if (!val) return "—";
  const d = new Date(String(val));
  if (Number.isNaN(d.getTime())) return String(val);
  return `${fmtDate(val)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function fmtText(val: unknown): string {
  if (val === null || val === undefined) return "—";
  const s = String(val).trim();
  return s ? s : "—";
}

function fmtNum(val: unknown, suffix = ""): string {
  if (val === null || val === undefined || val === "") return "—";
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val);
  return `${num.toLocaleString("zh-TW")}${suffix}`;
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="space-y-0.5 rounded-md border border-line bg-surface-inset px-3 py-2">
      <dt className="text-2xs font-semibold text-ink-faint">{label}</dt>
      <dd className="break-words text-xs font-medium text-ink">{value}</dd>
    </div>
  );
}

function DetailBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="space-y-1 rounded-md border border-line bg-surface-inset px-3.5 py-2.5">
      <p className="text-2xs font-semibold text-ink-faint">{label}</p>
      <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-ink">
        {fmtText(value)}
      </p>
    </div>
  );
}

interface RecordDetailModalProps {
  record: ReportRecordItem;
  isHeadquarters: boolean;
  onClose: () => void;
  onVoided: (voidedId: string) => void;
}

export function RecordDetailModal({
  record,
  isHeadquarters,
  onClose,
  onVoided,
}: RecordDetailModalProps) {
  const titleId = useId();
  const [voidPanelOpen, setVoidPanelOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [isVoiding, setIsVoiding] = useState(false);
  const [voidError, setVoidError] = useState("");

  const dialogRef = useDialogA11y(onClose, isVoiding);
  const meta = TYPE_META[record.type];
  const r = record.raw;

  const handleConfirmVoid = async () => {
    const trimmed = voidReason.trim();
    if (trimmed.length < 3) {
      setVoidError("請填寫作廢原因（至少 3 個字元）");
      return;
    }
    setVoidError("");
    setIsVoiding(true);
    try {
      await fetchApi<{ success: boolean; error?: string }>("/api/records/void", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          module: record.type,
          id: record.id,
          voidReason: trimmed,
        }),
      });
      onVoided(record.id);
    } catch (err) {
      setVoidError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "標記作廢失敗，請稍後再試"
      );
    } finally {
      setIsVoiding(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/60"
        onClick={isVoiding ? undefined : onClose}
        aria-hidden
      />

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-2xl animate-fadeIn flex-col">
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className="flex max-h-full flex-col overflow-hidden rounded-lg border border-line-strong bg-surface shadow-lg"
        >
          {/* 固定標頭 */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-surface-inset px-5 py-4">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-2xs font-semibold ${meta.badgeClass}`}
                >
                  <Icon name={meta.icon} size={12} />
                  {meta.label}
                </span>
                {record.voidedAt && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-danger-line bg-danger-soft px-2.5 py-0.5 text-2xs font-semibold text-danger">
                    已作廢
                  </span>
                )}
              </div>
              <h3 id={titleId} className="truncate text-base font-bold text-ink">
                {record.plantId} — 紀錄明細
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isVoiding}
              aria-label="關閉視窗"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md text-ink-faint transition hover:bg-surface-raised hover:text-ink disabled:opacity-50"
            >
              <Icon name="close" size={18} />
            </button>
          </div>

          {/* 可捲動內容 */}
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
            {/* 作廢資訊警示卡 */}
            {record.voidedAt && (
              <div className="space-y-1 rounded-md border border-danger-line bg-danger-soft px-4 py-3 text-xs text-danger">
                <p className="flex items-center gap-1.5 font-bold">
                  <Icon name="alert-circle" size={14} />
                  此筆紀錄已標記作廢（統計與報表預設已排除）
                </p>
                <p>
                  作廢時間：{fmtDateTimeFull(record.voidedAt)} · 操作者：
                  {fmtText(record.voidedBy)}
                </p>
                <p className="whitespace-pre-wrap">
                  作廢原因：{fmtText(record.voidReason)}
                </p>
              </div>
            )}

            {/* 各模組完整欄位 */}
            {record.type === "hazard" && (
              <div className="space-y-3">
                <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <DetailRow label="廠區" value={fmtText(r.plantId)} />
                  <DetailRow label="檢查日期" value={fmtDate(r.inspectionDate)} />
                  <DetailRow label="檢查來源" value={fmtText(r.inspectionSource)} />
                  <DetailRow label="檢查機構" value={fmtText(r.inspectingAgency)} />
                  <DetailRow label="檢查人員" value={fmtText(r.inspectorName)} />
                  <DetailRow label="危害類型" value={fmtText(r.hazardType)} />
                  <DetailRow label="危害等級" value={fmtText(r.hazardLevel)} />
                  <DetailRow label="改善狀態" value={fmtText(r.status)} />
                  <DetailRow label="責任部門" value={fmtText(r.responsibleDept)} />
                  <DetailRow label="責任人" value={fmtText(r.responsiblePerson)} />
                  <DetailRow label="預計完成日期" value={fmtDate(r.targetCompletionDate)} />
                  <DetailRow label="實際完成日期" value={fmtDate(r.actualCompletionDate)} />
                </dl>
                <DetailBlock label="缺失／危害描述" value={r.hazardDescription} />
                <DetailBlock label="根本原因" value={r.rootCause} />
                <DetailBlock label="矯正措施" value={r.correctiveAction} />
                <DetailBlock label="預防措施" value={r.preventiveAction} />
              </div>
            )}

            {record.type === "contractor" && (
              <div className="space-y-3">
                <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <DetailRow label="廠區" value={fmtText(r.plantId)} />
                  <DetailRow label="違規日期" value={fmtDate(r.violationDate)} />
                  <DetailRow label="承攬商名稱" value={fmtText(r.contractorName)} />
                  <DetailRow label="違規作業區域" value={fmtText(r.workArea)} />
                  <DetailRow label="處置措施" value={fmtText(r.actionTaken)} />
                  <DetailRow label="罰款金額" value={formatPlantFine(r.fineAmount, record.plantId)} />
                  <DetailRow label="改善完成期限" value={fmtDate(r.improvementDeadline)} />
                </dl>
                <DetailBlock label="違規細節" value={r.violationDetail} />
                <DetailBlock label="改善計畫" value={r.improvementPlan} />
              </div>
            )}

            {record.type === "training" && (
              <div className="space-y-3">
                <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <DetailRow label="廠區" value={fmtText(r.plantId)} />
                  <DetailRow label="訓練日期" value={fmtDate(r.trainingDate)} />
                  <DetailRow label="訓練主題" value={fmtText(r.trainingTopic)} />
                  <DetailRow label="參訓對象" value={fmtText(r.targetAudience)} />
                  <DetailRow label="主辦部門" value={fmtText(r.organizingDept)} />
                  <DetailRow label="講師／訓練機構" value={fmtText(r.trainer)} />
                  <DetailRow label="訓練地點" value={fmtText(r.trainingLocation)} />
                  <DetailRow label="參訓人數" value={fmtNum(r.attendeeCount, " 人")} />
                  <DetailRow label="訓練時數" value={fmtNum(r.durationHours, " hr")} />
                  <DetailRow label="總人時數" value={fmtNum(r.totalManHours, " hr")} />
                </dl>
                <DetailBlock label="訓練內容" value={r.trainingContent} />
              </div>
            )}

            {record.type === "incident" && (
              <div className="space-y-3">
                <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <DetailRow label="廠區" value={fmtText(r.plantId)} />
                  <DetailRow label="事件等級" value={fmtText(r.incidentLevel)} />
                  <DetailRow label="發生日期" value={fmtDate(r.incidentDate)} />
                  <DetailRow label="發生時間" value={fmtText(r.incidentTime)} />
                  <DetailRow label="發生部門" value={fmtText(r.department)} />
                  <DetailRow label="危害類別" value={fmtText(r.hazardCategory)} />
                  <DetailRow label="媒介物" value={fmtText(r.agent)} />
                  <DetailRow label="受傷部位" value={fmtText(r.injuredPart)} />
                  <DetailRow label="失能損失日數" value={fmtNum(r.disabledDays, " 天")} />
                  <DetailRow label="罰款金額" value={formatPlantFine(r.penaltyAmount, record.plantId)} />
                  <DetailRow label="預計對策完成日" value={fmtDate(r.targetDate)} />
                  <DetailRow label="實際完成日" value={fmtDate(r.actualDate)} />
                </dl>
                <DetailBlock label="事故事實描述" value={r.description} />
                <DetailBlock label="根本原因分析" value={r.rootCause} />
                <DetailBlock label="防範對策" value={r.preventiveAction} />
                <DetailBlock label="處罰描述" value={r.penaltyDesc} />
              </div>
            )}

            {record.type === "personnel" && (
              <div className="space-y-3">
                <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <DetailRow label="廠區" value={fmtText(r.plantId)} />
                  <DetailRow label="申報月份" value={fmtText(r.reportMonth)} />
                  <DetailRow label="事業類別" value={fmtText(r.businessCategory)} />
                  <DetailRow
                    label="當月工作總工時"
                    value={fmtNum(r.totalWorkManHours, " hr")}
                  />
                  <DetailRow
                    label="法規應配置人數"
                    value={fmtNum(r.requiredCount, " 人")}
                  />
                  <DetailRow
                    label="實際配置人數"
                    value={fmtNum(r.actualCount, " 人")}
                  />
                </dl>

                <div className="space-y-2 rounded-md border border-line bg-surface-inset p-3.5">
                  <p className="text-2xs font-semibold text-ink-muted">
                    台灣法規職安衛證照人數
                  </p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4">
                    <p className="text-ink-muted">
                      甲業：<span className="font-numeric font-semibold text-ink">{fmtNum(r.certJiaYe)}</span>
                    </p>
                    <p className="text-ink-muted">
                      乙業：<span className="font-numeric font-semibold text-ink">{fmtNum(r.certYiYe)}</span>
                    </p>
                    <p className="text-ink-muted">
                      丙業：<span className="font-numeric font-semibold text-ink">{fmtNum(r.certBingYe)}</span>
                    </p>
                    <p className="text-ink-muted">
                      甲安：<span className="font-numeric font-semibold text-ink">{fmtNum(r.certJiaAn)}</span>
                    </p>
                    <p className="text-ink-muted">
                      甲衛：<span className="font-numeric font-semibold text-ink">{fmtNum(r.certJiaWei)}</span>
                    </p>
                    <p className="text-ink-muted">
                      乙員：<span className="font-numeric font-semibold text-ink">{fmtNum(r.certYiYuan)}</span>
                    </p>
                    <p className="text-ink-muted">
                      護理：<span className="font-numeric font-semibold text-ink">{fmtNum(r.certNurse)}</span>
                    </p>
                    <p className="text-ink-muted">
                      防火：<span className="font-numeric font-semibold text-ink">{fmtNum(r.certFireManager)}</span>
                    </p>
                  </div>
                </div>

                <div className="space-y-2 rounded-md border border-line bg-surface-inset p-3.5">
                  <p className="text-2xs font-semibold text-ink-muted">
                    大陸法規安全生產證照人數
                  </p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-3">
                    <p className="text-ink-muted">
                      高工：<span className="font-numeric font-semibold text-ink">{fmtNum(r.certCnSeniorEngineer)}</span>
                    </p>
                    <p className="text-ink-muted">
                      中工：<span className="font-numeric font-semibold text-ink">{fmtNum(r.certCnMidEngineer)}</span>
                    </p>
                    <p className="text-ink-muted">
                      初工：<span className="font-numeric font-semibold text-ink">{fmtNum(r.certCnJuniorEngineer)}</span>
                    </p>
                    <p className="text-ink-muted">
                      安全 B 證：<span className="font-numeric font-semibold text-ink">{fmtNum(r.certCnSafetyB)}</span>
                    </p>
                    <p className="text-ink-muted">
                      安全 C 證：<span className="font-numeric font-semibold text-ink">{fmtNum(r.certCnSafetyC)}</span>
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* 稽核中繼資料 */}
            <dl className="grid grid-cols-1 gap-2.5 border-t border-line pt-3 sm:grid-cols-3">
              <DetailRow label="提交者" value={fmtText(r.submittedBy)} />
              <DetailRow label="提交時間" value={fmtDateTimeFull(record.createdAt)} />
              <DetailRow
                label="申報週次／紀錄 ID"
                value={
                  <span className="font-numeric">
                    {r.reportYear && r.reportWeek
                      ? `${String(r.reportYear)} W${String(r.reportWeek)} · `
                      : ""}
                    {record.id}
                  </span>
                }
              />
            </dl>

            {/* 標記作廢（HQ 限定） */}
            {isHeadquarters && !record.voidedAt && (
              <div className="rounded-lg border border-danger-line bg-surface">
                <button
                  type="button"
                  onClick={() => {
                    setVoidPanelOpen((open) => !open);
                    setVoidError("");
                  }}
                  aria-expanded={voidPanelOpen}
                  className="flex min-h-11 w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-xs font-semibold text-danger transition hover:bg-danger-soft"
                >
                  <span className="flex items-center gap-1.5">
                    <Icon name="alert-triangle" size={14} />
                    標記作廢（HQ 限定）
                  </span>
                  <Icon
                    name="chevron-down"
                    size={14}
                    className={`transition-transform ${voidPanelOpen ? "rotate-180" : ""}`}
                  />
                </button>

                {voidPanelOpen && (
                  <div className="space-y-3 border-t border-danger-line bg-danger-soft px-4 py-4">
                    <p className="text-2xs leading-relaxed text-ink-muted">
                      作廢不會刪除原紀錄，而是留存作廢軌跡並自所有統計、FR／SR 與預設清單中排除。
                      {record.type === "personnel" &&
                        "人力月報作廢後，該廠區可立即重新補報該月份月報。"}
                    </p>

                    <div className="space-y-1">
                      <label
                        htmlFor="void-reason-input"
                        className="block text-xs font-semibold text-ink"
                      >
                        作廢原因 <span className="text-danger">*</span>
                      </label>
                      <textarea
                        id="void-reason-input"
                        rows={3}
                        maxLength={500}
                        value={voidReason}
                        onChange={(e) => setVoidReason(e.target.value)}
                        placeholder="請填寫作廢原因（至少 3 個字元），例如：重複送出、廠區選錯或數據誤植…"
                        className="w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-faint focus:border-danger focus:outline-none focus:ring-1 focus:ring-danger"
                      />
                    </div>

                    {voidError && (
                      <p className="text-xs font-semibold text-danger">{voidError}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setVoidPanelOpen(false);
                          setVoidReason("");
                          setVoidError("");
                        }}
                        disabled={isVoiding}
                        className="inline-flex min-h-11 items-center rounded-md border border-line-strong bg-surface px-4 text-xs font-semibold text-ink-muted transition hover:bg-surface-raised disabled:opacity-50"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmVoid}
                        disabled={isVoiding || voidReason.trim().length < 3}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-danger px-4 text-xs font-semibold text-danger-fg shadow-sm transition hover:opacity-90 disabled:opacity-50"
                      >
                        {isVoiding ? (
                          <>
                            <Icon name="refresh" size={14} className="animate-spin" />
                            處理中…
                          </>
                        ) : (
                          <>
                            <Icon name="alert-circle" size={14} />
                            確認標記作廢
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 固定底部 */}
          <div className="flex shrink-0 items-center justify-end border-t border-line bg-surface-inset px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isVoiding}
              className="inline-flex min-h-11 items-center rounded-md border border-line-strong bg-surface px-5 text-sm font-semibold text-ink transition hover:bg-surface-raised disabled:opacity-50"
            >
              關閉
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
