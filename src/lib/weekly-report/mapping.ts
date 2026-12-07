/**
 * 週報欄位 → 資料庫欄位的對應。
 *
 * 欄位別名來自實際盤點 45 份週報的標題列：核心欄位在 89～92 份裡都一致，
 * 少數別名（問題描述、责任人、预计…）來自格式不同的那一份。
 *
 * 對不到的欄位一律略過，不硬塞；缺少必填欄位的列會被標記，
 * 由匯入預覽頁列出來讓使用者決定，不會安靜地寫進資料庫。
 */

import { parseDate, parseNumber } from "./cells";
import { normalizeHazardLevel, type NormalizeResult } from "./normalize";
import { ACTION_TAKEN_OPTIONS } from "@/data/formOptions";

export interface RowIssue {
  field: string;
  /** 給人看的說明，會直接顯示在預覽頁 */
  message: string;
  severity: "error" | "warning";
}

export interface MappedRow {
  record: Record<string, unknown>;
  issues: RowIssue[];
}

/** 欄位別名。比對時會先去掉空白與括號內容 */
type Alias = string[];

const HAZARD_FIELDS: Record<string, Alias> = {
  inspectionDate: ["檢查日期"],
  inspectingAgency: ["檢查單位", "發現來源"],
  inspectorName: ["檢查人", "發現人"],
  hazardDescription: ["隱患描述", "問題描述"],
  hazardType: ["隱患類型"],
  hazardLevel: ["隱患等級", "隱患評估"],
  rootCause: ["根本原因"],
  correctiveAction: ["矯正措施"],
  preventiveAction: ["預防措施"],
  responsibleDept: ["負責部門"],
  responsiblePerson: ["負責人", "责任人", "責任人"],
  targetCompletionDate: ["預計完成日期", "预计"],
  actualCompletionDate: ["實際完成日期"],
};

const CONTRACTOR_FIELDS: Record<string, Alias> = {
  violationDate: ["違規日期"],
  contractorName: ["承攬商名稱"],
  violationDetail: ["違規情形"],
  // 原文保留在 improvementPlan，actionTaken 另外歸類成系統選項
  improvementPlan: ["違規處置及改善方式"],
};

const TRAINING_FIELDS: Record<string, Alias> = {
  trainingDate: ["訓練日期"],
  trainingTopic: ["訓練主題"],
  trainingContent: ["訓練內容"],
  organizingDept: ["主辦部門"],
  targetAudience: ["訓練對象"],
  attendeeCount: ["訓練人數"],
  durationHours: ["該堂時數"],
};

/** 標題列的欄名帶括號說明（「矯正措施(當下改善之方式)」），比對時去掉 */
function stripNote(name: string): string {
  return name.replace(/\s+/g, "").replace(/[（(].*?[）)]/g, "");
}

function findColumn(headers: Map<string, number>, aliases: Alias): number | undefined {
  for (const [name, idx] of headers) {
    const bare = stripNote(name);
    if (aliases.some((a) => bare === stripNote(a))) return idx;
  }
  return undefined;
}

function readText(cells: string[], headers: Map<string, number>, aliases: Alias): string {
  const i = findColumn(headers, aliases);
  return i === undefined ? "" : (cells[i] ?? "").trim();
}

/**
 * 從處置文字裡抓罰款金額。
 *
 * 一定要錨定在「罰」字附近：處置文字常寫成
 * 「罰款5000元並召集該承攬商實施教育訓練10小時」，
 * 若只抓第一組數字，會把訓練時數 10 當成罰款。
 */
