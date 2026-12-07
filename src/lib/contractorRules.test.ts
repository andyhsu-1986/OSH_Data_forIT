import { describe, it, expect } from "vitest";
import {
  formatPlantFine,
  getPlantCurrency,
  isFineAction,
  isSevereContractorAction,
} from "./contractorRules";

describe("getPlantCurrency & formatPlantFine（兩岸幣別判斷）", () => {
  it("台灣廠區與未選廠區預設使用新台幣 NT$", () => {
    expect(getPlantCurrency("和平水泥廠")).toEqual({
      code: "TWD",
      symbol: "NT$",
      label: "新台幣",
    });
    expect(getPlantCurrency("")).toEqual({
      code: "TWD",
      symbol: "NT$",
      label: "新台幣",
    });
    expect(formatPlantFine(5000, "和平水泥廠")).toBe("NT$ 5,000");
  });

  it("大陸 14 廠區使用人民幣 RMB（含柳州廠）", () => {
    expect(getPlantCurrency("貴港廠")).toEqual({
      code: "RMB",
      symbol: "RMB",
      label: "人民幣",
    });
    expect(getPlantCurrency("柳州廠")).toEqual({
      code: "RMB",
      symbol: "RMB",
      label: "人民幣",
    });
    expect(getPlantCurrency("英德廠")).toEqual({
      code: "RMB",
      symbol: "RMB",
      label: "人民幣",
    });
    expect(formatPlantFine(3000, "貴港廠")).toBe("RMB 3,000");
    expect(formatPlantFine(1500, "柳州廠")).toBe("RMB 1,500");
  });

  it("空值、0 或非法數值一律顯示「—」", () => {
    expect(formatPlantFine(null, "貴港廠")).toBe("—");
    expect(formatPlantFine("", "和平水泥廠")).toBe("—");
    expect(formatPlantFine(0, "貴港廠")).toBe("—");
    expect(formatPlantFine("abc", "和平水泥廠")).toBe("—");
  });
});

describe("isFineAction & isSevereContractorAction（繁簡雙寫法相容）", () => {
  it("繁體與簡體的罰款／罰金皆正確觸發金額欄位規則", () => {
    expect(isFineAction("罰款")).toBe(true);
    expect(isFineAction("罰金")).toBe(true);
    expect(isFineAction("罚款")).toBe(true);
    expect(isFineAction("罚金")).toBe(true);
    expect(isFineAction("口頭警告")).toBe(false);
    expect(isFineAction("口头警告")).toBe(false);
  });

  it("繁體與簡體的停工改善／終止合約皆視為重大處分", () => {
    expect(isSevereContractorAction("停工改善")).toBe(true);
    expect(isSevereContractorAction("終止承攬合約")).toBe(true);
    expect(isSevereContractorAction("终止承揽合约")).toBe(true);
    expect(isSevereContractorAction("終止合約")).toBe(true);
    expect(isSevereContractorAction("终止合约")).toBe(true);
    expect(isSevereContractorAction("書面警告")).toBe(false);
  });
});
