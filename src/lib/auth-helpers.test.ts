import { describe, it, expect } from "vitest";
import { buildPlantWhereFilter, canReopenHazard, canWriteRecords, type AuthContext } from "@/lib/auth-helpers";

/**
 * 廠區隔離的唯一入口。這支函式踩過本專案最嚴重的一個 bug：
 * 總處帳號的 plantId 是 "HQ"，那是一個標記而不是真實廠區，
 * 曾經被拿去當查詢條件，結果總處登入後整個看板與所有清單都是空的。
 *
 * 另一個方向的風險更嚴重：廠區帳號若能透過前端傳 plantId
 * 查到別廠的資料，就是跨廠資料外洩。兩個方向都要測。
 */

function hqUser(): AuthContext {
  return {
    email: "admin@example.com",
    plantId: "HQ",
    role: "總處管理員",
    isHeadquarters: true,
  };
}

function plantUser(plantId: string): AuthContext {
  return {
    email: "reporter@example.com",
    plantId,
    role: "填報員",
    isHeadquarters: false,
  };
}

describe("buildPlantWhereFilter（廠區隔離）", () => {
  describe("總處管理員", () => {
    it("未指定廠區時回傳空條件，代表查全部 43 廠", () => {
      expect(buildPlantWhereFilter(hqUser())).toEqual({});
    });

    it("空條件裡不可出現 plantId 這個鍵", () => {
      // 就算值是 undefined，Prisma 的 where 帶上這個鍵也可能查不到東西
      expect("plantId" in buildPlantWhereFilter(hqUser())).toBe(false);
    });

    it("絕不可拿 \"HQ\" 當廠區條件 —— 這正是看板全空的那個 bug", () => {
      const where = buildPlantWhereFilter(hqUser());
      expect(where.plantId).not.toBe("HQ");
    });

    it("明確指定單一廠區時才過濾該廠", () => {
      expect(buildPlantWhereFilter(hqUser(), "和平廠")).toEqual({ plantId: "和平廠" });
    });

    it("傳入 null 或空字串視同未指定，仍是查全部", () => {
      expect(buildPlantWhereFilter(hqUser(), null)).toEqual({});
      expect(buildPlantWhereFilter(hqUser(), "")).toEqual({});
    });
  });

  describe("廠區帳號", () => {
    it("一律鎖定自己的廠", () => {
      expect(buildPlantWhereFilter(plantUser("蘇澳廠"))).toEqual({ plantId: "蘇澳廠" });
    });

    it("即使前端指定別廠，仍然只查得到自己的廠", () => {
      // 跨廠資料外洩的防線：前端傳來的 plantId 一律不採信
      const where = buildPlantWhereFilter(plantUser("蘇澳廠"), "和平廠");
      expect(where).toEqual({ plantId: "蘇澳廠" });
    });

    it("即使前端偽裝成總處傳入 \"HQ\"，也拿不到全廠資料", () => {
      const where = buildPlantWhereFilter(plantUser("蘇澳廠"), "HQ");
      expect(where).toEqual({ plantId: "蘇澳廠" });
    });
  });

  describe("資料不完整的帳號", () => {
    it("非總處但沒有廠區時直接丟出錯誤，不可回傳空條件", () => {
      // 回傳 {} 會讓這個帳號看到全部廠區的資料，是最危險的失敗方式，
      // 所以寧可整個查詢失敗也不能放行。
      const broken = plantUser("");
      expect(() => buildPlantWhereFilter(broken)).toThrow();
    });

    it("plantId 為 null 時同樣丟出錯誤", () => {
      const broken: AuthContext = { ...plantUser("x"), plantId: null };
      expect(() => buildPlantWhereFilter(broken)).toThrow();
    });
  });
});

describe("canWriteRecords（角色寫入權限）", () => {
  it("總處管理員與填報員可新增資料", () => {
    expect(canWriteRecords({ role: "總處管理員" })).toBe(true);
    expect(canWriteRecords({ role: "填報員" })).toBe(true);
  });

  it("廠區主管是唯讀角色", () => {
    expect(canWriteRecords({ role: "廠區主管" })).toBe(false);
  });

  it("角色遺失時採拒絕寫入", () => {
    expect(canWriteRecords({ role: null })).toBe(false);
  });
});

describe("canReopenHazard（已結案缺失退回重改權限）", () => {
  it("總處管理員與廠區主管可退回已結案缺失", () => {
    expect(canReopenHazard({ role: "總處管理員" })).toBe(true);
    expect(canReopenHazard({ role: "廠區主管" })).toBe(true);
  });

  it("填報員與無角色不可退回已結案缺失", () => {
    expect(canReopenHazard({ role: "填報員" })).toBe(false);
    expect(canReopenHazard({ role: null })).toBe(false);
  });
});
