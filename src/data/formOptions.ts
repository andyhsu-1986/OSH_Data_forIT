/**
 * src/data/formOptions.ts
 *
 * 表單下拉選單的「本地備援清單」。
 *
 * 正常情況下，選項是由 useSystemDictionary() 從資料庫的 SystemDictionary
 * 取得（總處可在系統中增修）。這裡的清單只在 API 尚未回應或連線失敗時
 * 頂替，避免下拉選單整個空白讓人無法填報。
 *
 * 內容應與 prisma/seed.js 的 DICTIONARIES 保持一致。
 */

export const HAZARD_TYPE_OPTIONS = [
  "墜落 / 滾落",
  "感電危害",
  "機械夾捲 / 切割",
  "化學品洩漏 / 暴露",
  "火災 / 爆炸",
  "侷限空間",
  "倒塌 / 崩塌",
  "交通事故",
  "物體飛落 / 打擊",
  "人員跌倒",
  "其他",
];

export const HAZARD_LEVEL_OPTIONS = [
  "高風險 (重大違規)",
  "中風險 (中度違規)",
  "低風險 (輕微違規)",
];

export const TRAINING_TOPIC_OPTIONS = [
  "一般安全衛生教育訓練",
  "新進員工職安講習",
  "堆高機安全操作",
  "化學品危害通識",
  "侷限空間作業",
  "高架作業防護",
  "承攬商職安宣導",
  "急救人員訓練",
  "消防與緊急應變演練",
  "其他",
];

export const ACTION_TAKEN_OPTIONS = [
  "口頭警告",
  "書面警告",
  "停工改善",
  "罰款",
  "終止承攬合約",
  "其他",
];

/** 教育訓練參訓對象選項（value 對應資料庫存值，label 為介面顯示文字） */
export const TRAINING_AUDIENCE_OPTIONS = [
  { value: "員工", label: "員工" },
  { value: "主管", label: "主管" },
  { value: "承攬商", label: "承攬商人員" },
  { value: "新進員工", label: "新進員工" },
  { value: "全體", label: "全體人員" },
] as const;

export type TrainingAudienceValue = (typeof TRAINING_AUDIENCE_OPTIONS)[number]["value"];

/** 教育訓練表單預設參訓對象（必須存在於 TRAINING_AUDIENCE_OPTIONS 中） */
export const DEFAULT_TRAINING_AUDIENCE: TrainingAudienceValue = "新進員工";

export interface IncidentFieldVisibility {
  showInjuredPart: boolean;
  showDisabledDays: boolean;
}

/**
 * 職災與虛驚表單依事故等級決定條件欄位顯示：
 * - 虛驚：隱藏受傷部位與失能損失日數
 * - 輕傷／死亡：顯示受傷部位，隱藏失能損失日數
 * - 失能：同時顯示受傷部位與失能損失日數（SR 計算依據）
 */
export function getIncidentFieldVisibility(level: string): IncidentFieldVisibility {
  return {
    showInjuredPart: level !== "虛驚",
    showDisabledDays: level === "失能",
  };
}

export const FORM_TABS = ["hazard", "contractor", "training", "incident", "personnel"] as const;
export type FormTab = (typeof FORM_TABS)[number];

/** 解析 /forms?tab=... 參數；兼容舊別名 violation -> contractor，無效值退回 hazard */
export function resolveFormTab(raw: string | null): FormTab {
  if (raw === "violation") return "contractor";
  if (raw && (FORM_TABS as readonly string[]).includes(raw)) {
    return raw as FormTab;
  }
  return "hazard";
}

/** 取得 ISO 8601 週數（週一為一週之始，第 1 週為含該年第一個週四的那一週） */
export function getISOWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}
