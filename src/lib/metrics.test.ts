import { describe, it, expect } from "vitest";
import {
  FATALITY_LOST_DAYS,
  effectiveIncidentLostDays,
  isDisablingForRate,
  rate,
} from "@/lib/metrics";

/**
 * FR / SR 是主管判斷廠區風險的兩個核心數字。
 * 算錯不會跳出任何錯誤，只會安靜地顯示一個錯的數字，
 * 所以這裡把公式本身與「缺資料」的處理都釘住。
 */
describe("rate（FR / SR 共用算式）", () => {
  describe("依法規公式換算每百萬工時", () => {
    it("FR：2 件失能 ÷ 100 萬工時 = 2", () => {
      expect(rate(2, 1_000_000)).toBe(2);
    });

    it("SR：150 損失日數 ÷ 50 萬工時 = 300", () => {
      expect(rate(150, 500_000)).toBe(300);
    });

    it("工時大於百萬時比率會小於分子", () => {
      // 1 件失能 ÷ 200 萬工時 = 0.5
      expect(rate(1, 2_000_000)).toBe(0.5);
    });

    it("實際規模的數字：3 件 ÷ 1,250,000 工時 = 2.4", () => {
      expect(rate(3, 1_250_000)).toBe(2.4);
    });
  });

  describe("四捨五入到小數點後兩位", () => {
    it("除不盡時取兩位小數", () => {
      // 1 × 1,000,000 ÷ 3,000,000 = 0.3333…
      expect(rate(1, 3_000_000)).toBe(0.33);
    });

    it("第三位小數會進位", () => {
      // 2 × 1,000,000 ÷ 3,000,000 = 0.6666… → 0.67
      expect(rate(2, 3_000_000)).toBe(0.67);
    });

    it("回傳的是數字不是字串（toFixed 前面的 + 不可拿掉）", () => {
      expect(typeof rate(1, 3_000_000)).toBe("number");
    });
  });

  /**
   * 這一段是整支函式最重要的部分。
   * 「未申報工時」與「零災害」在職安上是完全不同的兩件事：
   * 前者代表資料有缺漏，後者代表該廠表現良好。
   * 若把未申報算成 0，主管會把資料缺漏誤判成安全。
   */
  describe("分母無效時回傳 null，絕不可回傳 0", () => {
    it("工時為 0（未申報）回傳 null", () => {
      expect(rate(5, 0)).toBeNull();
    });

    it("工時為負數回傳 null", () => {
      expect(rate(5, -1000)).toBeNull();
    });

    it("工時為 NaN 回傳 null", () => {
      expect(rate(5, NaN)).toBeNull();
    });

    it("未申報工時不會被當成 0 —— 這正是要防的誤判", () => {
      expect(rate(5, 0)).not.toBe(0);
    });
  });

  describe("分子為 0 但工時有效時，要回傳 0 而不是 null", () => {
    it("有申報工時且零失能 = 真正的 0", () => {
      // 這是「該廠今年沒有失能職災」，是有意義的好消息，
      // 必須顯示成 0，不能跟「沒填工時」混為一談。
      expect(rate(0, 1_000_000)).toBe(0);
    });

    it("零失能與未申報工時的回傳值不同", () => {
      expect(rate(0, 1_000_000)).not.toBe(rate(0, 0));
    });
  });

  describe("死亡事故納入 FR / SR 法規定義", () => {
    it("失能與死亡皆計入 FR 分子，虛驚與輕傷不計入", () => {
      expect(isDisablingForRate("失能")).toBe(true);
      expect(isDisablingForRate("死亡")).toBe(true);
      expect(isDisablingForRate("輕傷")).toBe(false);
      expect(isDisablingForRate("虛驚")).toBe(false);
    });

    it("死亡事故法定計列 6,000 損失日數（即使舊紀錄 disabledDays 為 0 或 null）", () => {
      expect(FATALITY_LOST_DAYS).toBe(6000);
      expect(effectiveIncidentLostDays("死亡", 0)).toBe(6000);
      expect(effectiveIncidentLostDays("死亡", null)).toBe(6000);
      expect(effectiveIncidentLostDays("死亡", 6000)).toBe(6000);
      expect(effectiveIncidentLostDays("失能", 14)).toBe(14);
      expect(effectiveIncidentLostDays("輕傷", 10)).toBe(0);
    });
  });
});
