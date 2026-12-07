import { describe, it, expect } from "vitest";
import { parseKeyword, buildKeywordFilter, parseDatePrefix, MAX_KEYWORD_LENGTH, type KeywordFilter } from "@/lib/search";

const FIELDS = ["hazardDescription", "responsiblePerson"] as const;

describe("parseKeyword", () => {
  /**
   * 「沒有關鍵字」與「關鍵字是空字串」必須是同一件事。
   * 若空字串被當成有效關鍵字，`contains: ""` 會比對到每一列，
   * 使用者按了叉叉清空搜尋卻發現筆數沒變，會以為系統壞了。
   */
  describe("視為沒有關鍵字的情況", () => {
    it("未提供時回傳 null", () => {
      expect(parseKeyword(null)).toBeNull();
      expect(parseKeyword(undefined)).toBeNull();
    });

    it("空字串回傳 null", () => {
      expect(parseKeyword("")).toBeNull();
    });

    it("只有空白回傳 null", () => {
      expect(parseKeyword("   ")).toBeNull();
      expect(parseKeyword("\t\n ")).toBeNull();
    });
  });

  describe("正常關鍵字", () => {
    it("去掉前後空白", () => {
      expect(parseKeyword("  護欄  ")).toBe("護欄");
    });

    it("保留中間的空白（可能是要找的內容）", () => {
      expect(parseKeyword("  安全 護欄 ")).toBe("安全 護欄");
    });

    it("中文與英數都原樣保留", () => {
      expect(parseKeyword("A區 滅火器 EX-01")).toBe("A區 滅火器 EX-01");
    });
  });

  describe("長度上限", () => {
    it("超過上限時截斷，不丟錯誤", () => {
      const long = "缺".repeat(MAX_KEYWORD_LENGTH + 50);
      const parsed = parseKeyword(long);
      expect(parsed).not.toBeNull();
      expect(parsed).toHaveLength(MAX_KEYWORD_LENGTH);
    });

    it("剛好等於上限時完整保留", () => {
      const exact = "缺".repeat(MAX_KEYWORD_LENGTH);
      expect(parseKeyword(exact)).toBe(exact);
    });

    it("先去空白再算長度", () => {
      const padded = `   ${"缺".repeat(10)}   `;
      expect(parseKeyword(padded)).toHaveLength(10);
    });
  });
});

describe("buildKeywordFilter", () => {
  /**
   * 沒有關鍵字時必須回傳空物件，展開進 where 後等於「沒有這個條件」。
   * 若回傳 `{ OR: [] }`，Prisma 會解讀成「沒有任何條件成立」而回傳零筆——
   * 清單會整個空掉，而且看起來像是真的沒有缺失紀錄。
   */
  describe("沒有關鍵字時不加條件", () => {
    it("關鍵字為 null 時回傳空物件", () => {
      expect(buildKeywordFilter(null, FIELDS)).toEqual({});
    });

    it("沒給任何欄位時回傳空物件", () => {
      expect(buildKeywordFilter("護欄", [])).toEqual({});
    });

    it("空物件展開進 where 不會多出 OR", () => {
      const where = { plantId: "和平水泥廠", ...buildKeywordFilter(null, FIELDS) };
      expect(where).toEqual({ plantId: "和平水泥廠" });
      expect("OR" in where).toBe(false);
    });
  });

  describe("有關鍵字時每個欄位各一條 OR", () => {
    it("條件數等於欄位數", () => {
      const filter = buildKeywordFilter("護欄", FIELDS) as KeywordFilter;
      expect(filter.OR).toHaveLength(FIELDS.length);
    });

    it("每一條都是該欄位的不分大小寫 contains", () => {
      const filter = buildKeywordFilter("護欄", FIELDS) as KeywordFilter;
      expect(filter.OR).toEqual([
        { hazardDescription: { contains: "護欄", mode: "insensitive" } },
        { responsiblePerson: { contains: "護欄", mode: "insensitive" } },
      ]);
    });

    it("欄位順序與傳入順序一致", () => {
      const filter = buildKeywordFilter("x", ["b", "a", "c"]) as KeywordFilter;
      expect(filter.OR.map((cond) => Object.keys(cond)[0])).toEqual(["b", "a", "c"]);
    });
  });

  describe("與其他查詢條件併用", () => {
    /**
     * 廠區隔離（buildPlantWhereFilter）與狀態過濾必須留在 where 的頂層，
     * 跟關鍵字是 AND 的關係。若關鍵字的 OR 把廠區條件吃掉，
     * 廠區帳號就會搜到別廠的缺失。
     */
    it("展開後廠區與狀態條件仍在，且與 OR 並存", () => {
      const where = {
        plantId: "和平水泥廠",
        status: { in: ["待改善", "改善中"] },
        ...buildKeywordFilter("護欄", FIELDS),
      };
      expect(where.plantId).toBe("和平水泥廠");
      expect(where.status).toEqual({ in: ["待改善", "改善中"] });
      expect(where).toHaveProperty("OR");
    });
  });
});

