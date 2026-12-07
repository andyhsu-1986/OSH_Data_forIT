/**
 * 週報解析的統籌層：把讀 Excel 與前面那些純邏輯串起來。
 *
 * 一次處理一個檔案、一個廠、一個年度。廠別由使用者指定，不做自動判讀
 * （檔案裡的廠名寫法與 plants.json 對不上，且有一份的標題還是範本佔位字
 *  「台泥 某某 廠」，猜了反而危險）。
 */

import ExcelJS from "exceljs";
import { cellText, parseDate } from "./cells";
import {
  matchSheet, findHeaderRow, mapHeaders, extractRows,
  type FormType, type SkipReason,
} from "./layout";
import { mapHazardRow, mapContractorRow, mapTrainingRow, type RowIssue } from "./mapping";
import { inspectZipArchive } from "./zipGuard";

/** 讀取上限。實測單一分頁最多六百多列，一萬列已遠超實際需要 */
const MAX_ROWS = 10_000;
const MAX_COLS = 60;
const MAX_SHEETS = 50;
const MAX_CELL_CHARS = 2_000;

export interface ParsedRow {
  /** Excel 上的列號，讓使用者對得回原始檔案 */
  rowNumber: number;
  record: Record<string, unknown>;
  issues: RowIssue[];
}

export interface ParsedSheet {
  sheetName: string;
  form: FormType;
  rows: ParsedRow[];
  skipped: { rowNumber: number; reason: SkipReason }[];
}

export interface ParseResult {
  plantId: string;
  year: number;
  sheets: ParsedSheet[];
  /** 刻意略過的分頁（職災、人力月報、統計表）*/
  skippedSheets: string[];
  /** 認不得的分頁 —— 可能是新格式，要讓使用者知道 */
  unknownSheets: string[];
  /** 找不到標題列的分頁 */
  noHeaderSheets: string[];
}

const MAPPERS: Record<FormType, typeof mapHazardRow> = {
  hazard: mapHazardRow,
  contractor: mapContractorRow,
  training: mapTrainingRow,
};

function toGrid(ws: ExcelJS.Worksheet): string[][] {
  const grid: string[][] = [];
  // rowCount 不可信：有些分頁整張表都套了格式，會回報一百多萬列
  const rowLimit = Math.min(ws.rowCount, MAX_ROWS);
  const colLimit = Math.min(ws.columnCount, MAX_COLS);
  for (let r = 1; r <= rowLimit; r++) {
    const row = ws.getRow(r);
    const cells: string[] = [];
    for (let c = 1; c <= colLimit; c++) {
      const txt = cellText(row.getCell(c).value);
      cells.push(txt.length > MAX_CELL_CHARS ? txt.slice(0, MAX_CELL_CHARS) : txt);
    }
    grid.push(cells);
  }
  return grid;
}

const yearOf = (text: string): number | null => parseDate(text)?.getFullYear() ?? null;

export async function parseWeeklyReport(
  buffer: ArrayBuffer,
  plantId: string,
  year: number
): Promise<ParseResult> {
  // 先檢查 ZIP 未壓縮大小與項目數，防禦畸形壓縮檔耗盡記憶體
  inspectZipArchive(buffer);

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  if (wb.worksheets.length > MAX_SHEETS) {
    throw new Error(`工作表數量（${wb.worksheets.length}）超過上限（${MAX_SHEETS}）`);
  }

  const result: ParseResult = {
    plantId, year, sheets: [], skippedSheets: [], unknownSheets: [], noHeaderSheets: [],
  };

  for (const ws of wb.worksheets) {
    const match = matchSheet(ws.name);

    if (match === null) { result.skippedSheets.push(ws.name); continue; }
    if (match === undefined) { result.unknownSheets.push(ws.name); continue; }

    const grid = toGrid(ws);
    const headerRow = findHeaderRow(grid);
    if (headerRow < 0) { result.noHeaderSheets.push(ws.name); continue; }

    const headers = mapHeaders(grid[headerRow]);
    const dateCol = [...headers.entries()].find(([name]) => name.includes("日期"))?.[1];
    if (dateCol === undefined) { result.noHeaderSheets.push(ws.name); continue; }

    const { rows, skipped } = extractRows(
      grid, headerRow, dateCol,
      (text) => parseDate(text) !== null,
      { targetYear: year, getYear: yearOf }
    );

    const mapper = MAPPERS[match.form];
    const parsed: ParsedRow[] = rows.map((r) => {
      const { record, issues } = mapper(r.cells, headers, match.preset);
      // 廠別一律用使用者指定的值，不採信檔案裡的「廠域」欄
      return { rowNumber: r.rowNumber, record: { ...record, plantId }, issues };
    });

    result.sheets.push({ sheetName: ws.name, form: match.form, rows: parsed, skipped });
  }

  return result;
}

export interface ParseSummary {
  /** 可直接匯入的筆數（沒有 error） */
  ready: number;
  /** 有 error、不能匯入的筆數 */
  blocked: number;
  /** 有 warning 但仍可匯入的筆數 */
  withWarnings: number;
  byForm: Record<string, { ready: number; blocked: number }>;
  skippedByReason: Record<string, number>;
  /** 不在對照表裡的分類值，讓使用者一次看完 */
  unknownValues: string[];
}

export function summarise(result: ParseResult): ParseSummary {
  const summary: ParseSummary = {
    ready: 0, blocked: 0, withWarnings: 0,
    byForm: {}, skippedByReason: {}, unknownValues: [],
  };
  const unknown = new Set<string>();

  for (const sheet of result.sheets) {
    summary.byForm[sheet.form] ??= { ready: 0, blocked: 0 };
    for (const row of sheet.rows) {
      const hasError = row.issues.some((i) => i.severity === "error");
      if (hasError) {
        summary.blocked++;
        summary.byForm[sheet.form].blocked++;
      } else {
        summary.ready++;
        summary.byForm[sheet.form].ready++;
        if (row.issues.length > 0) summary.withWarnings++;
      }
      for (const issue of row.issues) {
        const m = issue.message.match(/「(.+?)」不在對照表中/);
        if (m) unknown.add(m[1]);
      }
    }
    for (const s of sheet.skipped) {
      summary.skippedByReason[s.reason] = (summary.skippedByReason[s.reason] ?? 0) + 1;
    }
  }

  summary.unknownValues = [...unknown].sort();
  return summary;
}
