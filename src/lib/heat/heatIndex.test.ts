import { describe, it, expect } from "vitest";
import { calcHeatIndex, heatRisk, needsAttention } from "@/lib/heat/heatIndex";

/**
 * 驗證基準：職安署附表一的熱指數對照表即 NWS Heat Index 表，
 * 下列對照值取自該表的已知格點，容許 ±0.6°C（約 1°F）的迴歸誤差。
 */
const near = (actual: number | null, expected: number, tol = 0.6) => {
  expect(actual).not.toBeNull();
  expect(Math.abs((actual as number) - expected)).toBeLessThanOrEqual(tol);
};

describe("calcHeatIndex", () => {
  it("32.2°C / 70% 約為 40.6°C（正好是第三級門檻）", () => {
    // 華氏 90°F / 70% → 105°F，NWS 表上的 Danger 起點
    near(calcHeatIndex(32.2, 70), 40.6);
  });

  it("35°C / 60% 約為 45.1°C", () => {
    // 華氏 95°F / 60% → 迴歸式 113°F（NWS 對照表列 114°F，屬表格四捨五入差異）
    near(calcHeatIndex(35, 60), 45.1);
  });

  it("28°C / 50% 時熱指數略高於氣溫", () => {
    const hi = calcHeatIndex(28, 50);
    expect(hi).not.toBeNull();
    expect(hi as number).toBeGreaterThan(28);
  });

  it("涼爽時熱指數接近氣溫，不會憑空拉高", () => {
    const hi = calcHeatIndex(20, 50);
    near(hi, 20, 2);
  });

  it("同溫度下濕度越高，熱指數越高", () => {
    const dry = calcHeatIndex(33, 40) as number;
    const humid = calcHeatIndex(33, 80) as number;
    expect(humid).toBeGreaterThan(dry);
  });

  it("同濕度下氣溫越高，熱指數越高", () => {
    expect((calcHeatIndex(36, 60) as number)).toBeGreaterThan(calcHeatIndex(30, 60) as number);
  });

  /** 資料抓不到時要顯示「—」，不可顯示 0 度而讓人以為沒有熱危害 */
  describe("資料異常時回傳 null，不可回傳 0", () => {
    it.each([
      ["濕度超過 100", 30, 120],
      ["濕度為負", 30, -5],
      ["氣溫明顯異常", 999, 60],
      ["NaN", NaN, 60],
    ])("%s", (_label, t, rh) => {
      expect(calcHeatIndex(t as number, rh as number)).toBeNull();
    });

    it("回傳的不是 0", () => {
      expect(calcHeatIndex(30, 120)).not.toBe(0);
    });
  });
});

describe("heatRisk（附表二分級）", () => {
  it.each([
    [20, 0, "未達高溫風險"],
    [26.7, 1, "第一級"],
    [30, 1, "第一級"],
    [32.2, 2, "第二級"],
    [38, 2, "第二級"],
    [40.6, 3, "第三級"],
    [50, 3, "第三級"],
    [54.4, 4, "第四級"],
    [60, 4, "第四級"],
  ])("熱指數 %s → 等級 %s", (hi, level, label) => {
    const r = heatRisk(hi as number);
    expect(r?.level).toBe(level);
    expect(r?.label).toBe(label);
  });

  /** 門檻是「以上」，邊界值屬於較高的那一級，寧可高估不可低估 */
  it("邊界值歸入較嚴格的等級", () => {
    expect(heatRisk(40.6)?.level).toBe(3);
    expect(heatRisk(40.59)?.level).toBe(2);
  });

  it("沒有資料時回傳 null", () => {
    expect(heatRisk(null)).toBeNull();
  });

  /** 畫面要顯示該採取的行動，不能只有顏色 */
  it("每一級都帶有法規對應的管理原則", () => {
    for (const hi of [20, 27, 33, 41, 55]) {
      expect(heatRisk(hi)?.action).toBeTruthy();
    }
    expect(heatRisk(41)?.action).toContain("避開高溫時段");
    expect(heatRisk(55)?.action).toContain("避免戶外作業");
  });

  it("第三級以上才用危險色，避免警報疲勞", () => {
    expect(heatRisk(30)?.tone).toBe("ok");
    expect(heatRisk(35)?.tone).toBe("warn");
    expect(heatRisk(45)?.tone).toBe("danger");
  });
});

describe("needsAttention（要不要跳出明顯警示）", () => {
  /**
   * 第三級是法規開始要求「避開高溫時段作業」的等級，也就是真的要改排班的時候。
   * 第一級就跳警示的話，七月真正危險時沒有人會看。
   */
  it("第三級起才需要跳出來", () => {
    expect(needsAttention(heatRisk(30))).toBe(false);
    expect(needsAttention(heatRisk(38))).toBe(false);
    expect(needsAttention(heatRisk(41))).toBe(true);
    expect(needsAttention(heatRisk(55))).toBe(true);
  });

  it("沒有資料時不跳警示", () => {
    expect(needsAttention(null)).toBe(false);
  });
});
