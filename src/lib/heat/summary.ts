/**
 * 把逐三小時的預報整理成「今天」「明天」兩張卡要用的摘要。
 *
 * 為什麼要有明天：早上八點才知道今天會到危險等級，人已經到現場了，
 * 能做的有限。前一天下午就知道明天危險，才來得及調整排班。
 */

import type { HeatSlot, TownForecast } from "./cwa";

/** 氣象署警示由輕到重。用來取一天之中最嚴重的那一級 */
const SEVERITY = ["注意", "警戒", "危險", "高危險"] as const;
export type Warning = (typeof SEVERITY)[number];

export interface DaySummary {
  /** yyyy-MM-dd */
  date: string;
  /** 當日最高熱傷害指數（WBGT） */
  peakIndex: number;
  /** 出現最高值的時間（HH:mm） */
  peakTime: string;
  /**
   * 有警示的時段範圍（HH:mm）。整天無警示時為 null。
   *
   * 只顯示尖峰時刻會誤導：實測 09:00 與 12:00 的平均指數只差 0.2
   * （31.5 對 31.3），若只寫「最高於 09:00」，現場可能以為中午可以作業。
   * 要讓人看到的是「哪一段時間不能做」。
   */
  warningWindow: { from: string; to: string } | null;
  /** 當日最嚴重的警示，原樣取自氣象署；整天無警示為 null */
  worstWarning: Warning | null;
  /** 需要調整作業安排的等級（危險以上） */
  needsAttention: boolean;
  /** 該採取什麼作為 —— 畫面要顯示行動，不是只有顏色 */
  action: string;
  tone: "neutral" | "ok" | "warn" | "danger";
}

/**
 * 各警示等級對應的因應方式。
 *
 * 措辭參考勞動部《高氣溫作業熱危害預防指引》的風險管理原則精神。
 * **這是建議，不是法規對應表** —— 氣象署的熱傷害警示與職安署附表二的
 * 熱指數分級是兩套不同刻度的指標，不可直接互換。
 */
const GUIDANCE: Record<Warning, { action: string; tone: DaySummary["tone"] }> = {
  "注意":   { action: "提醒戶外作業人員補水與休息，留意身體狀況", tone: "ok" },
  "警戒":   { action: "增加休息頻率與遮蔭，加強人員熱危害認知", tone: "warn" },
  "危險":   { action: "應避開高溫時段作業，並強化防護與現場監看", tone: "danger" },
  "高危險": { action: "應避免戶外作業；必要時須全面防護並加強緊急應變", tone: "danger" },
};

const NO_WARNING = {
  action: "無須特別因應，仍應留意個人身體狀況",
  tone: "neutral" as const,
};

function isWarning(v: string | null): v is Warning {
  return v !== null && (SEVERITY as readonly string[]).includes(v);
}

/** 取兩個警示中較嚴重的那一個 */
function worse(a: Warning | null, b: Warning | null): Warning | null {
  if (a === null) return b;
  if (b === null) return a;
  return SEVERITY.indexOf(a) >= SEVERITY.indexOf(b) ? a : b;
}

/**
 * 依日期彙整。
 *
 * @param slots 逐三小時預報
 * @param days  要取幾天（預設今天與明天兩天）
 */
export function summariseByDay(slots: HeatSlot[], days = 2): DaySummary[] {
  const byDate = new Map<string, HeatSlot[]>();
  for (const s of slots) {
    const date = s.time.slice(0, 10);
    const list = byDate.get(date);
    if (list) list.push(s);
    else byDate.set(date, [s]);
  }

  return [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(0, days)
    .map(([date, daySlots]) => {
      let peak = daySlots[0];
      let worstWarning: Warning | null = null;
      const warned: string[] = [];
      for (const s of daySlots) {
        if (s.index > peak.index) peak = s;
        if (isWarning(s.warning)) {
          worstWarning = worse(worstWarning, s.warning);
          warned.push(s.time.slice(11, 16));
        }
      }
      warned.sort();
      const g = worstWarning ? GUIDANCE[worstWarning] : NO_WARNING;
      return {
        date,
        peakIndex: peak.index,
        peakTime: peak.time.slice(11, 16),
        warningWindow: warned.length ? { from: warned[0], to: warned[warned.length - 1] } : null,
        worstWarning,
        // 危險與高危險才需要真的改變今天的安排。
        // 若「注意」就跳警示，七月真正危險時就沒有人會看了。
        needsAttention: worstWarning === "危險" || worstWarning === "高危險",
        action: g.action,
        tone: g.tone,
      };
    });
}

export interface PlantHeat {
  plantId: string;
  county: string;
  town: string;
  days: DaySummary[];
}

export function summarisePlant(plantId: string, forecast: TownForecast, days = 2): PlantHeat {
  return {
    plantId,
    county: forecast.county,
    town: forecast.town,
    days: summariseByDay(forecast.slots, days),
  };
}
