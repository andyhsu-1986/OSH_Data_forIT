import { describe, it, expect } from "vitest";
import { contractorKey, isSameContractor } from "@/lib/contractorKey";

/**
 * 承攬商名稱是自由文字，43 個廠各填各的。
 * 這支的責任是讓統計認得出「同一家」，同時**絕不可把兩家不同的公司併在一起** ——
 * 併錯比分開更糟：會把 A 公司的違規記到 B 公司頭上。
 */
describe("contractorKey", () => {
  it("去掉組織型態後綴後視為同一家", () => {
    const names = ["宜林", "宜林營造", "宜林營造有限公司", "宜林營造股份有限公司", "宜林營造(股)"];
    // 「宜林」與「宜林營造」是不同的鍵（前者少了「營造」），這裡分兩組驗
    expect(contractorKey("宜林營造有限公司")).toBe(contractorKey("宜林營造"));
    expect(contractorKey("宜林營造股份有限公司")).toBe(contractorKey("宜林營造"));
    expect(contractorKey("宜林營造(股)")).toBe(contractorKey("宜林營造"));
    expect(names.length).toBe(5);
  });

  it("空白不影響比對", () => {
    expect(contractorKey("宜林 營造")).toBe(contractorKey("宜林營造"));
    expect(contractorKey("宜林　營造")).toBe(contractorKey("宜林營造")); // 全形空白
  });

  it("台與臺視為相同", () => {
    expect(isSameContractor("台泥工程", "臺泥工程")).toBe(true);
  });

  it("全形英數字與半形視為相同", () => {
    expect(isSameContractor("ＡＢＣ工程", "ABC工程")).toBe(true);
    expect(isSameContractor("大同２廠", "大同2廠")).toBe(true);
  });

  it("英文大小寫不影響", () => {
    expect(isSameContractor("ABC Engineering", "abc engineering")).toBe(true);
  });

  it("疊加的後綴要一路去乾淨", () => {
    expect(contractorKey("大眾工程行有限公司")).toBe(contractorKey("大眾"));
  });

  it("括號內的補充說明不影響比對", () => {
    expect(isSameContractor("久允(北區)", "久允")).toBe(true);
  });

  it("大陸常見組織後綴（有限责任公司／集团有限公司／责任公司）正確歸戶", () => {
    expect(isSameContractor("華潤建設有限责任公司", "華潤建設有限公司")).toBe(true);
    expect(isSameContractor("華潤建設有限责任公司", "華潤建設")).toBe(true);
    expect(isSameContractor("中建三局集团有限公司", "中建三局")).toBe(true);
    expect(isSameContractor("海螺工程责任公司", "海螺工程")).toBe(true);
  });

  /** 這是最重要的一組：不同公司絕不可被併在一起 */
  describe("不同公司必須分得開", () => {
    it.each([
      ["宜林營造", "宜林興業"],
      ["久允", "久大"],
      ["光和耐火", "光和工程"],
      ["大同工程", "大通工程"],
    ])("%s 與 %s 不是同一家", (a, b) => {
      expect(isSameContractor(a, b)).toBe(false);
    });

    it("只是後綴不同才算同一家，主體不同就不算", () => {
      expect(isSameContractor("宜林營造", "宜林營造有限公司")).toBe(true);
      expect(isSameContractor("宜林營造", "宜林工程")).toBe(false);
    });
  });

  describe("空值處理", () => {
    it("空字串的鍵是空字串", () => {
      expect(contractorKey("")).toBe("");
      expect(contractorKey("   ")).toBe("");
    });

    /** 空白不該跟任何東西相等，否則所有沒填名稱的紀錄會被併成一家 */
    it("空白與空白不算同一家", () => {
      expect(isSameContractor("", "")).toBe(false);
      expect(isSameContractor("  ", "宜林")).toBe(false);
    });

    it("只有後綴時不會被削成空字串", () => {
      // 「有限公司」本身不是名稱，但也不該變成空鍵去跟別人相等
      expect(contractorKey("有限公司")).not.toBe("");
    });
  });
});