export function extractFine(text: string): number | null {
  const m = text.replace(/,/g, "").match(/罰[款單金]?[^0-9]{0,6}(\d+)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * 把自由文字的處置方式歸類成系統選項。
 * 原文不會遺失，仍完整保留在 improvementPlan。
 */
export function classifyAction(text: string): string {
  if (/罰[款單金]|開罰/.test(text)) return "罰款";
  if (/終止|解約|退場/.test(text)) return "終止承攬合約";
  if (/停工|停止作業/.test(text)) return "停工改善";
  if (/書面|開立單|警告單/.test(text)) return "書面警告";
  if (/口頭|當場告誡|現場宣導/.test(text)) return "口頭警告";
  return ACTION_TAKEN_OPTIONS[ACTION_TAKEN_OPTIONS.length - 1]; // 其他
}

function requireText(
  value: string,
  field: string,
  label: string,
  issues: RowIssue[]
): string {
  if (!value) issues.push({ field, message: `缺少${label}`, severity: "error" });
  return value;
}

function requireDate(
  raw: string,
  field: string,
  label: string,
  issues: RowIssue[]
): Date | null {
  const d = parseDate(raw);
  if (!d) issues.push({ field, message: raw ? `${label}「${raw}」無法解析` : `缺少${label}`, severity: "error" });
  return d;
}

/** 正規化結果轉成要存的值，並把未知寫法記成待處理 */
function applyNormalized(
  result: NormalizeResult,
  field: string,
  label: string,
  issues: RowIssue[]
): string | null {
  if (result.status === "ok") return result.value;
  if (result.status === "unclassified") {
    issues.push({ field, message: `未填寫${label}`, severity: "warning" });
    return null;
  }
  issues.push({ field, message: `${label}「${result.raw}」不在對照表中`, severity: "warning" });
  return null;
}

export function mapHazardRow(
  cells: string[],
  headers: Map<string, number>,
  preset: Record<string, string>
): MappedRow {
  const issues: RowIssue[] = [];
  const get = (aliases: Alias) => readText(cells, headers, aliases);

  const inspectionDate = requireDate(get(HAZARD_FIELDS.inspectionDate), "inspectionDate", "檢查日期", issues);
  const actual = parseDate(get(HAZARD_FIELDS.actualCompletionDate));

  // 危害等級在資料庫是必填，而且是排優先順序的依據：
  // 缺了它的缺失無法判斷該不該立刻處理，所以擋下整列而不是塞一個假值。
  const level = applyNormalized(
    normalizeHazardLevel(get(HAZARD_FIELDS.hazardLevel)), "hazardLevel", "危害等級", issues
  );
  if (level === null) {
    for (const issue of issues) {
      if (issue.field === "hazardLevel") issue.severity = "error";
    }
  }

  const record: Record<string, unknown> = {
    ...preset,
    inspectionDate,
    inspectingAgency: get(HAZARD_FIELDS.inspectingAgency) || null,
    inspectorName: get(HAZARD_FIELDS.inspectorName),
    hazardDescription: requireText(get(HAZARD_FIELDS.hazardDescription), "hazardDescription", "隱患描述", issues),
    hazardType: get(HAZARD_FIELDS.hazardType),
    hazardLevel: level,
    rootCause: get(HAZARD_FIELDS.rootCause) || null,
    correctiveAction: get(HAZARD_FIELDS.correctiveAction) || null,
    preventiveAction: get(HAZARD_FIELDS.preventiveAction) || null,
    responsibleDept: get(HAZARD_FIELDS.responsibleDept),
    responsiblePerson: get(HAZARD_FIELDS.responsiblePerson),
    targetCompletionDate: parseDate(get(HAZARD_FIELDS.targetCompletionDate)),
    actualCompletionDate: actual,
    // 週報沒有「狀態」欄，用有沒有填實際完成日期推導。
    // 這是唯一合理的依據，也跟改善追蹤頁的結案定義一致。
    status: actual ? "已結案" : "待改善",
  };

  return { record, issues };
}

export function mapContractorRow(
  cells: string[],
  headers: Map<string, number>,
  preset: Record<string, string>
): MappedRow {
  const issues: RowIssue[] = [];
  const get = (aliases: Alias) => readText(cells, headers, aliases);

  const handling = get(CONTRACTOR_FIELDS.improvementPlan);
  const fine = extractFine(handling);

  const record: Record<string, unknown> = {
    ...preset,
    violationDate: requireDate(get(CONTRACTOR_FIELDS.violationDate), "violationDate", "違規日期", issues),
    contractorName: requireText(get(CONTRACTOR_FIELDS.contractorName), "contractorName", "承攬商名稱", issues),
    violationDetail: requireText(get(CONTRACTOR_FIELDS.violationDetail), "violationDetail", "違規情形", issues),
    actionTaken: classifyAction(handling),
    fineAmount: fine,
    improvementPlan: handling || null,
  };

  if (handling && fine === null && /罰/.test(handling)) {
    issues.push({ field: "fineAmount", message: `處置寫了罰款但抓不到金額：「${handling.slice(0, 20)}」`, severity: "warning" });
  }

  return { record, issues };
}

export function mapTrainingRow(
  cells: string[],
  headers: Map<string, number>,
  preset: Record<string, string>
): MappedRow {
  const issues: RowIssue[] = [];
  const get = (aliases: Alias) => readText(cells, headers, aliases);

  const attendees = parseNumber(get(TRAINING_FIELDS.attendeeCount));
  const hours = parseNumber(get(TRAINING_FIELDS.durationHours));

  if (attendees === null) {
    issues.push({ field: "attendeeCount", message: "缺少參訓人數", severity: "error" });
  } else if (!Number.isInteger(attendees) || attendees <= 0 || attendees > 100_000) {
    issues.push({ field: "attendeeCount", message: `參訓人數「${attendees}」必須為正整數`, severity: "error" });
  }

  if (hours === null) {
    issues.push({ field: "durationHours", message: "缺少該堂時數", severity: "error" });
  } else if (hours <= 0 || hours > 1_000) {
    issues.push({ field: "durationHours", message: `該堂時數「${hours}」必須為大於 0 且不超過 1000 的數字`, severity: "error" });
  }

  // 總人時數一律重算，不採用檔案裡的值。
  // 系統規則是「總人時數 = 參訓人數 × 時數」且唯讀，檔案裡的可能是手改過的。
  const total =
    attendees !== null && hours !== null && attendees > 0 && hours > 0
      ? Number((attendees * hours).toFixed(2))
      : null;
  const fileTotal = parseNumber(get(["訓練人時數"]));
  if (total !== null && fileTotal !== null && Math.abs(total - fileTotal) > 0.01) {
    issues.push({
      field: "totalManHours",
      message: `檔案的總人時數 ${fileTotal} 與「${attendees} 人 × ${hours} 小時 = ${total}」不符，以計算值為準`,
      severity: "warning",
    });
  }

  const record: Record<string, unknown> = {
    ...preset,
    trainingDate: requireDate(get(TRAINING_FIELDS.trainingDate), "trainingDate", "訓練日期", issues),
    trainingTopic: requireText(get(TRAINING_FIELDS.trainingTopic), "trainingTopic", "訓練主題", issues),
    trainingContent: get(TRAINING_FIELDS.trainingContent) || null,
    organizingDept: get(TRAINING_FIELDS.organizingDept),
    attendeeCount: attendees,
    durationHours: hours,
    totalManHours: total,
  };

  // 分頁本身沒標明對象時（有一份週報是這樣），改用資料列的欄位
  if (!record.targetAudience) {
    record.targetAudience = get(TRAINING_FIELDS.targetAudience) || null;
    if (!record.targetAudience) {
      issues.push({ field: "targetAudience", message: "無法判斷訓練對象（員工／承攬商）", severity: "error" });
    }
  }

  return { record, issues };
}
