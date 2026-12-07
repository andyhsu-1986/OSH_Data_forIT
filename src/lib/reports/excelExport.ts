/**
 * 把匯出查詢的結果寫成 Excel 活頁簿。
 *
 * 與既有的「列印報表」用途不同：列印版是給人看的排版，這裡是給人
 * **再加工**的原始資料 —— 總處要自己做樞紐分析、或交件給主管機關時用。
 * 因此欄位一律完整輸出，不做摘要、不截斷文字。
 */

import ExcelJS from "exceljs";

/** 欄位定義：資料庫欄位名 → 中文標題與寬度 */
interface Column {
  key: string;
  header: string;
  width?: number;
  /** 日期只留到日，時間對這些業務資料沒有意義 */
  type?: "date" | "datetime" | "number";
}

const HAZARD_COLUMNS: Column[] = [
  { key: "plantId", header: "廠區", width: 16 },
  { key: "inspectionSource", header: "檢查來源", width: 10 },
  { key: "inspectionDate", header: "檢查日期", width: 12, type: "date" },
  { key: "inspectingAgency", header: "檢查機構／單位", width: 16 },
  { key: "inspectorName", header: "檢查人員", width: 12 },
  { key: "hazardDescription", header: "缺失描述", width: 40 },
  { key: "hazardType", header: "危害類型", width: 14 },
  { key: "hazardLevel", header: "危害等級", width: 16 },
  { key: "rootCause", header: "根本原因", width: 30 },
  { key: "correctiveAction", header: "矯正措施", width: 30 },
  { key: "preventiveAction", header: "預防措施", width: 30 },
  { key: "responsibleDept", header: "責任部門", width: 14 },
  { key: "responsiblePerson", header: "責任人", width: 12 },
  { key: "targetCompletionDate", header: "預計完成日", width: 12, type: "date" },
  { key: "actualCompletionDate", header: "實際完成日", width: 12, type: "date" },
  { key: "status", header: "改善狀態", width: 10 },
  { key: "reportYear", header: "申報年度", width: 10, type: "number" },
  { key: "reportWeek", header: "申報週次", width: 10, type: "number" },
  { key: "submittedBy", header: "填報人", width: 22 },
  { key: "createdAt", header: "提交時間", width: 18, type: "datetime" },
];

const CONTRACTOR_COLUMNS: Column[] = [
  { key: "plantId", header: "廠區", width: 16 },
  { key: "violationDate", header: "違規日期", width: 12, type: "date" },
  { key: "contractorName", header: "承攬商名稱", width: 20 },
  { key: "workArea", header: "違規作業區域", width: 18 },
  { key: "violationDetail", header: "違規情形", width: 40 },
  { key: "actionTaken", header: "處置措施", width: 14 },
  { key: "fineAmount", header: "罰款金額", width: 12, type: "number" },
  { key: "improvementPlan", header: "改善計畫", width: 40 },
  { key: "improvementDeadline", header: "改善完成期限", width: 12, type: "date" },
  { key: "reportYear", header: "申報年度", width: 10, type: "number" },
  { key: "reportWeek", header: "申報週次", width: 10, type: "number" },
  { key: "submittedBy", header: "填報人", width: 22 },
  { key: "createdAt", header: "提交時間", width: 18, type: "datetime" },
];

const INCIDENT_COLUMNS: Column[] = [
  { key: "plantId", header: "廠區", width: 16 },
  { key: "incidentLevel", header: "事件等級", width: 10 },
  { key: "incidentDate", header: "發生日期", width: 12, type: "date" },
  { key: "incidentTime", header: "發生時間", width: 10 },
  { key: "department", header: "發生部門", width: 14 },
  { key: "hazardCategory", header: "危害類別", width: 16 },
  { key: "agent", header: "媒介物", width: 14 },
  { key: "description", header: "事故描述", width: 40 },
  { key: "rootCause", header: "根本原因", width: 30 },
  { key: "injuredPart", header: "受傷部位", width: 16 },
  { key: "disabledDays", header: "失能損失日數", width: 12, type: "number" },
  { key: "preventiveAction", header: "防範對策", width: 30 },
  { key: "targetDate", header: "預計完成日", width: 12, type: "date" },
  { key: "actualDate", header: "實際完成日", width: 12, type: "date" },
  { key: "penaltyDesc", header: "處罰描述", width: 24 },
  { key: "penaltyAmount", header: "罰款金額", width: 12, type: "number" },
  { key: "reportYear", header: "申報年度", width: 10, type: "number" },
  { key: "reportWeek", header: "申報週次", width: 10, type: "number" },
  { key: "submittedBy", header: "填報人", width: 22 },
  { key: "createdAt", header: "提交時間", width: 18, type: "datetime" },
];

