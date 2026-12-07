import { describe, it, expect } from "vitest";
import {
  mapHazardRow, mapContractorRow, mapTrainingRow,
  extractFine, classifyAction,
} from "@/lib/weekly-report/mapping";
import { mapHeaders } from "@/lib/weekly-report/layout";

/** 欄位順序與名稱取自實際週報的標題列 */
const hazardHeaders = mapHeaders([
  "項次", "檢查日期", "廠域", "區域", "檢查單位", "檢查人", "隱患描述",
  "隱患類型", "隱患等級", "根本原因", "矯正措施(當下改善之方式)",
  "預防措施(未來不再發生之措施)", "負責部門", "負責人", "預計完成日期", "實際完成日期",
]);

const hazardRow = (over: Partial<Record<number, string>> = {}) => {
  const base = ["1", "2026-01-02", "廠區", "1RM1樓", "維修部", "張三", "護欄鬆脫",
    "設備隱患", "低风险", "安裝不牢固", "當場鎖固", "納入月檢表", "維修部", "李四", "2026-01-10", ""];
  return base.map((v, i) => over[i] ?? v);
};

describe("mapHazardRow", () => {
  it("帶括號說明的欄名也對得上", () => {
    // 標題是「矯正措施(當下改善之方式)」，對應欄位是 correctiveAction
    const { record } = mapHazardRow(hazardRow(), hazardHeaders, {});
    expect(record.correctiveAction).toBe("當場鎖固");
    expect(record.preventiveAction).toBe("納入月檢表");
  });

  it("等級照對照表正規化成系統的完整字串", () => {
    const { record } = mapHazardRow(hazardRow(), hazardHeaders, {});
    expect(record.hazardLevel).toBe("低風險 (輕微違規)");
  });

  it("分頁帶來的內部／外部會併進資料", () => {
    const { record } = mapHazardRow(hazardRow(), hazardHeaders, { inspectionSource: "外部" });
    expect(record.inspectionSource).toBe("外部");
  });

  /** 週報沒有「狀態」欄，只能用有沒有填實際完成日期推導 */
  it("有實際完成日期就是已結案", () => {
    const { record } = mapHazardRow(hazardRow({ 15: "2026-01-08" }), hazardHeaders, {});
    expect(record.status).toBe("已結案");
    expect(record.actualCompletionDate).toBeInstanceOf(Date);
  });

  it("沒有實際完成日期就是待改善", () => {
    expect(mapHazardRow(hazardRow(), hazardHeaders, {}).record.status).toBe("待改善");
  });

  it("缺少檢查日期記成 error", () => {
    const { issues } = mapHazardRow(hazardRow({ 1: "" }), hazardHeaders, {});
    expect(issues).toContainEqual({ field: "inspectionDate", message: "缺少檢查日期", severity: "error" });
  });

  it("日期格式怪異時把原文寫進說明，方便回頭查", () => {
    const { issues } = mapHazardRow(hazardRow({ 1: "第三週" }), hazardHeaders, {});
    expect(issues[0].message).toContain("第三週");
  });

  /**
   * 等級是資料庫必填、也是排優先順序的依據。
   * 缺了它的缺失無法判斷該不該立刻處理，所以擋下整列，不塞假值也不留空匯入。
   */
  it("等級不在對照表時擋下該列，並保留原文方便回頭查", () => {
    const { record, issues } = mapHazardRow(hazardRow({ 8: "特級風險" }), hazardHeaders, {});
    expect(record.hazardLevel).toBeNull();
    const blocker = issues.find((i) => i.field === "hazardLevel");
    expect(blocker?.severity).toBe("error");
    expect(blocker?.message).toContain("特級風險");
  });

  it("等級填「/」代表未分類，同樣擋下不猜", () => {
    const { issues } = mapHazardRow(hazardRow({ 8: "/" }), hazardHeaders, {});
    expect(issues.find((i) => i.field === "hazardLevel")?.severity).toBe("error");
  });
});

describe("extractFine（從處置文字抓罰款）", () => {
  it("抓得到常見寫法", () => {
    expect(extractFine("開立罰單2000")).toBe(2000);
    expect(extractFine("罰款5000元")).toBe(5000);
    expect(extractFine("開立罰單 1,000 元")).toBe(1000);
  });

  /**
   * 這是最重要的一條：處置文字常把罰款和訓練時數寫在一起，
   * 只抓第一組數字會把「教育訓練10小時」的 10 當成罰款金額。
   */
  it("只抓罰款附近的數字，不會誤抓後面的時數", () => {
    expect(extractFine("罰款5000元並召集該承攬商實施教育訓練10小時")).toBe(5000);
  });

  it("沒有罰款就回傳 null，不可回傳 0", () => {
    expect(extractFine("現場立即改善。")).toBeNull();
    expect(extractFine("召集承攬商實施教育訓練10小時")).toBeNull();
  });
});

