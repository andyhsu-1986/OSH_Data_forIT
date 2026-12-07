"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Icon } from "@/components/ui/Icon";

export const QUEUE_PREFIX = "osh-queue:";

export interface QueuedFormItem<P = Record<string, unknown>> {
  id: string;
  summary: string;
  payload: P;
}

function sanitizeSegment(value: string | null | undefined, fallback: string): string {
  const cleaned = (value ?? "").trim().replace(/[:\s]+/g, "_");
  return cleaned || fallback;
}

/**
 * 產生依「使用者 + 廠區 + 表單」隔離的批次暫存佇列 key。
 */
export function buildQueueStorageKey(
  formKey: string,
  userScope?: string | null,
  plantScope?: string | null
): string {
  const safeUser = sanitizeSegment(userScope, "anon").toLowerCase();
  const safePlant = sanitizeSegment(plantScope, "all");
  const safeForm = sanitizeSegment(formKey, "form");
  return `${QUEUE_PREFIX}${safeUser}:${safePlant}:${safeForm}`;
}

export function generateQueueItemId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function loadQueueItems<P = Record<string, unknown>>(
  storageKey: string
): QueuedFormItem<P>[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueuedFormItem<P> =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof item.id === "string" &&
        typeof item.summary === "string" &&
        Boolean(item.payload) &&
        typeof item.payload === "object"
    );
  } catch {
    return [];
  }
}

export function saveQueueItems<P = Record<string, unknown>>(
  storageKey: string,
  items: QueuedFormItem<P>[]
): void {
  if (typeof window === "undefined") return;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(storageKey);
    } else {
      window.localStorage.setItem(storageKey, JSON.stringify(items));
    }
  } catch {
    // localStorage 無法寫入時靜默略過
  }
}

/**
 * 本機批次暫存佇列 Hook：供表單離線暫存多筆紀錄，再一次逐筆確認送出。
 */
export function useFormQueue<P = Record<string, unknown>>(storageKey: string) {
  const [items, setItems] = useState<QueuedFormItem<P>[]>([]);

  useEffect(() => {
    setItems(loadQueueItems<P>(storageKey));
  }, [storageKey]);

  const enqueue = useCallback(
    (summary: string, payload: P): QueuedFormItem<P> => {
      const nextItem: QueuedFormItem<P> = {
        id: generateQueueItemId(),
        summary,
        payload,
      };
      setItems((prev) => {
        const next = [...prev, nextItem];
        saveQueueItems(storageKey, next);
        return next;
      });
      return nextItem;
    },
    [storageKey]
  );

  const remove = useCallback(
    (id: string) => {
      setItems((prev) => {
        const next = prev.filter((item) => item.id !== id);
        saveQueueItems(storageKey, next);
        return next;
      });
    },
    [storageKey]
  );

  const replaceItems = useCallback(
    (next: QueuedFormItem<P>[]) => {
      setItems(next);
      saveQueueItems(storageKey, next);
    },
    [storageKey]
  );

  return { items, enqueue, remove, replaceItems };
}

export interface DraftQueuePanelProps {
  storageKey: string;
  items: QueuedFormItem[];
  onRemove: (id: string) => void;
  onEdit: (item: QueuedFormItem) => void;
  onSubmitAll: () => void | Promise<void>;
  submitting: boolean;
}

/**
 * 現場多筆巡檢／違規／訓練的本機暫存待送清單。
 * 無項目時完全隱藏；有項目時呈現精簡摘要、編輯／移除與「整批確認送出」按鈕。
 */
export function DraftQueuePanel({
  storageKey,
  items,
  onRemove,
  onEdit,
  onSubmitAll,
  submitting,
}: DraftQueuePanelProps) {
  if (items.length === 0) return null;

  return (
    <section
      aria-label="待送出清單"
      data-queue-key={storageKey}
      className="rounded-lg border border-accent-line bg-surface shadow-sm animate-fadeIn"
    >
      <div className="flex flex-col gap-3 border-b border-line bg-accent-soft px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Icon name="inbox" size={16} className="text-accent" />
          <h4 className="text-sm font-semibold text-ink">
            待送清單
          </h4>
          <span className="inline-flex items-center rounded-full border border-accent-line bg-surface px-2 py-0.5 text-2xs font-semibold text-accent font-numeric">
            {items.length} 筆暫存於本機
          </span>
        </div>

        <button
          type="button"
          onClick={onSubmitAll}
          disabled={submitting}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-fg shadow-sm transition-colors hover:bg-accent-hover disabled:opacity-50"
        >
          <Icon name="upload" size={14} />
          {submitting ? "整批送出中…" : `整批確認送出（${items.length} 筆）`}
        </button>
      </div>

      <ul className="divide-y divide-line">
        {items.map((item, idx) => (
          <li
            key={item.id}
            className="flex flex-col gap-2 px-5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-baseline gap-2.5">
              <span className="shrink-0 text-xs font-semibold text-ink-faint font-numeric">
                #{idx + 1}
              </span>
              <p className="truncate text-xs text-ink" title={item.summary}>
                {item.summary}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => onEdit(item)}
                disabled={submitting}
                className="inline-flex min-h-11 items-center gap-1 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-raised hover:text-ink disabled:opacity-50"
              >
                <Icon name="edit" size={13} />
                編輯
              </button>
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                disabled={submitting}
                className="inline-flex min-h-11 items-center gap-1 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-danger transition-colors hover:border-danger-line hover:bg-danger-soft disabled:opacity-50"
              >
                <Icon name="trash" size={13} />
                移除
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