const TRAINING_COLUMNS: Column[] = [
  { key: "plantId", header: "廠區", width: 16 },
  { key: "targetAudience", header: "參訓對象", width: 10 },
  { key: "trainingDate", header: "訓練日期", width: 12, type: "date" },
  { key: "trainingTopic", header: "訓練主題", width: 22 },
  { key: "trainingContent", header: "訓練內容", width: 40 },
  { key: "organizingDept", header: "主辦部門", width: 14 },
  { key: "trainer", header: "講師／訓練機構", width: 16 },
  { key: "trainingLocation", header: "訓練地點", width: 18 },
  { key: "attendeeCount", header: "參訓人數", width: 10, type: "number" },
  { key: "durationHours", header: "訓練時數", width: 10, type: "number" },
  { key: "totalManHours", header: "總人時數", width: 10, type: "number" },
  { key: "reportYear", header: "申報年度", width: 10, type: "number" },
  { key: "reportWeek", header: "申報週次", width: 10, type: "number" },
  { key: "submittedBy", header: "填報人", width: 22 },
  { key: "createdAt", header: "提交時間", width: 18, type: "datetime" },
];

const PERSONNEL_COLUMNS: Column[] = [
  { key: "reportMonth", header: "申報月份", width: 10 },
  { key: "plantId", header: "廠區", width: 16 },
  { key: "businessCategory", header: "事業類別", width: 12 },
  { key: "requiredCount", header: "應配置人數", width: 12, type: "number" },
  { key: "actualCount", header: "實際配置人數", width: 12, type: "number" },
  { key: "totalWorkManHours", header: "當月總工時", width: 14, type: "number" },
  { key: "certJiaYe", header: "甲種業務主管", width: 12, type: "number" },
  { key: "certYiYe", header: "乙種業務主管", width: 12, type: "number" },
  { key: "certBingYe", header: "丙種業務主管", width: 12, type: "number" },
  { key: "certJiaAn", header: "職業安全管理師", width: 14, type: "number" },
  { key: "certJiaWei", header: "職業衛生管理師", width: 14, type: "number" },
  { key: "certYiYuan", header: "職安衛管理員", width: 12, type: "number" },
  { key: "certNurse", header: "勞工健康服務護理人員", width: 18, type: "number" },
  { key: "certFireManager", header: "防火管理人", width: 12, type: "number" },
  { key: "certCnSeniorEngineer", header: "註冊安全工程師(高)", width: 16, type: "number" },
  { key: "certCnMidEngineer", header: "註冊安全工程師(中)", width: 16, type: "number" },
  { key: "certCnJuniorEngineer", header: "註冊安全工程師(初)", width: 16, type: "number" },
  { key: "certCnSafetyB", header: "安全生產B證", width: 12, type: "number" },
  { key: "certCnSafetyC", header: "安全生產C證", width: 12, type: "number" },
  { key: "submittedBy", header: "填報人", width: 22 },
  { key: "createdAt", header: "提交時間", width: 18, type: "datetime" },
];

export const SHEET_SPECS: Record<string, { title: string; columns: Column[] }> = {
  hazard:     { title: "安衛檢查缺失", columns: HAZARD_COLUMNS },
  contractor: { title: "承攬商違規",   columns: CONTRACTOR_COLUMNS },
  incident:   { title: "職災與虛驚",   columns: INCIDENT_COLUMNS },
  training:   { title: "教育訓練",     columns: TRAINING_COLUMNS },
  personnel:  { title: "人力配置月報", columns: PERSONNEL_COLUMNS },
};

const pad = (n: number) => String(n).padStart(2, "0");

const FORMULA_PREFIX_RE = /^[\t\r]*[=+\-@]|^[\t\r]/;

/**
 * 中和試算表公式注入前綴（CWE-1236）：
 * 若文字格開頭為 =、+、-、@、Tab 或 CR，前置單引號強制視為純文字，
 * 避免另存 CSV 或於其他試算表工具開啟時被當作公式執行。
 */
