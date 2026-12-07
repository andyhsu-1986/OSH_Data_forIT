"use client";

import { useState, useEffect } from "react";
import {
  HAZARD_TYPE_OPTIONS,
  HAZARD_LEVEL_OPTIONS,
  TRAINING_TOPIC_OPTIONS,
  ACTION_TAKEN_OPTIONS,
} from "@/data/formOptions";

export interface DictionaryItem {
  id: string;
  category: string;
  value: string;
  plantId?: string | null;
  region: string;
}

// ─── 本地 Fallback 選單（DB 無法連線時立即使用）────────────────
const LOCAL_FALLBACK: Record<string, string[]> = {
  HAZARD_TYPE:    HAZARD_TYPE_OPTIONS,
  HAZARD_LEVEL:   HAZARD_LEVEL_OPTIONS,
  TRAINING_TOPIC: TRAINING_TOPIC_OPTIONS,
  ACTION_TAKEN:   ACTION_TAKEN_OPTIONS,
};

// 請求逾時（ms）— 避免無 DB 時等待過長
const FETCH_TIMEOUT_MS = 3000;

export function useSystemDictionary(
  category: string,
  region: string = "台灣",
  plantId?: string
) {
  // 直接用 fallback 作初始值，避免畫面空白
  const [options, setOptions]  = useState<string[]>(LOCAL_FALLBACK[category] ?? []);
  const [loading, setLoading]  = useState<boolean>(false);
  const [error,   setError]    = useState<string | null>(null);

  useEffect(() => {
    if (!category) return;

    let isMounted = true;
    const controller = new AbortController();
    // 3 秒後自動取消請求
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    async function fetchDictionary() {
      setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({ category, region });
        if (plantId) params.append("plantId", plantId);

        const res = await fetch(`/api/system-dictionaries?${params.toString()}`, {
          signal: controller.signal,
        });
        const result = await res.json();

        if (isMounted) {
          if (result.success && Array.isArray(result.data)) {
            const vals = result.data.map((item: DictionaryItem) => item.value);
            // 只有在 API 真的回傳有意義的資料時才覆蓋 fallback
            if (vals.length > 0) setOptions(vals);
          } else {
            setError(result.error ?? "無法取得字典資料");
            // 保留 fallback，不清空
          }
        }
      } catch (err: unknown) {
        if (!isMounted) return;
        const isAbort = err instanceof DOMException && err.name === "AbortError";
        if (!isAbort) {
          setError(err instanceof Error ? err.message : "請求字典資料發生異常");
        }
        // fallback 已在 useState 初始值中，不需要額外 setOptions
      } finally {
        clearTimeout(timer);
        if (isMounted) setLoading(false);
      }
    }

    fetchDictionary();

    return () => {
      isMounted = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [category, region, plantId]);

  return { options, loading, error };
}
