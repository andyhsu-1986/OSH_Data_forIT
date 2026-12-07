import { describe, it, expect } from "vitest";
import {
  evaluateManHoursAnomaly,
  isDateOutsideISOWeek,
} from "./monthlyHoursCheck";

describe("evaluateManHoursAnomaly", () => {
  it("flags an upward outlier when difference is >= +50% (e.g. extra zero typo)", () => {
    const res = evaluateManHoursAnomaly(150_000, [15_000, 15_200, 15_400]);
    expect(res.isAnomaly).toBe(true);
    expect(res.avg).toBe(15_200);
    expect(res.diffPct).toBe(887);
    expect(res.message).toContain("150,000");
    expect(res.message).toContain("15,200");
    expect(res.message).toContain("+887%");
    expect(res.message).toContain("送出後即鎖定");
  });

  it("flags a downward outlier when difference is <= -50% (e.g. missing zero typo)", () => {
    const res = evaluateManHoursAnomaly(1_500, [15_000, 15_000, 15_000]);
    expect(res.isAnomaly).toBe(true);
    expect(res.avg).toBe(15_000);
    expect(res.diffPct).toBe(-90);
    expect(res.message).toContain("-90%");
  });

  it("flags exactly at the +-50% boundary", () => {
    const high = evaluateManHoursAnomaly(15_000, [10_000]);
    expect(high.isAnomaly).toBe(true);
    expect(high.diffPct).toBe(50);

    const low = evaluateManHoursAnomaly(5_000, [10_000]);
    expect(low.isAnomaly).toBe(true);
    expect(low.diffPct).toBe(-50);
  });

  it("does not flag normal variations below 50%", () => {
    const res = evaluateManHoursAnomaly(16_500, [15_000, 15_200, 15_400]);
    expect(res.isAnomaly).toBe(false);
    expect(res.avg).toBe(15_200);
    expect(res.diffPct).toBe(9);
    expect(res.message).toBeNull();
  });

  it("uses at most the 3 most recent positive finite prior months", () => {
    // Ignores 0, -500, NaN, and ignores the 4th valid value (999_999)
    const res = evaluateManHoursAnomaly(10_000, [0, -500, NaN, 10_000, 10_000, 10_000, 999_999]);
    expect(res.isAnomaly).toBe(false);
    expect(res.avg).toBe(10_000);
    expect(res.diffPct).toBe(0);
    expect(res.message).toBeNull();
  });

  it("returns non-anomaly with nulls when currentHours is missing, zero, or no prior positive months exist", () => {
    expect(evaluateManHoursAnomaly(undefined, [15_000])).toEqual({
      isAnomaly: false,
      avg: null,
      diffPct: null,
      message: null,
    });
    expect(evaluateManHoursAnomaly(null, [15_000])).toEqual({
      isAnomaly: false,
      avg: null,
      diffPct: null,
      message: null,
    });
    expect(evaluateManHoursAnomaly(0, [15_000])).toEqual({
      isAnomaly: false,
      avg: null,
      diffPct: null,
      message: null,
    });
    expect(evaluateManHoursAnomaly(15_000, [])).toEqual({
      isAnomaly: false,
      avg: null,
      diffPct: null,
      message: null,
    });
    expect(evaluateManHoursAnomaly(15_000, [0, -10, Infinity])).toEqual({
      isAnomaly: false,
      avg: null,
      diffPct: null,
      message: null,
    });
  });
});

describe("isDateOutsideISOWeek", () => {
  it("returns false when date falls inside the target ISO week and year", () => {
    // 2026-11-30 is Monday of ISO week 49 of 2026
    expect(isDateOutsideISOWeek("2026-11-30", 2026, 49)).toBe(false);
    // 2026-12-06 is Sunday of ISO week 49 of 2026
    expect(isDateOutsideISOWeek("2026-12-06", 2026, 49)).toBe(false);
  });

  it("returns true when date falls outside the target ISO week", () => {
    // 2026-11-29 is Sunday of ISO week 48 of 2026
    expect(isDateOutsideISOWeek("2026-11-29", 2026, 49)).toBe(true);
    // 2026-12-07 is Monday of ISO week 50 of 2026
    expect(isDateOutsideISOWeek("2026-12-07", 2026, 49)).toBe(true);
  });

  it("returns true when week number matches but year differs", () => {
    expect(isDateOutsideISOWeek("2025-12-01", 2026, 49)).toBe(true);
  });

  it("handles ISO year-boundary dates accurately", () => {
    // 2024-12-30 (Mon) belongs to ISO week 1 of 2025
    expect(isDateOutsideISOWeek("2024-12-30", 2025, 1)).toBe(false);
    expect(isDateOutsideISOWeek("2024-12-30", 2024, 1)).toBe(true);
  });

  it("returns false safely for empty or malformed dates", () => {
    expect(isDateOutsideISOWeek("", 2026, 49)).toBe(false);
    expect(isDateOutsideISOWeek("invalid", 2026, 49)).toBe(false);
    expect(isDateOutsideISOWeek("2026-02-31", 2026, 9)).toBe(false);
  });
});
