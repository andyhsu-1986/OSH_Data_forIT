/**
 * 週報分類值的正規化。
 *
 * 對照表來源：掃描 45 份各廠週報（2025／2026 各廠最新一份）取出所有
 * 實際出現過的分類值，交由使用者逐筆確認對應到系統的標準用詞。
 *
 * 為什麼需要這個：同一個「低風險」在 45 份檔案裡有 9 種寫法，包含簡體
 * 「低风险」、口語「一般」「輕微」，以及兩筆打錯字的「地風險」「底风险」。
 * 直接匯入會讓資料庫同時存在十幾種等級寫法，統計就散了。
 *
 * **對照表裡沒有的值一律回傳 null，絕不猜測。** 未知值會出現在匯入預覽頁
 * 上由使用者處理。猜一個看似合理的值進去，錯了也沒人會發現。
 */

import { HAZARD_TYPE_OPTIONS, HAZARD_LEVEL_OPTIONS } from "@/data/formOptions";

const [LEVEL_HIGH, LEVEL_MEDIUM, LEVEL_LOW] = HAZARD_LEVEL_OPTIONS;

/** 比對前先去掉空白，並把全形括號統一成半形，減少無謂的落差 */
function key(raw: string): string {
  return raw
    .replace(/\s+/g, "")
    .replace(/[（]/g, "(")
    .replace(/[）]/g, ")")
    .trim();
}

function buildMap(spec: Record<string, string[]>): Map<string, string> {
  const m = new Map<string, string>();
  for (const [canonical, variants] of Object.entries(spec)) {
    m.set(key(canonical), canonical);
    for (const v of variants) m.set(key(v), canonical);
  }
  return m;
}

/**
 * 危害等級。
 *
 * 注意對應到的是 `HAZARD_LEVEL_OPTIONS` 的完整字串（「低風險 (輕微違規)」），
 * 不是單字的「低」—— 匯入的值必須與線上表單寫入的值完全一致，
 * 否則資料庫裡會出現兩套寫法，等於製造出新的汙染。
 */
const LEVEL_MAP = buildMap({
  [LEVEL_LOW]: ["低风险", "低風險", "一般", "一般隐患", "一般風險", "一般风险", "輕微", "轻微", "輕度風險", "轻度风险",
    // 以下兩筆是原始檔案的錯字，經確認是「低風險」
    "地風險", "底风险"],
  [LEVEL_MEDIUM]: ["中风险", "中風險", "中等", "中等风险", "中等風險", "中隐患", "中隱患"],
  [LEVEL_HIGH]: ["高风险", "高風險", "顯著風險", "显著风险", "较大隐患", "較大隱患", "较大风险", "較大風險"],
});

/**
 * 危害類別（致害原因）。
 *
 * **目前沒有呼叫端**：職災匯入已移除（週報缺失能損失日數、
 * 「結果」欄分不出輕傷與失能，匯入會讓 FR／SR 系統性偏低）。
 * 這張對照表是使用者逐筆確認過的成果，保留下來，
 * 將來若補上職災資料來源可直接沿用。
 *
 * 原始檔案混用簡繁，且描述的顆粒度不一 —— 有的填致害原因（機械傷害），
 * 有的填傷勢（擦傷、扭傷）。後者無法對應到致害原因，一律歸「其他」。
 */
const CATEGORY_MAP = buildMap({
  "機械夾捲 / 切割": ["机械伤害", "機械傷害", "机械伤害(卷夹)", "機械傷害(捲夾)", "被夾", "被夹", "捲夾", "卷夹"],
  "物體飛落 / 打擊": ["物体打击", "物體打擊", "物体打击(夹伤)", "物體打擊(夾傷)", "被撞"],
  "墜落 / 滾落": ["墜落", "坠落", "跌落"],
  "人員跌倒": ["跌倒"],
  "火災 / 爆炸": ["火災", "火灾", "灼烫", "灼燙", "爆炸"],
  "交通事故": ["车辆侧翻", "車輛側翻"],
  // 傷勢描述，對不到致害原因
  "其他": ["擦伤", "擦傷", "划伤", "劃傷", "扭傷", "扭伤"],
});

/**
 * 未分類的標記。原始檔案有 7 筆等級欄填「/」，代表填報者沒有分類。
 * 不可自行判定成「低風險」—— 那等於替對方做了風險判斷。
 */
const UNCLASSIFIED = new Set(["/", "／", "-", "－", "n/a", "N/A", "無", "无"]);

export type NormalizeResult =
  | { status: "ok"; value: string }
  /** 原始值明確表示「沒有分類」，不是資料缺漏也不是未知寫法 */
  | { status: "unclassified" }
  /** 對照表裡沒有這個寫法，要在預覽頁提示使用者 */
  | { status: "unknown"; raw: string };

function lookup(map: Map<string, string>, raw: string): NormalizeResult {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return { status: "unclassified" };
  if (UNCLASSIFIED.has(trimmed)) return { status: "unclassified" };
  const hit = map.get(key(trimmed));
  return hit ? { status: "ok", value: hit } : { status: "unknown", raw: trimmed };
}

export function normalizeHazardLevel(raw: string): NormalizeResult {
  return lookup(LEVEL_MAP, raw);
}

export function normalizeHazardCategory(raw: string): NormalizeResult {
  return lookup(CATEGORY_MAP, raw);
}

/** 匯入預覽頁要列出所有未知寫法，讓使用者一次看完 */
export function collectUnknown(results: NormalizeResult[]): string[] {
  const seen = new Set<string>();
  for (const r of results) if (r.status === "unknown") seen.add(r.raw);
  return [...seen].sort();
}

/** 系統標準用詞，供匯入預覽頁的下拉選單使用 */
export const CANONICAL = {
  levels: HAZARD_LEVEL_OPTIONS,
  categories: HAZARD_TYPE_OPTIONS,
};
