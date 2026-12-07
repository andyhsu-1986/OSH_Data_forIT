import { describe, it, expect } from "vitest";
import {
  taipeiAddDays,
  taipeiDateRange,
  taipeiDateStart,
  taipeiMonthKey,
  taipeiTodayStart,
  taipeiTodayYmd,
  taipeiYearOf,
  taipeiYearRange,
} from "@/lib/taipeiTime";

describe("taipeiTime（固定 UTC+8 邊界，不受伺服器時區影響）", () => {
  it("將 YYYY-MM-DD 轉為台北午夜（前一日 16:00:00Z）並擋下無效曆法日期", () => {
    expect(taipeiDateStart("2026-01-01")?.toISOString()).toBe("2025-12-31T16:00:00.000Z");
    expect(taipeiDateStart("2026-03-05")?.toISOString()).toBe("2026-03-04T16:00:00.000Z");
    expect(taipeiDateStart("2026-99-99")).toBeNull();
    expect(taipeiDateStart("2026-02-30")).toBeNull();
    expect(taipeiDateStart("not-a-date")).toBeNull();
  });

  it("涵蓋週報匯入（16:00Z）與表單送出（00:00Z）兩種存法的跨年與跨月首日", () => {
    const range = taipeiDateRange("2026-01-01", "2026-12-31");
    expect(range).not.toBeNull();
    expect(range!.gte.toISOString()).toBe("2025-12-31T16:00:00.000Z");
    expect(range!.lt.toISOString()).toBe("2026-12-31T16:00:00.000Z");

    // 週報匯入的 2026-01-01（2025-12-31T16:00:00Z）與 2026-03-01（2026-02-28T16:00:00Z）
    expect(taipeiYearOf("2025-12-31T16:00:00.000Z")).toBe(2026);
    expect(taipeiMonthKey("2025-12-31T16:00:00.000Z")).toBe("2026-01");
    expect(taipeiMonthKey("2026-02-28T16:00:00.000Z")).toBe("2026-03");
    // 表單送出的 2026-03-01（2026-03-01T00:00:00Z）同樣歸屬 2026-03
    expect(taipeiMonthKey("2026-03-01T00:00:00.000Z")).toBe("2026-03");
  });

  it("台北時間凌晨 01:00（UTC 前一日 17:00）仍正確回傳台北當日日期", () => {
    const utcNow = new Date("2026-11-29T17:00:00.000Z"); // 台北 2026-11-30 01:00
    expect(taipeiTodayYmd(utcNow)).toBe("2026-11-30");
    expect(taipeiTodayStart(utcNow).toISOString()).toBe("2026-11-29T16:00:00.000Z");
    expect(taipeiAddDays(taipeiTodayStart(utcNow), 7).toISOString()).toBe("2026-12-06T16:00:00.000Z");
  });

  it("taipeiYearRange 回傳整年台北邊界", () => {
    const yr = taipeiYearRange(2026);
    expect(yr.gte.toISOString()).toBe("2025-12-31T16:00:00.000Z");
    expect(yr.lt.toISOString()).toBe("2026-12-31T16:00:00.000Z");
  });
});
