"use client";

import { useEffect, useState } from "react";
import { fetchApi, type ApiResponse } from "@/lib/fetchApi";
import { normalizeSuggestionPlant } from "@/lib/fieldSuggestionsScope";

export interface FieldSuggestions {
  departments: string[];
  responsiblePersons: string[];
  inspectors: string[];
  agents: string[];
  workAreas: string[];
  trainers: string[];
  locations: string[];
}

const EMPTY_SUGGESTIONS: FieldSuggestions = {
  departments: [],
  responsiblePersons: [],
  inspectors: [],
  agents: [],
  workAreas: [],
  trainers: [],
  locations: [],
};

const CACHE_TTL_MS = 5 * 60 * 1000;
const suggestionsCache = new Map<string, { data: FieldSuggestions; expiresAt: number }>();

/** 登出或切換帳號時清除記憶體內的廠區常用快選快取。 */
export function clearFieldSuggestionsCache(): void {
  suggestionsCache.clear();
}

/**
 * 讀取「單一廠區」近期常用欄位建議值（部門、責任人、檢查人員、媒介物、作業區域、講師、訓練地點）。
 *
 * 嚴格各廠切開、不跨廠共用：
 * - 未選定具體單一廠區（空白 / HQ / ALL）時不發送查詢，直接回傳空清單。
 * - 切換廠區時立即排除前一廠的建議值，不殘留他廠資料。
 */
export function useFieldSuggestions(plantId?: string): FieldSuggestions {
  const normalizedPlant = normalizeSuggestionPlant(plantId);

  const [loaded, setLoaded] = useState<{
    plantId: string;
    data: FieldSuggestions;
  } | null>(null);

  useEffect(() => {
    if (!normalizedPlant) return;

    const hit = suggestionsCache.get(normalizedPlant);
    if (hit && hit.expiresAt > Date.now()) {
      return;
    }

    let alive = true;
    const qs = `?plantId=${encodeURIComponent(normalizedPlant)}`;

    fetchApi<ApiResponse<FieldSuggestions>>(`/api/forms/field-suggestions${qs}`)
      .then((res) => {
        if (!alive || !res.success || !res.data) return;
        const normalized: FieldSuggestions = {
          departments: Array.isArray(res.data.departments) ? res.data.departments : [],
          responsiblePersons: Array.isArray(res.data.responsiblePersons) ? res.data.responsiblePersons : [],
          inspectors: Array.isArray(res.data.inspectors) ? res.data.inspectors : [],
          agents: Array.isArray(res.data.agents) ? res.data.agents : [],
          workAreas: Array.isArray(res.data.workAreas) ? res.data.workAreas : [],
          trainers: Array.isArray(res.data.trainers) ? res.data.trainers : [],
          locations: Array.isArray(res.data.locations) ? res.data.locations : [],
        };
        suggestionsCache.set(normalizedPlant, {
          data: normalized,
          expiresAt: Date.now() + CACHE_TTL_MS,
        });
        setLoaded({ plantId: normalizedPlant, data: normalized });
      })
      .catch(() => {
        // 輔助快選功能，失敗時靜默退回手打，不干擾填報
      });

    return () => {
      alive = false;
    };
  }, [normalizedPlant]);

  if (!normalizedPlant) return EMPTY_SUGGESTIONS;
  if (loaded && loaded.plantId === normalizedPlant) return loaded.data;
  const cached = suggestionsCache.get(normalizedPlant);
  if (cached) return cached.data;
  return EMPTY_SUGGESTIONS;
}