describe("classifyAction（處置方式歸類）", () => {
  it("依關鍵字歸到系統選項", () => {
    expect(classifyAction("開立罰單2000")).toBe("罰款");
    expect(classifyAction("勒令停工改善")).toBe("停工改善");
    expect(classifyAction("終止承攬合約")).toBe("終止承攬合約");
    expect(classifyAction("口頭告誡")).toBe("口頭警告");
  });

  it("認不出來的歸「其他」，不是留空", () => {
    expect(classifyAction("現場立即改善。")).toBe("其他");
  });
});

describe("mapContractorRow", () => {
  const headers = mapHeaders(["項次", "違規日期", "承攬商名稱", "違規情形", "違規處置及改善方式"]);
  const row = ["1", "2026-01-02", "宜林", "未正確配戴安全帽(帽扣)2名", "開立罰單2000"];

  it("處置歸類成選項，原文完整保留在改善計劃", () => {
    const { record } = mapContractorRow(row, headers, {});
    expect(record.actionTaken).toBe("罰款");
    expect(record.fineAmount).toBe(2000);
    // 原文不可遺失：歸類只是為了統計，細節仍要查得到
    expect(record.improvementPlan).toBe("開立罰單2000");
  });

  it("沒有罰款時金額為 null", () => {
    const { record } = mapContractorRow(
      ["1", "2026-01-02", "宜林", "在製程區吸煙", "現場立即改善。"], headers, {});
    expect(record.fineAmount).toBeNull();
    expect(record.actionTaken).toBe("其他");
  });

  it("寫了罰款卻抓不到金額要提醒", () => {
    const { issues } = mapContractorRow(
      ["1", "2026-01-02", "宜林", "違規", "依規定罰款處理"], headers, {});
    expect(issues.some((i) => i.field === "fineAmount")).toBe(true);
  });

  it("缺少承攬商名稱記成 error", () => {
    const { issues } = mapContractorRow(["1", "2026-01-02", "", "違規", "改善"], headers, {});
    expect(issues).toContainEqual({ field: "contractorName", message: "缺少承攬商名稱", severity: "error" });
  });
});

describe("mapTrainingRow", () => {
  const headers = mapHeaders([
    "項次", "訓練日期", "訓練主題", "訓練內容", "主辦部門", "訓練對象",
    "訓練人數", "該堂時數", "訓練人時數",
  ]);
  const row = ["1", "2026-01-05", "法規教育", "設施規則修正", "生安處", "員工", "25", "2", "50"];

  it("總人時數一律重算，不採用檔案裡的值", () => {
    const { record } = mapTrainingRow(row, headers, { targetAudience: "員工" });
    expect(record.totalManHours).toBe(50);
  });

  /** 系統規則是總人時數唯讀、由人數乘時數算出；檔案裡的可能被手改過 */
  it("檔案的總人時數對不上時以計算值為準並提醒", () => {
    const bad = [...row];
    bad[8] = "999";
    const { record, issues } = mapTrainingRow(bad, headers, { targetAudience: "員工" });
    expect(record.totalManHours).toBe(50);
    expect(issues.some((i) => i.field === "totalManHours" && i.message.includes("999"))).toBe(true);
  });

  it("分頁沒標明對象時改用資料列的欄位", () => {
    const { record, issues } = mapTrainingRow(row, headers, {});
    expect(record.targetAudience).toBe("員工");
    expect(issues.filter((i) => i.field === "targetAudience")).toHaveLength(0);
  });

  it("分頁和資料列都判斷不出對象時記成 error", () => {
    const noAudience = [...row];
    noAudience[5] = "";
    const { issues } = mapTrainingRow(noAudience, headers, {});
    expect(issues).toContainEqual({ field: "targetAudience", message: "無法判斷訓練對象（員工／承攬商）", severity: "error" });
  });

  it("人數或時數缺漏記成 error，不可當成 0", () => {
    const noCount = [...row];
    noCount[6] = "";
    const { record, issues } = mapTrainingRow(noCount, headers, { targetAudience: "員工" });
    expect(record.attendeeCount).toBeNull();
    expect(record.totalManHours).toBeNull();
    expect(issues.some((i) => i.field === "attendeeCount" && i.severity === "error")).toBe(true);
  });
});
