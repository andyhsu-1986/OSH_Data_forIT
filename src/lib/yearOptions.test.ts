import { describe, expect, it } from "vitest";
import {
  PLATFORM_START_YEAR,
  getISOWeekYear,
  getPlatformYearOptions,
  getTaipeiISOWeekInfo,
} from "@/lib/yearOptions";

describe("yearOptions（全站年度下拉與跨年 ISO 週次）", () => {
  describe("getPlatformYearOptions", () => {
    it("2026 年僅回傳 2026、2025（由新到舊）", () => {
      expect(PLATFORM_START_YEAR).toBe(2025);
      expect(getPlatformYearOptions(new Date("2026-12-07T02:00:00Z"))).toEqual([2026, 2025]);
    });

    it("2027 年元旦（台北時間）會自動新增 2027 年而免改程式", () => {
      // 2026-12-31T16:30:00Z = 台北時間 2027-01-01 00:30
      expect(getPlatformYearOptions(new Date("2026-12-31T16:30:00Z"))).toEqual([2027, 2026, 2025]);
    });

    it("系統時間早於 2026 時仍至少保留 2026 與 2025", () => {
      expect(getPlatformYearOptions(new Date("2025-06-01T00:00:00Z"))).toEqual([2026, 2025]);
    });
  });

  describe("getISOWeekYear 與 getTaipeiISOWeekInfo", () => {
    it("2025-12-29 屬於 ISO 2026 年第 1 週（跨年週次不可標成 2025 W01）", () => {
      expect(getISOWeekYear(new Date(2025, 11, 29))).toBe(2026);
      // 台北時間 2025-12-29 10:00 = 2025-12-29T02:00:00Z
      expect(getTaipeiISOWeekInfo(new Date("2025-12-29T02:00:00Z"))).toEqual({
        isoYear: 2026,
        isoWeek: 1,
      });
    });

    it("2026-12-31 與 2027-01-01 皆屬於 ISO 2026 年第 53 週", () => {
      expect(getISOWeekYear(new Date(2026, 11, 31))).toBe(2026);
      expect(getISOWeekYear(new Date(2027, 0, 1))).toBe(2026);
      expect(getTaipeiISOWeekInfo(new Date("2026-12-31T17:00:00Z"))).toEqual({
        isoYear: 2026,
        isoWeek: 53,
      });
    });

    it("一般日期正確回傳台北時間 ISO 週年與週次", () => {
      // 台北時間 2026-12-07 09:30（週一，2026 W50）
      expect(getTaipeiISOWeekInfo(new Date("2026-12-07T01:30:00Z"))).toEqual({
        isoYear: 2026,
        isoWeek: 50,
      });
    });
  });
});