describe("parseDatePrefix", () => {
  /**
   * ⚠️ 斷言一律寫死 UTC 的 ISO 字串，**不可**用 `new Date(...)` 現算期望值。
   * 用同一套時區邏輯建期望值等於自己對答案，機器換時區照樣全過。
   *
   * 台北午夜 = 前一日 16:00Z，所以 3/5 的區間是 `[3-4 16:00Z, 3-5 16:00Z)`。
   */
  const range = (kw: string) => {
    const r = parseDatePrefix(kw);
    return r === null ? null : { gte: r.gte.toISOString(), lt: r.lt.toISOString() };
  };

  describe("三種精度（一律 UTC）", () => {
    it("只有年份 → 涵蓋整年", () => {
      expect(range("2026")).toEqual({
        gte: "2025-12-31T16:00:00.000Z",
        lt: "2026-12-31T16:00:00.000Z",
      });
    });

    it("年月 → 涵蓋整個月", () => {
      expect(range("2026-03")).toEqual({
        gte: "2026-02-28T16:00:00.000Z",
        lt: "2026-03-31T16:00:00.000Z",
      });
    });

    it("年月日 → 只涵蓋那一天", () => {
      expect(range("2026-03-05")).toEqual({
        gte: "2026-03-04T16:00:00.000Z",
        lt: "2026-03-05T16:00:00.000Z",
      });
    });

    it("十二月的區間上界收在隔年一月", () => {
      expect(range("2026-12")).toEqual({
        gte: "2026-11-30T16:00:00.000Z",
        lt: "2026-12-31T16:00:00.000Z",
      });
    });

    it("月底最後一天的隔天會跨到下個月", () => {
      expect(range("2026-01-31")).toEqual({
        gte: "2026-01-30T16:00:00.000Z",
        lt: "2026-01-31T16:00:00.000Z",
      });
    });

    it("跨年最後一天的隔天會跨到隔年", () => {
      expect(range("2026-12-31")).toEqual({
        gte: "2026-12-30T16:00:00.000Z",
        lt: "2026-12-31T16:00:00.000Z",
      });
    });
  });

  /**
   * ★ 這一組是整個日期搜尋最重要的測試。
   *
   * 同一個「3 月 5 日」在資料庫裡有兩種存法，畫面上卻都顯示 2026/03/05：
   *   - 線上表單填的 → `2026-03-05T00:00:00Z`（UTC 午夜）
   *   - 週報批次匯入 → `2026-03-04T16:00:00Z`（台北午夜）
   * 區間必須同時涵蓋兩者，少一個就會有一整批資料搜不到而且畫面毫無異狀。
   */
  describe("兩種日期存法都要搜得到", () => {
    const inRange = (stored: string, kw: string) => {
      const r = parseDatePrefix(kw)!;
      const t = new Date(stored).getTime();
      return t >= r.gte.getTime() && t < r.lt.getTime();
    };

    it("表單填報（UTC 午夜）搜得到當天", () => {
      expect(inRange("2026-03-05T00:00:00.000Z", "2026-03-05")).toBe(true);
    });

    it("週報匯入（台北午夜）搜得到當天", () => {
      expect(inRange("2026-03-04T16:00:00.000Z", "2026-03-05")).toBe(true);
    });

    it("兩種存法都不會被算進前一天", () => {
      expect(inRange("2026-03-05T00:00:00.000Z", "2026-03-04")).toBe(false);
      expect(inRange("2026-03-04T16:00:00.000Z", "2026-03-04")).toBe(false);
    });

    it("兩種存法都不會被算進隔天", () => {
      expect(inRange("2026-03-05T00:00:00.000Z", "2026-03-06")).toBe(false);
      expect(inRange("2026-03-04T16:00:00.000Z", "2026-03-06")).toBe(false);
    });

    it("月份查詢也涵蓋得到兩種存法的當月第一天", () => {
      expect(inRange("2026-03-01T00:00:00.000Z", "2026-03")).toBe(true);
      expect(inRange("2026-02-28T16:00:00.000Z", "2026-03")).toBe(true);
    });
  });

  describe("使用者實際會打的各種寫法", () => {
    const oneDay = { gte: "2026-03-04T16:00:00.000Z", lt: "2026-03-05T16:00:00.000Z" };

    it("斜線與句點（畫面就是顯示 2026/03/05）", () => {
      expect(range("2026/03/05")).toEqual(oneDay);
      expect(range("2026.03.05")).toEqual(oneDay);
    });

    it("沒有補零", () => {
      expect(range("2026/3/5")).toEqual(oneDay);
    });

    it("完全不加分隔的八碼", () => {
      expect(range("20260305")).toEqual(oneDay);
    });

    it("不加分隔的六碼視為年月", () => {
      expect(range("202603")).toEqual({
        gte: "2026-02-28T16:00:00.000Z",
        lt: "2026-03-31T16:00:00.000Z",
      });
    });

    it("全形數字與全形分隔符號", () => {
      expect(range("２０２６－０３－０５")).toEqual(oneDay);
      expect(range("２０２６／０３／０５")).toEqual(oneDay);
    });

    it("前後空白會先去掉", () => {
      expect(range("  2026-03  ")).toEqual({
        gte: "2026-02-28T16:00:00.000Z",
        lt: "2026-03-31T16:00:00.000Z",
      });
    });
  });

  describe("不是日期的一律回傳 null", () => {
    it("一般關鍵字", () => {
      expect(parseDatePrefix("護欄")).toBeNull();
      expect(parseDatePrefix("李大明")).toBeNull();
      expect(parseDatePrefix("")).toBeNull();
    });

    it("位數不對的年份", () => {
      expect(parseDatePrefix("202")).toBeNull();
      expect(parseDatePrefix("202603051")).toBeNull();
    });

    it("月份或日期超出範圍", () => {
      expect(parseDatePrefix("2026-13")).toBeNull();
      expect(parseDatePrefix("2026-00")).toBeNull();
      expect(parseDatePrefix("2026-03-32")).toBeNull();
      expect(parseDatePrefix("2026-03-00")).toBeNull();
      expect(parseDatePrefix("20261301")).toBeNull();
    });

    /**
     * Date 會把 2026-02-31 默默捲到 3 月 3 日。
     * 不擋的話，使用者打錯日期會拿到另一天的資料卻毫無察覺。
     */
    it("該月不存在的日期不可被默默捲到下個月", () => {
      expect(parseDatePrefix("2026-02-31")).toBeNull();
      expect(parseDatePrefix("2026-04-31")).toBeNull();
    });

    it("平年的 2 月 29 日不成立，閏年成立", () => {
      expect(parseDatePrefix("2026-02-29")).toBeNull();
      expect(range("2024-02-29")).toEqual({
        gte: "2024-02-28T16:00:00.000Z",
        lt: "2024-02-29T16:00:00.000Z",
      });
    });

    it("夾雜其他字元不算日期", () => {
      expect(parseDatePrefix("2026-03-05 護欄")).toBeNull();
      expect(parseDatePrefix("編號2026")).toBeNull();
      expect(parseDatePrefix("2026-3-")).toBeNull();
    });
  });
});

