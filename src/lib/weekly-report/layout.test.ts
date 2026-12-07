import { describe, it, expect } from "vitest";
import { matchSheet, findHeaderRow, mapHeaders, extractRows } from "@/lib/weekly-report/layout";

/**
 * 測試案例全部取自實際的 45 份廠區週報，不是虛構的。
 * 對應 CLAUDE.md「週報 Excel 格式」記載的陷阱。
 */

describe("matchSheet（分頁對應表單）", () => {
  it("內部與外部隱患進同一張表，差在 inspectionSource", () => {
    expect(matchSheet("一、(內部)隱患排查及矯正預防措施"))
      .toEqual({ form: "hazard", preset: { inspectionSource: "內部" } });
    expect(matchSheet("二、(外部)安衛檢查及矯正預防措施"))
      .toEqual({ form: "hazard", preset: { inspectionSource: "外部" } });
  });

  it("認得另一份週報用的不同寫法", () => {
    // 有一份廠區週報整套分頁名都不一樣
    expect(matchSheet("一、(內部)安全衛生檢查")?.preset).toEqual({ inspectionSource: "內部" });
    expect(matchSheet("一、(外部)安全衛生檢查")?.preset).toEqual({ inspectionSource: "外部" });
  });

  /**
   * 這是最重要的一條：編號完全不可信。
   * 多數廠的職災說明在「七、」，但有一份廠的「七、」是隱患排查、
   * 職災說明跑到「五、」。只能靠描述文字比對。
   */
  it("不看編號，只看描述文字", () => {
    // 同一份週報裡，「七、」是隱患排查而不是多數廠的職災說明
    expect(matchSheet("七、隱患排查")?.form).toBe("hazard");
    expect(matchSheet("二、承攬作業管理")?.form).toBe("contractor");
    expect(matchSheet("三、承攬作業管理")?.form).toBe("contractor");
  });

  /**
   * 職災與虛驚刻意不匯入：週報缺「失能損失日數」、「結果」欄分不出
   * 輕傷與失能，且過往多筆登記在另一套系統。匯入會讓 FR／SR 系統性偏低。
   */
  it("職災與虛驚回傳 null（刻意不匯入，不是認不得）", () => {
    expect(matchSheet("七、職災說明及預防措施")).toBeNull();
    expect(matchSheet("五、職災說明")).toBeNull();
    expect(matchSheet("八、虛驚事件及預防措施")).toBeNull();
    expect(matchSheet("六、虛驚事件")).toBeNull();
  });

  it("人力配置月報也回傳 null（版面不同，需另寫讀法）", () => {
    expect(matchSheet("九、職安人員人力配置")).toBeNull();
  });

  it("訓練分成員工與承攬商兩張表", () => {
    expect(matchSheet("四、安全衛生教育訓練(員工)")?.preset).toEqual({ targetAudience: "員工" });
    expect(matchSheet("五、安全衛生教育訓練(承攬商)")?.preset).toEqual({ targetAudience: "承攬商" });
  });

  it("沒標明對象的訓練表不預設對象，交給資料列決定", () => {
    // 有一份週報的訓練只有一張表，沒有分員工／承攬商
    expect(matchSheet("三、安全衛生教育訓練")).toEqual({ form: "training", preset: {} });
  });

  it("統計表與雜項分頁回傳 null（刻意略過，不是解析失敗）", () => {
    expect(matchSheet("六、工傷數據")).toBeNull();
    expect(matchSheet("Q1季報彙整")).toBeNull();
    expect(matchSheet("Sheet1")).toBeNull();
    expect(matchSheet("工作表1")).toBeNull();
  });

  it("認不得的分頁回傳 undefined，要跟「刻意略過」分得開", () => {
    // 略過 = 已知不需要；認不得 = 可能是新格式，要提醒使用者
    expect(matchSheet("十、某個沒看過的新分頁")).toBeUndefined();
  });

  it("分頁名稱有多餘空白也認得", () => {
    expect(matchSheet("一、(內部) 隱患排查及矯正預防措施")?.form).toBe("hazard");
  });
});

