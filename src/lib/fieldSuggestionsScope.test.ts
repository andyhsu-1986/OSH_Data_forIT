import { describe, it, expect } from "vitest";
import {
  normalizeSuggestionPlant,
  resolveSinglePlantSuggestionScope,
} from "./fieldSuggestionsScope";
import type { AuthContext } from "./auth-helpers";

const hqUser: AuthContext = {
  email: "hq@tcc.test",
  role: "總處管理員",
  plantId: "HQ",
  isHeadquarters: true,
};

const plantUser: AuthContext = {
  email: "heping@tcc.test",
  role: "填報員",
  plantId: "和平水泥廠",
  isHeadquarters: false,
};

const supervisorUser: AuthContext = {
  email: "suao-mgr@tcc.test",
  role: "廠區主管",
  plantId: "蘇澳水泥廠",
  isHeadquarters: false,
};

describe("normalizeSuggestionPlant", () => {
  it("空白、HQ、ALL 一律視為未指定單一廠區（回傳空字串）", () => {
    expect(normalizeSuggestionPlant(undefined)).toBe("");
    expect(normalizeSuggestionPlant(null)).toBe("");
    expect(normalizeSuggestionPlant("")).toBe("");
    expect(normalizeSuggestionPlant("   ")).toBe("");
    expect(normalizeSuggestionPlant("HQ")).toBe("");
    expect(normalizeSuggestionPlant("ALL")).toBe("");
    expect(normalizeSuggestionPlant(" all ")).toBe("");
    expect(normalizeSuggestionPlant(" hq ")).toBe("");
  });

  it("有效單一廠名回傳 trim 後字串", () => {
    expect(normalizeSuggestionPlant("和平水泥廠")).toBe("和平水泥廠");
    expect(normalizeSuggestionPlant(" 蘇澳水泥廠 ")).toBe("蘇澳水泥廠");
  });
});

describe("resolveSinglePlantSuggestionScope", () => {
  it("總處管理員未指定單一廠區時回傳 null（不可跨 43 廠共用）", () => {
    expect(resolveSinglePlantSuggestionScope(hqUser, null)).toBeNull();
    expect(resolveSinglePlantSuggestionScope(hqUser, "")).toBeNull();
    expect(resolveSinglePlantSuggestionScope(hqUser, "ALL")).toBeNull();
    expect(resolveSinglePlantSuggestionScope(hqUser, "HQ")).toBeNull();
    expect(resolveSinglePlantSuggestionScope(hqUser, "不存在的廠")).toBeNull();
  });

  it("總處管理員選定合法單一廠區時，僅回傳該廠", () => {
    expect(resolveSinglePlantSuggestionScope(hqUser, "和平水泥廠")).toBe("和平水泥廠");
    expect(resolveSinglePlantSuggestionScope(hqUser, " 貴港廠 ")).toBe("貴港廠");
  });

  it("廠區填報員無論傳入何種 plantId 參數，一律強制鎖定自己所屬廠區", () => {
    expect(resolveSinglePlantSuggestionScope(plantUser, null)).toBe("和平水泥廠");
    expect(resolveSinglePlantSuggestionScope(plantUser, "ALL")).toBe("和平水泥廠");
    expect(resolveSinglePlantSuggestionScope(plantUser, "HQ")).toBe("和平水泥廠");
    expect(resolveSinglePlantSuggestionScope(plantUser, "蘇澳水泥廠")).toBe("和平水泥廠");
  });

  it("廠區主管同樣一律強制鎖定自己所屬廠區", () => {
    expect(resolveSinglePlantSuggestionScope(supervisorUser, "和平水泥廠")).toBe("蘇澳水泥廠");
  });

  it("非總處帳號若缺少有效 plantId，回傳 null（Fail-Closed）", () => {
    const broken: AuthContext = {
      email: "broken@tcc.test",
      role: "填報員",
      plantId: "HQ",
      isHeadquarters: false,
    };
    expect(resolveSinglePlantSuggestionScope(broken, "和平水泥廠")).toBeNull();
  });
});
