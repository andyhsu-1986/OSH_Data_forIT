"use client";

import React from "react";
import type { FormDraftState } from "@/hooks/useFormDraft";

function fmtTime(d: Date): string {
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * 表單頂部的草稿提示條。
 *
 * 有未送出的草稿時，詢問使用者要不要還原；沒有草稿時，
 * 顯示最後一次自動暫存的時間，讓人知道內容不會平白消失。
 */
export function DraftBanner({ draft }: { draft: FormDraftState }) {
  if (draft.hasDraft) {
    return (
      <div className="mx-6 mt-4 flex flex-col gap-3 rounded-md border border-warn-line bg-warn-soft px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-xs text-warn">
          <p className="font-semibold">偵測到未送出的草稿</p>
          <p className="mt-0.5 text-xs text-warn">
            {draft.savedAt ? `上次自動暫存於 ${fmtTime(draft.savedAt)}` : "上次填寫的內容尚未送出"}
            ，要接續填寫嗎？
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={draft.restoreDraft}
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md bg-accent px-3.5 text-xs font-semibold text-accent-fg transition-colors hover:bg-accent-hover sm:flex-none"
          >
            還原草稿
          </button>
          <button
            type="button"
            onClick={draft.discardDraft}
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md border border-warn-line bg-surface px-3.5 text-xs font-semibold text-warn transition-colors hover:border-warn hover:bg-surface-raised sm:flex-none"
          >
            重新填寫
          </button>
        </div>
      </div>
    );
  }

  if (draft.savedAt) {
    return (
      <p className="mx-6 mt-3 text-2xs text-ink-faint">
        已於 {fmtTime(draft.savedAt)} 自動暫存於本機瀏覽器，關閉頁面不會遺失
      </p>
    );
  }

  return null;
}