export function sanitizeSpreadsheetText(value: string): string {
  if (!value) return value;
  return FORMULA_PREFIX_RE.test(value) ? `'${value}` : value;
}

/**
 * 轉成 Excel 儲存格的值。
 *
 * 缺資料一律留空白，不可填 0 或「無」—— 空白才代表「沒有這筆資料」，
 * 填 0 會在後續統計時被當成真實數值。
 */
function cellValue(raw: unknown, type?: Column["type"]): string | number | null {
  if (raw === null || raw === undefined) return null;
  // 空字串也是「沒填」。少了這一行，數值欄位會走到下面的 Number("") 變成 0，
  // 在職安報表上「未填寫的失能損失日數」就會被讀成「損失 0 天」。
  if (typeof raw === "string" && raw.trim() === "") return null;

  if (raw instanceof Date) {
    if (isNaN(raw.getTime())) return null;
    const d = `${raw.getFullYear()}-${pad(raw.getMonth() + 1)}-${pad(raw.getDate())}`;
    return type === "datetime" ? `${d} ${pad(raw.getHours())}:${pad(raw.getMinutes())}` : d;
  }

  // Prisma 的 Decimal 是物件，直接寫進去會變成 "[object Object]"
  if (typeof raw === "object" && raw !== null && "toString" in raw) {
    const n = Number(raw.toString());
    return Number.isFinite(n) ? n : sanitizeSpreadsheetText(String(raw));
  }

  if (type === "number") {
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }

  return sanitizeSpreadsheetText(String(raw));
}

export interface ExportMeta {
  /**
   * 「資料範圍」那一列要顯示的文字。
   *
   * 報表中心是用日期區間查的，傳 `2026-01-01 ～ 2026-12-31` 這種字串；
   * 改善追蹤頁是用「狀態 + 關鍵字」篩的、**沒有日期區間**，傳的是篩選條件。
   * 這裡刻意不收 start／end 兩個欄位——沒有日期區間的匯出若被迫填一組日期，
   * 拿到檔案的人會以為資料只涵蓋那段期間。
   */
  rangeLabel: string;
  plantLabel: string;
  generatedBy: string;
  /** 附加在說明表的額外欄位，例如改善狀態與關鍵字這類篩選條件 */
  extraInfo?: [string, string][];
}

export async function buildWorkbook(
  data: Record<string, Record<string, unknown>[]>,
  meta: ExportMeta
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "職業安全衛生資訊管理平台";
  wb.created = new Date();

  // 第一張表放查詢條件，日後有人拿到檔案才知道這份資料的範圍是什麼
  const info = wb.addWorksheet("匯出說明");
  info.columns = [{ width: 16 }, { width: 46 }];
  const now = new Date();
  ([
    ["資料範圍", sanitizeSpreadsheetText(meta.rangeLabel)],
    ["統計廠區", sanitizeSpreadsheetText(meta.plantLabel)],
    ...(meta.extraInfo ?? []).map(([k, v]): [string, string] => [k, sanitizeSpreadsheetText(v)]),
    ["產出時間", `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`],
    ["產出人員", sanitizeSpreadsheetText(meta.generatedBy)],
    ["說明", "空白欄位代表該筆資料未填寫，不等於 0"],
  ] as [string, string][]).forEach(([k, v]) => {
    const row = info.addRow([k, v]);
    row.getCell(1).font = { bold: true };
  });

  for (const [module, spec] of Object.entries(SHEET_SPECS)) {
    const rows = data[module];
    if (!rows) continue;

    const ws = wb.addWorksheet(spec.title);
    ws.columns = spec.columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? 14 }));

    const header = ws.getRow(1);
    header.font = { bold: true };
    header.alignment = { vertical: "middle" };
    // 凍結標題列，幾千筆資料捲動時還看得到欄位名
    ws.views = [{ state: "frozen", ySplit: 1 }];

    for (const record of rows) {
      ws.addRow(
        Object.fromEntries(spec.columns.map((c) => [c.key, cellValue(record[c.key], c.type)]))
      );
    }

    // 自動篩選，拿到檔案的人可以直接篩
    if (rows.length > 0) {
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: spec.columns.length } };
    }
  }

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