describe("findHeaderRow（標題列位置不固定）", () => {
  /** 重現實際版面：第 1~9 列是標題、說明與月度統計，第 10 列才是欄位名 */
  const hazardSheet = [
    ["台泥 和平廠 2026年工安週報", "", "", "", "", ""],
    ["", "一、(內部)隱患排查及矯正預防措施", "說明:請填具廠內之隱患排查情形，提報矯正預防措施", "", "", ""],
    ["", "(統計表依檢查日期及實際完成日期自動計算)", "", "", "", ""],
    ["", "2026年", "1月", "2月", "3月", "4月"],
    ["", "起始日期", "2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01"],
    ["", "結束日期", "2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"],
    ["", "隱患排查件數", "52", "46", "24", "18"],
    ["", "改善完成件數", "45", "23", "31", "13"],
    ["", "(下表統計至每週週日，隔週二回報)(灰底處為範例)", "", "", "", ""],
    ["項次", "檢查日期", "廠域", "區域", "檢查單位", "隱患等級"],
    ["ex1", "2025-11-10", "", "", "維修部", "中風險"],
  ];

  it("找到真正的欄位標題列，不是上方的統計區", () => {
    expect(findHeaderRow(hazardSheet)).toBe(9); // 第 10 列（索引 9）
  });

  it("「起始日期」那列含日期值，不可被當成標題列", () => {
    // 這一列同時有「日期」字樣和足夠多的非空格，是最容易誤判的地方
    expect(findHeaderRow(hazardSheet)).not.toBe(4);
  });

  /**
   * 這條規則是被實際資料修正過的：標題列裡有
   * 「預防措施(未來不再發生之措施)」這種長欄名，
   * 原本「一有長字串就排除」的寫法會把真正的標題列誤殺。
   */
  it("標題列含長欄名仍然找得到", () => {
    const withLongHeader = [
      ["", "(下表統計至每週週日，隔週二回報)(灰底處為範例)", "", "", "", ""],
      ["項次", "檢查日期", "隱患描述", "預防措施(未來不再發生之措施)", "負責部門", "負責人"],
      ["1", "2026-01-02", "護欄鬆脫", "每月定期檢查", "維修部", "張三"],
    ];
    expect(findHeaderRow(withLongHeader)).toBe(1);
  });

  /** 說明文字是合併儲存格，同一段話會重複填滿好幾格，相異值只有 1 個 */
  it("合併儲存格的說明文字列不算標題列", () => {
    const merged = Array.from({ length: 8 }, () => "說明:請依檢查日期填具廠內隱患排查情形");
    expect(findHeaderRow([merged])).toBe(-1);
  });

  it("找不到標題列時回傳 -1，不可硬猜一列", () => {
    expect(findHeaderRow([["", ""], ["只有兩格", "沒有欄位名"]])).toBe(-1);
  });
});

describe("mapHeaders（合併儲存格）", () => {
  it("同一欄名重複出現時取第一個位置", () => {
    // 「隱患描述」橫跨三欄，讀出來會重複三次
    const m = mapHeaders(["項次", "檢查日期", "隱患描述", "隱患描述", "隱患描述", "隱患類型"]);
    expect(m.get("隱患描述")).toBe(2);
    expect(m.get("隱患類型")).toBe(5);
  });

  it("忽略空欄名", () => {
    const m = mapHeaders(["", "檢查日期", "", "廠域"]);
    expect(m.has("")).toBe(false);
    expect(m.get("廠域")).toBe(3);
  });

  it("欄名含空白也對得上", () => {
    expect(mapHeaders(["檢查 日期"]).get("檢查日期")).toBe(0);
  });
});

