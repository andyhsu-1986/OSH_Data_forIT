import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { buildWorkbook } from "@/lib/reports/excelExport";

const META = { rangeLabel: "2026-01-01 ～ 2026-12-31", plantLabel: "和平水泥廠", generatedBy: "admin@example.com" };

/** 產生活頁簿後再讀回來，確認實際寫進檔案的內容，而不是只確認程式沒報錯 */
async function roundTrip(data: Record<string, Record<string, unknown>[]>) {
  const buffer = await buildWorkbook(data, META);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  return wb;
}

describe("buildWorkbook", () => {
  /**
   * 改善追蹤頁沒有日期區間，是用「狀態 + 關鍵字」篩的。
   * 說明表若照抄一組日期，拿到檔案的人會以為資料只涵蓋那段期間。
   */
  it("說明表的資料範圍與附加條件由呼叫端決定", async () => {
    const buffer = await buildWorkbook(
      { hazard: [] },
      {
        rangeLabel: "缺失改善追蹤 — 依篩選條件匯出（未設日期區間）",
        plantLabel: "和平水泥廠",
        generatedBy: "admin@example.com",
        extraInfo: [
          ["改善狀態", "未結案（待改善 + 改善中）"],
          ["關鍵字", "護欄"],
        ],
      }
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const text = wb.worksheets[0].getSheetValues().flat().join(" ");
    expect(text).toContain("未設日期區間");
    expect(text).toContain("未結案（待改善 + 改善中）");
    expect(text).toContain("護欄");
  });

  /**
   * 「未填寫」不等於 0。空字串若走到 Number("") 會變成 0，
   * 於是「沒填的失能損失日數」在報表上會被讀成「損失 0 天」。
   */
  it("數值欄位遇到空字串留白，不可寫成 0", async () => {
    const wb = await roundTrip({
      hazard: [{ plantId: "和平水泥廠", reportYear: "", reportWeek: "   " }],
    });
    const row = wb.getWorksheet("安衛檢查缺失")!.getRow(2);
    const header = wb.getWorksheet("安衛檢查缺失")!.getRow(1).values as string[];
    const yearCol = header.indexOf("申報年度");
    const weekCol = header.indexOf("申報週次");
    expect(row.getCell(yearCol).value ?? null).toBeNull();
    expect(row.getCell(weekCol).value ?? null).toBeNull();
  });

  it("只產出有選到的模組，沒選的不會出現空白工作表", async () => {
    const wb = await roundTrip({ hazard: [] });
    const names = wb.worksheets.map((w) => w.name);
    expect(names).toContain("安衛檢查缺失");
    expect(names).not.toContain("承攬商違規");
    expect(names).not.toContain("人力配置月報");
  });

  it("第一張表說明查詢範圍，日後拿到檔案才知道資料涵蓋什麼", async () => {
    const wb = await roundTrip({ hazard: [] });
    expect(wb.worksheets[0].name).toBe("匯出說明");
    const text = wb.worksheets[0].getSheetValues().flat().join(" ");
    expect(text).toContain("2026-01-01");
    expect(text).toContain("和平水泥廠");
    expect(text).toContain("admin@example.com");
  });

  it("欄位標題用中文，拿到檔案的人看得懂", async () => {
    const wb = await roundTrip({ hazard: [] });
    const header = wb.getWorksheet("安衛檢查缺失")!.getRow(1).values as string[];
    expect(header).toContain("廠區");
    expect(header).toContain("缺失描述");
    expect(header).toContain("危害等級");
    expect(header).toContain("實際完成日");
  });

  it("資料列的值寫在對應的欄位下", async () => {
    const wb = await roundTrip({
      hazard: [{
        plantId: "和平水泥廠",
        hazardDescription: "護欄鬆脫",
        hazardLevel: "低風險 (輕微違規)",
        inspectionDate: new Date(2026, 0, 2),
      }],
    });
    const ws = wb.getWorksheet("安衛檢查缺失")!;
    const header = ws.getRow(1).values as string[];
    const row = ws.getRow(2).values as unknown[];
    expect(row[header.indexOf("廠區")]).toBe("和平水泥廠");
    expect(row[header.indexOf("缺失描述")]).toBe("護欄鬆脫");
    expect(row[header.indexOf("危害等級")]).toBe("低風險 (輕微違規)");
  });

  it("日期只寫到日，不帶時間", async () => {
    const wb = await roundTrip({ hazard: [{ inspectionDate: new Date(2026, 0, 2, 14, 30) }] });
    const ws = wb.getWorksheet("安衛檢查缺失")!;
    const header = ws.getRow(1).values as string[];
    const row = ws.getRow(2).values as unknown[];
    expect(row[header.indexOf("檢查日期")]).toBe("2026-01-02");
  });

  /**
   * 這是整支最重要的一條。空白代表「沒填」，0 代表「數值就是零」。
   * 若把未填寫寫成 0，後續在 Excel 做統計時會被當成真實數值。
   */
  it("缺資料寫成空白，絕不可寫成 0", async () => {
    const wb = await roundTrip({
      contractor: [{ plantId: "和平水泥廠", contractorName: "宜林", fineAmount: null }],
    });
    const ws = wb.getWorksheet("承攬商違規")!;
    const header = ws.getRow(1).values as string[];
    const cell = ws.getRow(2).getCell(header.indexOf("罰款金額"));
    expect(cell.value).toBeNull();
    expect(cell.value).not.toBe(0);
  });

  /** Prisma 的 Decimal 是物件，直接寫入會變成 "[object Object]" */
  it("Decimal 金額寫成數字，不是物件字串", async () => {
    const decimalLike = { toString: () => "5000" };
    const wb = await roundTrip({
      contractor: [{ contractorName: "宜林", fineAmount: decimalLike }],
    });
    const ws = wb.getWorksheet("承攬商違規")!;
    const header = ws.getRow(1).values as string[];
    const value = (ws.getRow(2).values as unknown[])[header.indexOf("罰款金額")];
    expect(value).toBe(5000);
    expect(String(value)).not.toContain("object");
  });

  it("標題列凍結且有自動篩選，幾千筆才捲得動", async () => {
    const wb = await roundTrip({ hazard: [{ plantId: "和平水泥廠" }] });
    const ws = wb.getWorksheet("安衛檢查缺失")!;
    expect(ws.views?.[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(ws.autoFilter).toBeTruthy();
  });

  it("人力月報包含 FR/SR 分母用的當月總工時", async () => {
    const wb = await roundTrip({ personnel: [{ reportMonth: "2026-01", totalWorkManHours: 125000 }] });
    const ws = wb.getWorksheet("人力配置月報")!;
    const header = ws.getRow(1).values as string[];
    expect(header).toContain("當月總工時");
    expect((ws.getRow(2).values as unknown[])[header.indexOf("當月總工時")]).toBe(125000);
  });

  it("沒有任何資料時仍產得出檔案，只是列數為零", async () => {
    const wb = await roundTrip({ hazard: [], contractor: [] });
    expect(wb.getWorksheet("安衛檢查缺失")!.rowCount).toBe(1); // 只有標題列
  });

  it("中和試算表公式前綴，並完整匯出新增的 5 個業務欄位", async () => {
    const wb = await roundTrip({
      contractor: [
        {
          plantId: "和平水泥廠",
          contractorName: "=HYPERLINK(\"http://evil\")",
          workArea: "一號旋窯平台",
          improvementDeadline: new Date(2026, 11, 15),
        },
      ],
      training: [
        {
          plantId: "和平水泥廠",
          trainer: "王講師",
          trainingLocation: "二樓簡報室",
        },
      ],
      incident: [
        {
          plantId: "和平水泥廠",
          incidentTime: "14:30",
        },
      ],
    });
    const cw = wb.getWorksheet("承攬商違規")!;
    const ch = cw.getRow(1).values as string[];
    const cr = cw.getRow(2).values as unknown[];
    expect(ch).toContain("違規作業區域");
    expect(ch).toContain("改善完成期限");
    expect(ch).toContain("改善計畫");
    expect(cr[ch.indexOf("承攬商名稱")]).toBe("'=HYPERLINK(\"http://evil\")");
    expect(cr[ch.indexOf("違規作業區域")]).toBe("一號旋窯平台");
    expect(cr[ch.indexOf("改善完成期限")]).toBe("2026-12-15");

    const tw = wb.getWorksheet("教育訓練")!;
    const th = tw.getRow(1).values as string[];
    const tr = tw.getRow(2).values as unknown[];
    expect(tr[th.indexOf("講師／訓練機構")]).toBe("王講師");
    expect(tr[th.indexOf("訓練地點")]).toBe("二樓簡報室");

    const iw = wb.getWorksheet("職災與虛驚")!;
    const ih = iw.getRow(1).values as string[];
    const ir = iw.getRow(2).values as unknown[];
    expect(ir[ih.indexOf("發生時間")]).toBe("14:30");
  });
});
