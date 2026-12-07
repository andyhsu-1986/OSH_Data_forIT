import { describe, it, expect } from "vitest";
import {
  aggregateContractorRisk,
  buildWeeklyComplianceMatrix,
  computeMatchedFrSr,
} from "@/lib/dashboardAnalytics";

describe("computeMatchedFrSr（配對工時分母與覆蓋率）", () => {
  it("只將有申報工時的廠納入配對 FR/SR，避免未報工時廠的職災除以他廠分母", () => {
    const res = computeMatchedFrSr(
      [
        { plantId: "和平水泥廠", disablingCount: 1, disabledDays: 20, workManHours: 100_000 },
        { plantId: "蘇澳水泥廠", disablingCount: 2, disabledDays: 40, workManHours: 0 }, // 尚未報工時
      ],
      43
    );
    expect(res.workHoursReportedPlants).toBe(1);
    expect(res.scopedPlantCount).toBe(43);
    expect(res.isPartialWorkHours).toBe(true);
    expect(res.matchedDisablingCount).toBe(1);
    expect(res.matchedFatalityCount).toBe(0);
    expect(res.matchedRateIncidentCount).toBe(1);
    expect(res.matchedFr).toBe(10); // 1 * 1,000,000 / 100,000
    expect(res.matchedSr).toBe(200); // 20 * 1,000,000 / 100,000
  });

  it("死亡事故納入配對 FR 分子（件數+1）與 SR 分子（含法定 6,000 損失日數）", () => {
    const res = computeMatchedFrSr(
      [
        {
          plantId: "和平水泥廠",
          disablingCount: 1,
          fatalityCount: 1,
          disabledDays: 6020,
          workManHours: 1_000_000,
        },
      ],
      1
    );
    expect(res.matchedDisablingCount).toBe(1);
    expect(res.matchedFatalityCount).toBe(1);
    expect(res.matchedRateIncidentCount).toBe(2);
    expect(res.matchedFr).toBe(2);
    expect(res.matchedSr).toBe(6020);
  });

  it("全數廠區均已申報工時時，isPartialWorkHours 為 false 且覆蓋率 100%", () => {
    const res = computeMatchedFrSr(
      [{ plantId: "和平水泥廠", disablingCount: 0, disabledDays: 0, workManHours: 50_000 }],
      1
    );
    expect(res.isPartialWorkHours).toBe(false);
    expect(res.coveragePct).toBe(100);
    expect(res.matchedFr).toBe(0);
  });
});

describe("aggregateContractorRisk（跨廠承攬商歸戶與停權排序）", () => {
  it("自動合併公司後綴與台／臺異體字，並將曾遭停工／終止合約的廠商置頂", () => {
    const list = aggregateContractorRisk([
      { plantId: "和平水泥廠", contractorName: "台明工程有限公司", actionTaken: "口頭警告", fineAmount: null },
      { plantId: "蘇澳水泥廠", contractorName: "臺明工程", actionTaken: "罰款", fineAmount: 5000 },
      { plantId: "花蓮水泥廠", contractorName: "台明工程有限公司", actionTaken: "罰款", fineAmount: 3000 },
      { plantId: "和平水泥廠", contractorName: "宏達營造", actionTaken: "停工改善", fineAmount: 10000 },
    ]);

    expect(list).toHaveLength(2);
    // 宏達營造曾遭停工改善，優先排第一
    expect(list[0].name).toBe("宏達營造");
    expect(list[0].hasSevereAction).toBe(true);
    expect(list[0].totalFine).toBe(10000);

    // 台明工程跨 3 廠歸成同一戶
    expect(list[1].plantCount).toBe(3);
    expect(list[1].violationCount).toBe(3);
    expect(list[1].totalFine).toBe(8000);
    expect(list[1].totalFineTwd).toBe(8000);
    expect(list[1].totalFineRmb).toBe(0);
  });

  it("大陸廠與台灣廠罰款分幣別累計（totalFineTwd / totalFineRmb），並辨識簡體重大處分", () => {
    const list = aggregateContractorRisk([
      { plantId: "貴港廠", contractorName: "華興建築有限责任公司", actionTaken: "罚款", fineAmount: 2000 },
      { plantId: "英德廠", contractorName: "華興建築有限公司", actionTaken: "终止承揽合约", fineAmount: 3000 },
    ]);

    expect(list).toHaveLength(1);
    expect(list[0].plantCount).toBe(2);
    expect(list[0].hasSevereAction).toBe(true);
    expect(list[0].totalFineTwd).toBe(0);
    expect(list[0].totalFineRmb).toBe(5000);
  });
});

describe("buildWeeklyComplianceMatrix（43 廠週報齊全度矩陣）", () => {
  it("正確區分已填明細、零通報簽認與未申報，並把缺報廠排在最前面", () => {
    const m = buildWeeklyComplianceMatrix({
      year: 2026,
      week: 48,
      scopedPlants: ["和平水泥廠", "蘇澳水泥廠", "花蓮水泥廠"],
      submitted: {
        hazard: new Set(["和平水泥廠"]),
        contractor: new Set(["和平水泥廠"]),
        training: new Set(["和平水泥廠"]),
        incident: new Set(),
      },
      confirmed: {
        hazard: new Set(),
        contractor: new Set(["蘇澳水泥廠"]),
        training: new Set(),
        incident: new Set(["和平水泥廠"]),
      },
    });

    expect(m.fullyCompletedPlants).toBe(1);
    expect(m.partialPlants).toBe(1);
    expect(m.unreportedPlants).toBe(1);
    // 未申報（0/4）排第一，部分（1/4）排第二，齊全（4/4）排最後
    expect(m.rows[0].plantId).toBe("花蓮水泥廠");
    expect(m.rows[0].completedCount).toBe(0);
    expect(m.rows[1].plantId).toBe("蘇澳水泥廠");
    expect(m.rows[1].contractor).toBe("zero_confirmed");
    expect(m.rows[2].plantId).toBe("和平水泥廠");
    expect(m.rows[2].incident).toBe("zero_confirmed");
    expect(m.rows[2].completedCount).toBe(4);
  });
});
