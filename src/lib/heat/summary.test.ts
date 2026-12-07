import { describe, it, expect } from "vitest";
import { summariseByDay } from "@/lib/heat/summary";
import { locationOf, hasHeatData, normaliseAdmin, PLANT_LOCATIONS } from "@/lib/heat/plantLocations";
import type { HeatSlot } from "@/lib/heat/cwa";

const slot = (time: string, index: number, warning: string | null = null): HeatSlot =>
  ({ time, index, warning });

/** 取自屏東縣萬丹鄉 2026-08-17 的實際預報 */
const realDay = [
  slot("2026-08-17 00:00:00", 25),
  slot("2026-08-17 03:00:00", 24),
  slot("2026-08-17 06:00:00", 31),
  slot("2026-08-17 09:00:00", 38, "高危險"),
  slot("2026-08-17 12:00:00", 32, "注意"),
  slot("2026-08-17 15:00:00", 29),
  slot("2026-08-17 18:00:00", 27),
  slot("2026-08-17 21:00:00", 25),
];

describe("summariseByDay", () => {
  it("取當日最高指數與出現時間", () => {
    const [day] = summariseByDay(realDay, 1);
    expect(day.peakIndex).toBe(38);
    expect(day.peakTime).toBe("09:00");
  });

  /** 同一天可能同時出現「注意」與「高危險」，要取最嚴重的那一級 */
  it("取當日最嚴重的警示", () => {
    expect(summariseByDay(realDay, 1)[0].worstWarning).toBe("高危險");
  });

  it("整天無警示時為 null", () => {
    const quiet = [slot("2026-08-15 09:00:00", 27), slot("2026-08-15 12:00:00", 29)];
    expect(summariseByDay(quiet, 1)[0].worstWarning).toBeNull();
  });

  /**
   * 只顯示尖峰時刻會誤導。實測全台 09:00 平均 31.5、12:00 平均 31.3，
   * 兩者幾乎打平；若只寫「最高於 09:00」，現場會以為中午可以作業。
   */
  describe("warningWindow（有警示的時段範圍）", () => {
    it("涵蓋第一個到最後一個有警示的時段", () => {
      const [day] = summariseByDay(realDay, 1);
      expect(day.warningWindow).toEqual({ from: "09:00", to: "12:00" });
    });

    it("尖峰之後仍有警示時，區間要包含到最後", () => {
      const spread = [
        slot("2026-08-17 06:00:00", 30),
        slot("2026-08-17 09:00:00", 38, "高危險"),
        slot("2026-08-17 12:00:00", 36, "危險"),
        slot("2026-08-17 15:00:00", 34, "警戒"),
        slot("2026-08-17 18:00:00", 28),
      ];
      const [day] = summariseByDay(spread, 1);
      expect(day.peakTime).toBe("09:00");
      expect(day.warningWindow).toEqual({ from: "09:00", to: "15:00" });
      expect(day.worstWarning).toBe("高危險");
    });

    it("只有一個時段有警示時，起訖相同", () => {
      const one = [slot("2026-08-17 12:00:00", 33, "注意"), slot("2026-08-17 15:00:00", 29)];
      expect(summariseByDay(one, 1)[0].warningWindow).toEqual({ from: "12:00", to: "12:00" });
    });

    it("整天無警示時為 null", () => {
      const quiet = [slot("2026-08-15 09:00:00", 27), slot("2026-08-15 12:00:00", 29)];
      expect(summariseByDay(quiet, 1)[0].warningWindow).toBeNull();
    });

    it("原始資料亂序時區間仍然正確", () => {
      const shuffled = [
        slot("2026-08-17 15:00:00", 34, "警戒"),
        slot("2026-08-17 09:00:00", 38, "高危險"),
        slot("2026-08-17 12:00:00", 36, "危險"),
      ];
      expect(summariseByDay(shuffled, 1)[0].warningWindow).toEqual({ from: "09:00", to: "15:00" });
    });
  });

  it("預設回傳今天與明天兩天", () => {
    const two = [...realDay, slot("2026-08-18 09:00:00", 33, "注意"), slot("2026-08-19 09:00:00", 30)];
    const out = summariseByDay(two);
    expect(out).toHaveLength(2);
    expect(out[0].date).toBe("2026-08-17");
    expect(out[1].date).toBe("2026-08-18");
  });

  it("日期由早到晚排序，即使原始資料是亂序", () => {
    const shuffled = [
      slot("2026-08-19 09:00:00", 30),
      slot("2026-08-17 09:00:00", 38, "高危險"),
      slot("2026-08-18 09:00:00", 33, "注意"),
    ];
    expect(summariseByDay(shuffled, 3).map((d) => d.date))
      .toEqual(["2026-08-17", "2026-08-18", "2026-08-19"]);
  });

  /**
   * 危險以上才跳明顯警示。若「注意」就跳，七月真正危險時沒有人會看。
   */
  describe("needsAttention", () => {
    it.each([
      ["注意", false],
      ["警戒", false],
      ["危險", true],
      ["高危險", true],
    ])("警示 %s → %s", (warning, expected) => {
      const day = summariseByDay([slot("2026-08-17 12:00:00", 35, warning as string)], 1)[0];
      expect(day.needsAttention).toBe(expected);
    });

    it("無警示不跳", () => {
      expect(summariseByDay([slot("2026-08-17 12:00:00", 28)], 1)[0].needsAttention).toBe(false);
    });
  });

  it("每一級都帶有具體的因應作為，不只給顏色", () => {
    for (const w of ["注意", "警戒", "危險", "高危險"]) {
      const day = summariseByDay([slot("2026-08-17 12:00:00", 35, w)], 1)[0];
      expect(day.action).toBeTruthy();
    }
    expect(summariseByDay([slot("2026-08-17 12:00:00", 36, "危險")], 1)[0].action).toContain("避開高溫時段");
    expect(summariseByDay([slot("2026-08-17 12:00:00", 39, "高危險")], 1)[0].action).toContain("避免戶外作業");
  });

  it("危險以上才用危險色", () => {
    const tone = (w: string) => summariseByDay([slot("2026-08-17 12:00:00", 35, w)], 1)[0].tone;
    expect(tone("注意")).toBe("ok");
    expect(tone("警戒")).toBe("warn");
    expect(tone("危險")).toBe("danger");
    expect(tone("高危險")).toBe("danger");
  });
});

describe("廠區所在地對照", () => {
  it("29 個台灣廠都有設定", () => {
    expect(Object.keys(PLANT_LOCATIONS)).toHaveLength(29);
  });

  it("大陸區廠區查不到，畫面不顯示熱危害", () => {
    expect(locationOf("貴港廠")).toBeNull();
    expect(hasHeatData("貴港廠")).toBe(false);
  });

  it("和平水泥廠對到花蓮縣秀林鄉", () => {
    expect(locationOf("和平水泥廠")).toEqual({ county: "花蓮縣", town: "秀林鄉" });
  });

  /**
   * 氣象署用「臺」，公司內部多寫「台」。差這一個字會讓整個廠對不到資料，
   * 而且不會有錯誤訊息，只會安靜地不顯示。
   */
  it("台與臺視為相同", () => {
    expect(normaliseAdmin("台北市")).toBe(normaliseAdmin("臺北市"));
    expect(normaliseAdmin("台中市 ")).toBe("臺中市");
  });

  it("縣市一律存成氣象署的寫法", () => {
    for (const loc of Object.values(PLANT_LOCATIONS)) {
      expect(loc.county).toBe(normaliseAdmin(loc.county));
    }
  });
});
