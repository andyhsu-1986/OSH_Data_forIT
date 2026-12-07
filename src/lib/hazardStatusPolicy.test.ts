import { describe, it, expect } from "vitest";
import {
  evaluateClosureQuality,
  hazardProgressSchema,
  hazardReopenSchema,
} from "@/lib/hazardStatusPolicy";

describe("hazardStatusPolicy（結案品質卡控與退回驗證）", () => {
  it("高風險缺失填寫表面宣導或籠統字眼會觸發品質提醒", () => {
    const res1 = evaluateClosureQuality("高風險 (重大違規)", "已加強宣導提醒同仁注意");
    expect(res1.isLowQualityHighRisk).toBe(true);
    expect(res1.warningMessage).toContain("高風險");

    const res2 = evaluateClosureQuality("高風險 (重大違規)", "已完成");
    expect(res2.isLowQualityHighRisk).toBe(true);
  });

  it("高風險缺失填寫具體工程／控制升級作為可順利通過卡控", () => {
    const res = evaluateClosureQuality(
      "高風險 (重大違規)",
      "已加裝安全護欄與連鎖開關，並完成現場試車與點檢確認"
    );
    expect(res.isLowQualityHighRisk).toBe(false);
    expect(res.warningMessage).toBeNull();
  });

  it("高風險缺失填寫仍在規劃／請購／安排中的內容時，給出專屬未完工提醒", () => {
    const res = evaluateClosureQuality(
      "高風險 (重大違規)",
      "电气已提报8月计划，请购检修电源箱加装使用"
    );
    expect(res.isLowQualityHighRisk).toBe(true);
    expect(res.plannedOnly).toBe(true);
    expect(res.warningMessage).toContain("尚未實際完工");
  });

  it("高風險缺失之矯正措施先止血、預防措施含已落實工程防護時可通過卡控", () => {
    const res = evaluateClosureQuality(
      "高風險 (重大違規)",
      "派員清理油污並暫停動火作業",
      "增設固定式防護欄杆並上鎖管制"
    );
    expect(res.isLowQualityHighRisk).toBe(false);
    expect(res.level).toBe("C");
  });

  it("低風險缺失不觸發高風險結案卡控", () => {
    const res = evaluateClosureQuality("低風險 (輕微違規)", "已口頭提醒改善");
    expect(res.isLowQualityHighRisk).toBe(false);
  });

  it("結案狀態強制要求填寫 actualCompletionDate，改善中允許留空", () => {
    expect(
      hazardProgressSchema.safeParse({
        status: "已結案",
        actualCompletionDate: "",
        correctiveAction: "已加裝防護欄杆",
      }).success
    ).toBe(false);

    expect(
      hazardProgressSchema.safeParse({
        status: "已結案",
        actualCompletionDate: "2026-11-30",
        correctiveAction: "已加裝防護欄杆",
      }).success
    ).toBe(true);

    expect(
      hazardProgressSchema.safeParse({
        status: "改善中",
        actualCompletionDate: "",
        correctiveAction: "已請機電課採購防護罩",
      }).success
    ).toBe(true);
  });

  it("退回重改必須提供至少 5 字的理由", () => {
    expect(hazardReopenSchema.safeParse({ action: "reopen", reopenReason: "太短" }).success).toBe(false);
    expect(
      hazardReopenSchema.safeParse({
        action: "reopen",
        reopenReason: "僅口頭宣導未加裝防護欄杆，請重新改善",
      }).success
    ).toBe(true);
  });
});