describe("buildKeywordFilter 的日期欄位", () => {
  const DATE_FIELDS = ["inspectionDate", "targetCompletionDate"] as const;

  it("關鍵字是日期時，文字與日期條件放在同一組 OR", () => {
    const filter = buildKeywordFilter("2026-03", FIELDS, DATE_FIELDS) as KeywordFilter;
    // 兩個文字欄位 + 兩個日期欄位
    expect(filter.OR).toHaveLength(FIELDS.length + DATE_FIELDS.length);
    expect(filter.OR).toContainEqual({
      inspectionDate: {
        gte: new Date("2026-02-28T16:00:00.000Z"),
        lt: new Date("2026-03-31T16:00:00.000Z"),
      },
    });
    // 日期字串同時仍當成文字比對，描述裡寫到 2026-03 的也找得到
    expect(filter.OR).toContainEqual({
      hazardDescription: { contains: "2026-03", mode: "insensitive" },
    });
  });

  it("關鍵字不是日期時，不加任何日期條件", () => {
    const filter = buildKeywordFilter("護欄", FIELDS, DATE_FIELDS) as KeywordFilter;
    expect(filter.OR).toHaveLength(FIELDS.length);
    expect(JSON.stringify(filter)).not.toContain("gte");
  });

  it("沒給日期欄位時維持原本行為", () => {
    const filter = buildKeywordFilter("2026-03", FIELDS) as KeywordFilter;
    expect(filter.OR).toHaveLength(FIELDS.length);
  });

  /** 廠區隔離與狀態過濾必須留在頂層，不可被日期條件併進 OR */
  it("日期條件不影響頂層的廠區與狀態條件", () => {
    const where = {
      plantId: "和平水泥廠",
      status: { in: ["待改善", "改善中"] },
      ...buildKeywordFilter("2026-03", FIELDS, DATE_FIELDS),
    };
    expect(where.plantId).toBe("和平水泥廠");
    expect(where).toHaveProperty("OR");
  });
});
