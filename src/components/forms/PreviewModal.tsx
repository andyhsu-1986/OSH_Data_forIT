"use client";

import { Icon } from "@/components/ui/Icon";
import React, { useId } from "react";
import { useDialogA11y } from "@/hooks/useDialogA11y";

export interface PreviewRow {
  label: string;
  value: React.ReactNode;
  /** 標為重點的欄位（例如事故等級、罰款金額）會highlight顯示 */
  emphasis?: boolean;
}

export interface PreviewSection {
  title: string;
  rows: PreviewRow[];
}

export interface PreviewModalProps {
  title: string;
  sections: PreviewSection[];
  isSubmitting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  confirmLabel?: string;
  /** 送出前的額外警示訊息（例如工時異常提醒） */
  warningBanner?: string | null;
}

function isBlank(v: React.ReactNode): boolean {
  return v === "" || v === null || v === undefined;
}

/**
 * 送出前的預覽確認視窗。
 *
 * 因為紀錄「送出即鎖定」，之後只能在缺失改善追蹤頁更新狀態與完成日，
 * 其餘欄位都改不了，所以在真的寫進資料庫之前讓填報人再確認一次。
 */
export function PreviewModal({
  title,
  sections,
  isSubmitting,
  onConfirm,
  onCancel,
  confirmLabel = "確認送出",
  warningBanner,
}: PreviewModalProps) {
  const titleId = useId();
  const dialogRef = useDialogA11y(onCancel, isSubmitting);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onCancel} aria-hidden />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-line-strong bg-surface shadow-lg animate-fadeIn"
      >
        {/* 標題 */}
        <div className="flex shrink-0 items-center justify-between border-b border-line bg-surface-raised px-6 py-4">
          <div>
            <h3 id={titleId} className="text-base font-bold text-ink">{title}</h3>
            <p className="mt-0.5 text-xs text-ink-faint">請確認以下內容無誤後再送出</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-ink-faint transition-colors hover:bg-surface-inset hover:text-ink"
            aria-label="關閉"
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        {/* 內容 */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {sections.map((section) => (
            <div key={section.title} className="space-y-2">
              <p className="border-l-2 border-accent pl-2.5 text-xs font-semibold text-ink">
                {section.title}
              </p>
              <dl className="overflow-hidden rounded-md border border-line bg-surface-raised">
                {section.rows.map((row, idx) => (
                  <div
                    key={row.label}
                    className={`grid grid-cols-[9rem_1fr] gap-3 min-h-11 items-center px-4 py-2.5 ${
                      idx > 0 ? "border-t border-line" : ""
                    }`}
                  >
                    <dt className="text-xs font-semibold text-ink-faint">{row.label}</dt>
                    <dd
                      className={`break-words text-xs leading-relaxed ${
                        isBlank(row.value)
                          ? "text-ink-faint"
                          : row.emphasis
                          ? "font-semibold text-warn"
                          : "text-ink"
                      }`}
                    >
                      {isBlank(row.value) ? "（未填寫）" : row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}

          {warningBanner && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-warn-line bg-warn-soft px-4 py-3 text-xs leading-relaxed text-warn"
            >
              <Icon name="alert-triangle" size={16} className="mt-0.5 shrink-0" />
              <span className="font-semibold">{warningBanner}</span>
            </div>
          )}

          <div className="rounded-md border border-warn-line bg-warn-soft px-4 py-3 text-xs leading-relaxed text-warn">
            <strong>紀錄送出後即鎖定，無法再修改內容。</strong>
            <br />
            日後僅能在「缺失改善追蹤」頁面更新改善狀態與實際完成日期，其餘欄位皆不可變更。
          </div>
        </div>

        {/* 按鈕 */}
        <div className="flex shrink-0 gap-3 border-t border-line bg-surface-raised px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md border border-line-strong bg-surface py-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-surface-inset hover:text-ink disabled:opacity-50"
          >
            ← 返回修改
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md bg-accent py-2 text-sm font-semibold text-accent-fg shadow-sm transition-colors hover:bg-accent-hover disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                送出中…
              </>
            ) : (
              confirmLabel
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
