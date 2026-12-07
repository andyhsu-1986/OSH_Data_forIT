import { describe, it, expect } from "vitest";
import { parsePageParams, buildPageMeta, DEFAULT_LIMIT, MAX_LIMIT } from "@/lib/pagination";

const qs = (s: string) => new URLSearchParams(s);

describe("parsePageParams", () => {
  /**
   * 這一段是相容性的防線。若「沒帶參數」被改成預設分頁，
   * 所有還沒改的畫面都會安靜地只剩前 50 筆，沒有任何錯誤訊息，
   * 使用者會以為那就是全部的缺失紀錄。
   */
  describe("沒帶參數時不分頁", () => {
    it("完全沒有 query string 時回傳全部", () => {
      const p = parsePageParams(qs(""));
      expect(p.limit).toBeNull();
      expect(p.skip).toBeUndefined();
      expect(p.take).toBeUndefined();
    });

    it("只有其他參數（如 plantId）時仍然回傳全部", () => {
      const p = parsePageParams(qs("plantId=和平廠"));
      expect(p.limit).toBeNull();
      expect(p.take).toBeUndefined();
    });
  });

  describe("帶了參數才進入分頁模式", () => {
    it("只帶 limit 時，page 預設為 1", () => {
      const p = parsePageParams(qs("limit=20"));
      expect(p).toMatchObject({ page: 1, limit: 20, skip: 0, take: 20 });
    });

    it("只帶 page 時，limit 用預設值", () => {
      const p = parsePageParams(qs("page=2"));
      expect(p.limit).toBe(DEFAULT_LIMIT);
      expect(p.skip).toBe(DEFAULT_LIMIT);
    });

    it("skip 依頁數累加", () => {
      expect(parsePageParams(qs("page=1&limit=25")).skip).toBe(0);
      expect(parsePageParams(qs("page=2&limit=25")).skip).toBe(25);
      expect(parsePageParams(qs("page=4&limit=25")).skip).toBe(75);
    });
  });

  describe("不合法的值退回安全預設，不可讓清單開不出來", () => {
    it.each(["0", "-5", "abc", "1.5", ""])("page=%s 視為第 1 頁", (bad) => {
      expect(parsePageParams(qs(`page=${bad}&limit=10`)).page).toBe(1);
    });

    it.each(["0", "-5", "abc", "2.5"])("limit=%s 用預設筆數", (bad) => {
      expect(parsePageParams(qs(`limit=${bad}`)).limit).toBe(DEFAULT_LIMIT);
    });
  });

  describe("limit 有上限，避免一次撈爆", () => {
    it("超過上限時夾到 MAX_LIMIT", () => {
      expect(parsePageParams(qs("limit=99999")).limit).toBe(MAX_LIMIT);
    });

    it("剛好等於上限時照收", () => {
      expect(parsePageParams(qs(`limit=${MAX_LIMIT}`)).limit).toBe(MAX_LIMIT);
    });
  });
});

describe("buildPageMeta", () => {
  it("不分頁時 hasMore 一律為 false", () => {
    const meta = buildPageMeta(1234, parsePageParams(qs("")));
    expect(meta).toMatchObject({ total: 1234, limit: null, totalPages: 1, hasMore: false });
  });

  it("total 是符合條件的總筆數，不受分頁影響", () => {
    // 前端的統計數字要用這個，不能用當頁筆數，否則畫面會少報缺失件數
    const meta = buildPageMeta(1234, parsePageParams(qs("page=1&limit=50")));
    expect(meta.total).toBe(1234);
  });

  it("算得出總頁數", () => {
    expect(buildPageMeta(100, parsePageParams(qs("limit=50"))).totalPages).toBe(2);
    expect(buildPageMeta(101, parsePageParams(qs("limit=50"))).totalPages).toBe(3);
  });

  it("還沒到最後一頁時 hasMore 為 true", () => {
    expect(buildPageMeta(100, parsePageParams(qs("page=1&limit=50"))).hasMore).toBe(true);
  });

  it("最後一頁時 hasMore 為 false", () => {
    expect(buildPageMeta(100, parsePageParams(qs("page=2&limit=50"))).hasMore).toBe(false);
  });

  it("完全沒有資料時 totalPages 至少為 1，不可為 0", () => {
    const meta = buildPageMeta(0, parsePageParams(qs("limit=50")));
    expect(meta.totalPages).toBe(1);
    expect(meta.hasMore).toBe(false);
  });
});
