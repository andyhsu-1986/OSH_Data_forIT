import { describe, expect, it } from "vitest";
import { buildContainsAnyFilter, buildDateRangeFilter } from "@/lib/report-filters";

describe("buildDateRangeFilter", () => {
  it("日期區間含起始日與結束日，並使用台北午夜", () => {
    expect(buildDateRangeFilter("inspectionDate", "2026-03-05", "2026-03-06")).toEqual({
      inspectionDate: {
        gte: new Date("2026-03-04T16:00:00.000Z"),
        lt: new Date("2026-03-06T16:00:00.000Z"),
      },
    });
  });

  it("空白日期不產生條件", () => {
    expect(buildDateRangeFilter("inspectionDate", null, null)).toEqual({});
  });
});

describe("buildContainsAnyFilter", () => {
  it("可跨人員與部門欄位搜尋", () => {
    expect(buildContainsAnyFilter(" 王小明 ", ["responsiblePerson", "inspectorName"])).toEqual({
      OR: [
        { responsiblePerson: { contains: "王小明", mode: "insensitive" } },
        { inspectorName: { contains: "王小明", mode: "insensitive" } },
      ],
    });
  });
});
