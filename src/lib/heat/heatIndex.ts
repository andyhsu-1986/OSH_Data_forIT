/**
 * 熱指數與熱危害風險等級。
 *
 * **目前沒有呼叫端。** 系統實際顯示的是中央氣象署的熱傷害指數（WBGT）
 * 與其官方警示（見 `heat/cwa.ts`）—— 一個講得清楚來源的官方數字，
 * 勝過畫面上兩套互相打架的等級。
 *
 * 這支保留下來的理由：職安署《高氣溫作業熱危害預防指引》附表二是
 * 戶外作業的法定框架，若日後需要以該框架呈現（例如稽核要求），
 * 這裡是完整且測試過的實作。**注意兩者刻度不同，數值不可互換。**
 *
 * 依勞動部職安署《高氣溫作業熱危害預防指引》附表一、附表二。
 * 附表一的熱指數對照表即美國國家氣象局（NWS）的 Heat Index 表，
 * 這裡用其 Rothfusz 迴歸式直接計算，避免查表的內插誤差。
 *
 * 分級門檻（附表二）：
 *   未達高溫風險  < 26.7
 *   第一級  26.7 ~ 32.2
 *   第二級  32.2 ~ 40.6
 *   第三級  40.6 ~ 54.4
 *   第四級  54.4 以上
 *
 * 這幾個數字換算成華氏正好是 80 / 90 / 105 / 130，
 * 與 NWS 的 Caution / Extreme Caution / Danger / Extreme Danger 一致。
 */

const toF = (c: number) => (c * 9) / 5 + 32;
const toC = (f: number) => ((f - 32) * 5) / 9;

/**
 * 計算熱指數（回傳攝氏）。
 *
 * @param tempC 氣溫（攝氏）
 * @param rh    相對濕度（百分比，0～100）
 * @returns 熱指數（攝氏）；輸入不合理時回傳 null
 *
 * 回傳 null 而不是 0：氣象資料抓不到時，畫面要顯示「—」，
 * 不可顯示成 0 度而讓人誤以為沒有熱危害。
 */
export function calcHeatIndex(tempC: number, rh: number): number | null {
  if (!Number.isFinite(tempC) || !Number.isFinite(rh)) return null;
  if (rh < 0 || rh > 100) return null;
  // 地表實測範圍之外的值視為資料異常，不硬算
  if (tempC < -50 || tempC > 60) return null;

  const T = toF(tempC);

  // NWS 標準流程：先用簡式，若結果偏低就採用簡式，否則再用迴歸式
  const simple = 0.5 * (T + 61.0 + (T - 68.0) * 1.2 + rh * 0.094);
  if ((simple + T) / 2 < 80) return round1(toC(simple));

  let hi =
    -42.379 +
    2.04901523 * T +
    10.14333127 * rh -
    0.22475541 * T * rh -
    0.00683783 * T * T -
    0.05481717 * rh * rh +
    0.00122874 * T * T * rh +
    0.00085282 * T * rh * rh -
    0.00000199 * T * T * rh * rh;

  // 低濕度修正
  if (rh < 13 && T >= 80 && T <= 112) {
    hi -= ((13 - rh) / 4) * Math.sqrt((17 - Math.abs(T - 95)) / 17);
  }
  // 高濕度修正
  if (rh > 85 && T >= 80 && T <= 87) {
    hi += ((rh - 85) / 10) * ((87 - T) / 5);
  }

  return round1(toC(hi));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

export interface HeatRisk {
  level: HeatLevel;
  /** 畫面上的等級名稱 */
  label: string;
  /**
   * 該等級的風險管理原則（附表二）。
   * 畫面要顯示「該做什麼」而不只是一個顏色 ——
   * 主管需要的是行動，不是色票。
   */
  action: string;
  /** 對應到系統的語意色，第三級以上才是需要立刻處理的紅色 */
  tone: "neutral" | "ok" | "warn" | "danger";
}

const LEVELS: { min: number; risk: HeatRisk }[] = [
  {
    min: 54.4,
    risk: {
      level: 4, label: "第四級", tone: "danger",
      action: "應避免戶外作業；必要時須全面防護並加強緊急應變",
    },
  },
  {
    min: 40.6,
    risk: {
      level: 3, label: "第三級", tone: "danger",
      action: "應避開高溫時段作業，並強化防護與管理措施",
    },
  },
  {
    min: 32.2,
    risk: {
      level: 2, label: "第二級", tone: "warn",
      action: "執行危害預防措施，加強人員危害認知",
    },
  },
  {
    min: 26.7,
    risk: {
      level: 1, label: "第一級", tone: "ok",
      action: "基本熱暴露防護；從事重體力工作者應提高警覺",
    },
  },
];

const BELOW_THRESHOLD: HeatRisk = {
  level: 0, label: "未達高溫風險", tone: "neutral",
  action: "無須特別因應，仍應留意個人身體狀況",
};

/** 依熱指數判定風險等級。傳入 null（無資料）時回傳 null，畫面顯示「—」 */
export function heatRisk(heatIndexC: number | null): HeatRisk | null {
  if (heatIndexC === null || !Number.isFinite(heatIndexC)) return null;
  for (const { min, risk } of LEVELS) {
    if (heatIndexC >= min) return risk;
  }
  return BELOW_THRESHOLD;
}

/**
 * 值得在畫面上「跳出來」的門檻。
 *
 * 第三級起才升級成明顯警示：那是法規開始要求「避開高溫時段作業」的等級，
 * 也就是真的需要改變今天排班的時候。
 * 若第一級就跳警示，七月真正危險時就沒有人會看了。
 */
export function needsAttention(risk: HeatRisk | null): boolean {
  return risk !== null && risk.level >= 3;
}
