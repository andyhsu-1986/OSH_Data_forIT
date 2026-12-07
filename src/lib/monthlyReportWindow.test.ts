import { describe, expect, it } from "vitest";
import {
  CURRENT_MONTH_OPEN_DAY,
  evaluateReportMonthAvailability,
  getDefaultReportMonth,
  getLastSettledMonthKey,
  getMaxSelectableReportMonth,
  getOverdueMonthlyReportTarget,
  shiftMonthKey,
} from "@/lib/monthlyReportWindow";

describe("monthlyReportWindow（人力配置月報填報與催報視窗 — 方案 A）", () => {
  it("每月 25 日起才開放申報當月", () => {
    expect(CURRENT_MONTH_OPEN_DAY).toBe(25);
  });

  describe("getDefaultReportMonth 與 getMaxSelectableReportMonth", () => {
    it("12 月 7 日預設申報上個月 2026-11，最大可選月份為 2026-11", () => {
      const dec7 = new Date("2026-12-07T02:00:00Z"); // 台北 2026-12-07 10:00
      expect(getDefaultReportMonth(dec7)).toBe("2026-11");
      expect(getMaxSelectableReportMonth(dec7)).toBe("2026-11");
    });

    it("1 月 5 日預設申報上個月 2025-12（正確跨年）", () => {
      const jan5 = new Date("2026-01-05T02:00:00Z");
      expect(getDefaultReportMonth(jan5)).toBe("2025-12");
      expect(getMaxSelectableReportMonth(jan5)).toBe("2025-12");
    });

    it("12 月 25 日起開放選取當月 2026-12，但預設仍指向上個月或已結算月份", () => {
      const dec25 = new Date("2026-12-25T02:00:00Z");
      expect(getDefaultReportMonth(dec25)).toBe("2026-11");
      expect(getMaxSelectableReportMonth(dec25)).toBe("2026-12");
    });
  });

  describe("evaluateReportMonthAvailability", () => {
    const dec7 = new Date("2026-12-07T02:00:00Z");
    const dec25 = new Date("2026-12-25T02:00:00Z");

    it("上月與更早月份隨時開放申報", () => {
      expect(evaluateReportMonthAvailability("2026-11", dec7).allowed).toBe(true);
      expect(evaluateReportMonthAvailability("2025-12", dec7).allowed).toBe(true);
    });

    it("25 日前禁止提前送出當月月報，避免工時空白卻被鎖定", () => {
      const res = evaluateReportMonthAvailability("2026-12", dec7);
      expect(res.allowed).toBe(false);
      expect(res.reason).toBe("current_not_open");
      expect(res.message).toContain("25 日");
      expect(res.message).toContain("2026-11");
    });

    it("25 日起允許申報當月月報", () => {
      const res = evaluateReportMonthAvailability("2026-12", dec25);
      expect(res.allowed).toBe(true);
      expect(res.reason).toBe("ok");
    });

    it("永遠禁止提前申報未來月份", () => {
      const res = evaluateReportMonthAvailability("2027-01", dec25);
      expect(res.allowed).toBe(false);
      expect(res.reason).toBe("future");
    });

    it("拒絕不合法月份格式", () => {
      const res = evaluateReportMonthAvailability("2026-13", dec7);
      expect(res.allowed).toBe(false);
      expect(res.reason).toBe("invalid");
    });
  });

  describe("getOverdueMonthlyReportTarget 與 getLastSettledMonthKey（儀表板催報與同期比較基準月）", () => {
    it("當年 12 月查 2026 看板：催報與同期比較基準月皆為已結算的 2026-11（不再月初誤催 2026-12）", () => {
      const dec7 = new Date("2026-12-07T02:00:00Z");
      expect(getOverdueMonthlyReportTarget(2026, dec7)).toBe("2026-11");
      expect(getLastSettledMonthKey(2026, dec7)).toBe("2026-11");
    });

    it("當年 1 月查 2026 看板：當年度尚未有已結算月份，催報目標為 null；同期比較退回 2026-01", () => {
      const jan10 = new Date("2026-01-10T02:00:00Z");
      expect(getOverdueMonthlyReportTarget(2026, jan10)).toBeNull();
      expect(getLastSettledMonthKey(2026, jan10)).toBe("2026-01");
    });

    it("查過去完整年度 2025：催報與基準月為 2025-12", () => {
      const dec7 = new Date("2026-12-07T02:00:00Z");
      expect(getOverdueMonthlyReportTarget(2025, dec7)).toBe("2025-12");
      expect(getLastSettledMonthKey(2025, dec7)).toBe("2025-12");
    });

    it("shiftMonthKey 正確跨年加減月份", () => {
      expect(shiftMonthKey("2026-01", -1)).toBe("2025-12");
      expect(shiftMonthKey("2026-11", -12)).toBe("2025-11");
      expect(shiftMonthKey("2025-12", 1)).toBe("2026-01");
    });
  });
});
