"use client";

import { useEffect, useRef, useState, useCallback } from "react";

export const DRAFT_PREFIX = "osh-draft:";
const SAVE_DEBOUNCE_MS = 600;

export interface FormDraftState {
  /** 是否偵測到先前未送出的草稿 */
  hasDraft: boolean;
  /** 草稿最後儲存時間，供畫面顯示「剛剛已暫存」 */
  savedAt: Date | null;
  /** 套用草稿內容到表單 */
  restoreDraft: () => void;
  /** 丟棄草稿（提交成功或使用者選擇不要還原時呼叫） */
  discardDraft: () => void;
}

export interface UseFormDraftOptions<T extends Record<string, unknown>> {
  /** 使用者識別（通常為登入 email），避免共用電腦跨帳號誤讀草稿 */
  userScope?: string | null;
  /** 廠區識別，避免總處切換廠區時混用草稿 */
  plantScope?: string | null;
  /** 表單初始基準值，用來比對是否真的有修改，避免 600ms 幽靈草稿 */
  baseline?: T;
  /** 判斷是否髒資料時要略過的欄位（例如由 session 自動帶入的 plantId） */
  ignoreKeys?: readonly string[];
  /** 鎖定的廠區；還原草稿時絕不覆寫此廠區 */
  lockedPlantId?: string;
}

function sanitizeSegment(value: string | null | undefined, fallback: string): string {
  const cleaned = (value ?? "").trim().replace(/[:\s]+/g, "_");
  return cleaned || fallback;
}

/**
 * 產生依「使用者 + 廠區 + 表單」隔離的 localStorage key，
 * 避免廠區共用電腦上不同帳號或不同廠區的草稿互相覆蓋或外洩。
 */
export function buildDraftStorageKey(
  formKey: string,
  userScope?: string | null,
  plantScope?: string | null
): string {
  const safeUser = sanitizeSegment(userScope, "anon").toLowerCase();
  const safePlant = sanitizeSegment(plantScope, "all");
  const safeForm = sanitizeSegment(formKey, "form");
  return `${DRAFT_PREFIX}${safeUser}:${safePlant}:${safeForm}`;
}

function normalizeComparable(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return Number.isNaN(value) ? "" : String(value);
  if (typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * 比較目前表單值與初始基準值，判斷使用者是否真的有輸入或異動內容。
 * 用於消除「剛打開空表單 600ms 後被系統預設值／自動帶入廠區觸發存檔」的幽靈草稿問題。
 */
export function isFormDataDirty<T extends Record<string, unknown>>(
  current: T,
  baseline: T,
  ignoreKeys?: readonly string[]
): boolean {
  const ignored = new Set(ignoreKeys ?? []);
  const keys = new Set([...Object.keys(baseline), ...Object.keys(current)]);
  for (const key of keys) {
    if (ignored.has(key)) continue;
    if (normalizeComparable(current[key]) !== normalizeComparable(baseline[key])) {
      return true;
    }
  }
  return false;
}

/**
 * 清除此瀏覽器本機所有的表單草稿（osh-draft:*），不影響主題等其他設定。
 */
export function clearAllLocalFormDrafts(): void {
  if (typeof window === "undefined") return;
  try {
    const ls = window.localStorage;
    const keysToRemove: string[] = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k && k.startsWith(DRAFT_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      ls.removeItem(k);
    }
  } catch {
    // localStorage 不可用時靜默略過
  }
}

/**
 * 表單草稿自動暫存。
 *
 * 使用者填到一半不小心關掉分頁、按到上一頁、或電腦當掉時，
 * 內容會留在這台電腦的瀏覽器裡，下次打開同一張表單可以選擇還原。
 *
 * 注意：草稿存在瀏覽器本機（localStorage），依帳號與廠區分開存放，不會上傳到伺服器。
 * 表單成功送出後草稿會自動清除。
 */
export function useFormDraft<T extends Record<string, unknown>>(
  formKey: string,
  formData: T,
  setFormData: (data: T) => void,
  enabled: boolean = true,
  options?: UseFormDraftOptions<T>
): FormDraftState {
  const storageKey = buildDraftStorageKey(
    formKey,
    options?.userScope,
    options?.plantScope
  );
  const lockedPlantId = options?.lockedPlantId;

  const [hasDraft, setHasDraft] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const draftRef = useRef<T | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 初次載入或 storageKey 切換時不要立刻覆寫既有草稿，先讓使用者決定要不要還原
  const initialisedRef = useRef(false);

  // 使用 ref 持有 baseline 與 ignoreKeys，避免物件參考變動造成不必要的重跑
  const baselineRef = useRef<T | undefined>(options?.baseline);
  const ignoreKeysRef = useRef<readonly string[] | undefined>(options?.ignoreKeys);
  useEffect(() => {
    baselineRef.current = options?.baseline;
    ignoreKeysRef.current = options?.ignoreKeys;
  });

  // ── 載入既有草稿 ───────────────────────────────────────────────
  useEffect(() => {
    initialisedRef.current = false;
    draftRef.current = null;
    setHasDraft(false);
    setSavedAt(null);

    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { savedAt: string; data: T };
      if (parsed?.data) {
        // 若提供 baseline，確認草稿本身確實含有效異動，不還原空殼幽靈草稿
        if (
          baselineRef.current &&
          !isFormDataDirty(parsed.data, baselineRef.current, ignoreKeysRef.current)
        ) {
          window.localStorage.removeItem(storageKey);
          return;
        }
        draftRef.current = parsed.data;
        setSavedAt(parsed.savedAt ? new Date(parsed.savedAt) : null);
        setHasDraft(true);
      }
    } catch {
      // 草稿格式毀損就直接忽略，不影響填報
      window.localStorage.removeItem(storageKey);
    }
  }, [storageKey]);

  // ── 內容變動時自動暫存（延遲寫入，避免每敲一個字就寫一次）──────
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    // 跳過第一次 render，避免用空表單蓋掉已存在的草稿
    if (!initialisedRef.current) {
      initialisedRef.current = true;
      return;
    }

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      try {
        if (baselineRef.current) {
          if (!isFormDataDirty(formData, baselineRef.current, ignoreKeysRef.current)) {
            return;
          }
        } else {
          // 舊版相容：沒有 baseline 時，全部欄位都是空的就不存
          const isEmpty = Object.values(formData).every(
            (v) => v === "" || v === null || v === undefined
          );
          if (isEmpty) return;
        }

        const now = new Date();
        window.localStorage.setItem(
          storageKey,
          JSON.stringify({ savedAt: now.toISOString(), data: formData })
        );
        setSavedAt(now);
      } catch {
        // localStorage 滿了或被瀏覽器停用時，靜默略過，不擋填報
      }
    }, SAVE_DEBOUNCE_MS);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [formData, enabled, storageKey]);

  const restoreDraft = useCallback(() => {
    if (draftRef.current) {
      const restored = lockedPlantId
        ? ({ ...draftRef.current, plantId: lockedPlantId } as T)
        : draftRef.current;
      setFormData(restored);
    }
    setHasDraft(false);
  }, [setFormData, lockedPlantId]);

  const discardDraft = useCallback(() => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // 忽略
      }
    }
    draftRef.current = null;
    setHasDraft(false);
    setSavedAt(null);
  }, [storageKey]);

  return { hasDraft, savedAt, restoreDraft, discardDraft };
}
