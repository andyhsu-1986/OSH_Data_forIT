/**
 * 中央氣象署「健康氣象-熱傷害指數及警示」（M-A0085-001）。
 *
 * 全台 368 個鄉鎮市區、未來五日逐三小時的綜合溫度熱指數（WBGT）與警示。
 * 一次呼叫回傳全台資料（約 1.5 MB），所以在伺服器端快取，
 * 不可每次開頁面都打一次。
 *
 * **警示等級一律原樣轉達，不自行推導。**
 * 實測發現指數與警示並非單一門檻對應（同樣指數 32，有的標「注意」有的標
 * 「警戒」），氣象署的分級顯然還用了未公開的輸入。既然無法重現，
 * 就不該自己算一套 —— 忠實轉達政府機關的判定，比自作聰明安全。
 */

import { normaliseAdmin, type PlantLocation } from "./plantLocations";

const DATASET = "M-A0085-001";
const ENDPOINT = `https://opendata.cwa.gov.tw/api/v1/rest/datastore/${DATASET}`;

/** 預報一天更新數次，快取一小時足夠，也避免對氣象署造成不必要的負擔 */
const CACHE_TTL_MS = 60 * 60 * 1000;
/** 外部服務逾時。內網若不通外網，要快速失敗而不是讓頁面卡住 */
const FETCH_TIMEOUT_MS = 15_000;

export interface HeatSlot {
  /** 預報時間（yyyy-MM-dd HH:mm:ss，當地時間） */
  time: string;
  /** 綜合溫度熱指數 WBGT */
  index: number;
  /** 氣象署的警示原文：注意／警戒／危險／高危險；無警示為 null */
  warning: string | null;
}

export interface TownForecast {
  county: string;
  town: string;
  slots: HeatSlot[];
}

interface CwaResponse {
  success?: string | boolean;
  records?: {
    Locations?: {
      CountyName: string;
      Location: {
        TownName: string;
        Time: { IssueTime: string; WeatherElements: { HeatInjuryIndex: number; HeatInjuryWarning: string } }[];
      }[];
    }[];
  };
}

let cache: { at: number; byTown: Map<string, TownForecast> } | null = null;
/** 單飛（Single-Flight）快取鎖：避免冷啟動或過期瞬間多個併發請求重複下載 1.5 MB JSON */
let inFlight: Promise<Map<string, TownForecast>> | null = null;

/** 快取鍵一律用正規化後的名稱，避免「台/臺」讓整個廠對不到 */
const keyOf = (county: string, town: string) => `${normaliseAdmin(county)}|${normaliseAdmin(town)}`;

async function fetchAll(): Promise<Map<string, TownForecast>> {
  const key = process.env.CWA_API_KEY;
  if (!key) throw new Error("未設定 CWA_API_KEY，無法取得熱危害預報");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let json: CwaResponse;
  try {
    // 改以 HTTP Authorization 標頭傳遞金鑰，避免金鑰出現在 URL 或反向代理日誌中
    const res = await fetch(ENDPOINT, {
      headers: { Authorization: key },
      signal: controller.signal,
      // Next.js 端自行快取，不需要它的快取層
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`氣象署回應 ${res.status}`);
    json = (await res.json()) as CwaResponse;
  } finally {
    clearTimeout(timer);
  }

  if (!json.records?.Locations?.length) throw new Error("氣象署回應格式不符預期");

  const byTown = new Map<string, TownForecast>();
  for (const county of json.records.Locations) {
    for (const town of county.Location ?? []) {
      const slots: HeatSlot[] = (town.Time ?? [])
        .map((t) => ({
          time: t.IssueTime,
          index: t.WeatherElements?.HeatInjuryIndex,
          warning: t.WeatherElements?.HeatInjuryWarning || null,
        }))
        .filter((s) => Number.isFinite(s.index))
        // 原始資料的時間順序是亂的，一律排好再存
        .sort((a, b) => a.time.localeCompare(b.time));

      byTown.set(keyOf(county.CountyName, town.TownName), {
        county: county.CountyName,
        town: town.TownName,
        slots,
      });
    }
  }
  return byTown;
}

/**
 * 取得某鄉鎮的預報。
 *
 * @returns 查無資料時回傳 null，呼叫端要顯示「—」而不是 0。
 * @throws 取得失敗時往外丟，由 API route 轉成錯誤訊息 ——
 *         抓不到資料要讓使用者知道，不可安靜地顯示成「無熱危害」。
 */
export async function getTownForecast(loc: PlantLocation): Promise<TownForecast | null> {
  if (!cache || Date.now() - cache.at > CACHE_TTL_MS) {
    if (!inFlight) {
      inFlight = fetchAll()
        .then((byTown) => {
          cache = { at: Date.now(), byTown };
          return byTown;
        })
        .finally(() => {
          inFlight = null;
        });
    }
    await inFlight;
  }
  return cache?.byTown.get(keyOf(loc.county, loc.town)) ?? null;
}

/** 測試與維運用：清掉快取 */
export function clearHeatCache() {
  cache = null;
  inFlight = null;
}

/** 快取狀態，供 API 回報資料新鮮度 */
export function cacheAge(): number | null {
  return cache ? Date.now() - cache.at : null;
}