describe("extractRows（挑出真正的資料列）", () => {
  const isDate = (t: string) => /^\d{4}-\d{2}-\d{2}$/.test(t);

  const grid = [
    ["項次", "檢查日期", "隱患描述"],
    ["ex1", "2025-11-10", "設備護罩鬆動，險些接觸轉動設備。"],  // 範本假資料
    ["ex2", "2025-11-10", "滅火器失效"],                        // 範本假資料
    ["1", "2026-01-02", "護欄鬆脫"],
    ["2", "", "沒有日期的殘留列"],
    ["3", "2026-01-06", "梯子不符規定"],
  ];

  it("排除範本自帶的 ex 範例列", () => {
    const { rows, skipped } = extractRows(grid, 0, 1, isDate);
    expect(rows.map((r) => r.cells[2])).toEqual(["護欄鬆脫", "梯子不符規定"]);
    expect(skipped.filter((s) => s.reason === "範例列")).toHaveLength(2);
  });

  it("跳過沒有日期的殘留列，並記下原因", () => {
    const { skipped } = extractRows(grid, 0, 1, isDate);
    expect(skipped).toContainEqual({ rowNumber: 5, reason: "無日期" });
  });

  it("回報原始列號，預覽頁要讓使用者對得回 Excel", () => {
    const { rows } = extractRows(grid, 0, 1, isDate);
    expect(rows[0].rowNumber).toBe(4); // 第 4 列
  });

  /**
   * 有些分頁整張表都套了格式，rowCount 會回報一百多萬列，
   * 所以結束位置只能靠「連續空白」判斷。
   */
  it("連續空白列達到門檻就停止，不掃到表尾", () => {
    const padded = [
      ["項次", "檢查日期", "說明"],
      ["1", "2026-01-02", "有資料"],
      ...Array.from({ length: 50 }, () => ["", "", ""]),
      ["999", "2026-05-05", "空白區之後的殘留資料"],
    ];
    const { rows } = extractRows(padded, 0, 1, isDate, 30);
    expect(rows).toHaveLength(1);
  });

  /**
   * 廠區會把項次先編好再慢慢填，所以表尾有大量「只有序號、其餘全空」的列。
   * 實測 45 份週報有 8000 多列是這種，若歸類成「無日期」會把預覽頁洗版。
   */
  it("只有序號、其餘全空的列算成空白，不是「無日期」", () => {
    const preNumbered = [
      ["項次", "檢查日期", "說明"],
      ["1", "2026-01-02", "有資料"],
      ["379", "", ""],
      ["380", "", ""],
      ["381", "", ""],
    ];
    const { rows, skipped } = extractRows(preNumbered, 0, 1, isDate);
    expect(rows).toHaveLength(1);
    expect(skipped.filter((s) => s.reason === "無日期")).toHaveLength(0);
  });

  it("預編序號的空白列也要計入「連續空白」而停止掃描", () => {
    const preNumbered = [
      ["項次", "檢查日期", "說明"],
      ["1", "2026-01-02", "有資料"],
      ...Array.from({ length: 40 }, (_, i) => [String(i + 100), "", ""]),
      ["999", "2026-05-05", "空白區之後的殘留"],
    ];
    const { rows } = extractRows(preNumbered, 0, 1, isDate, 30);
    expect(rows).toHaveLength(1);
  });

  /**
   * 週報是「從一月累積到當週」，偶爾夾帶跨年度的殘留列
   * （前一年發現、今年才結案）。匯入範圍必須與使用者選的年度一致。
   */
  describe("年度過濾", () => {
    const getYear = (t: string) => (/^(\d{4})-/.test(t) ? Number(t.slice(0, 4)) : null);
    const mixed = [
      ["項次", "檢查日期", "說明"],
      ["1", "2025-12-20", "去年發現的項目"],
      ["2", "2026-01-02", "今年的項目"],
      ["3", "2026-03-15", "今年的項目"],
    ];

    it("只收目標年度的資料列", () => {
      const { rows } = extractRows(mixed, 0, 1, isDate, { targetYear: 2026, getYear });
      expect(rows.map((r) => r.cells[1])).toEqual(["2026-01-02", "2026-03-15"]);
    });

    it("被排除的列記下原因，預覽頁要說明為什麼沒匯入", () => {
      const { skipped } = extractRows(mixed, 0, 1, isDate, { targetYear: 2026, getYear });
      expect(skipped).toContainEqual({ rowNumber: 2, reason: "非目標年度" });
    });

    it("沒指定年度時全部收下，維持原本行為", () => {
      const { rows } = extractRows(mixed, 0, 1, isDate, {});
      expect(rows).toHaveLength(3);
    });

    it("第五個參數傳數字時仍當成連續空白門檻（相容舊呼叫）", () => {
      const { rows } = extractRows(mixed, 0, 1, isDate, 30);
      expect(rows).toHaveLength(3);
    });
  });

  it("空白數未達門檻時，後面的資料仍要讀到", () => {
    const gapped = [
      ["項次", "檢查日期", "說明"],
      ["1", "2026-01-02", "第一段"],
      ["", "", ""],
      ["", "", ""],
      ["2", "2026-03-03", "隔了兩列的第二段"],
    ];
    const { rows } = extractRows(gapped, 0, 1, isDate, 30);
    expect(rows).toHaveLength(2);
  });
});
