import { z } from "zod";
import { ALL_PLANTS } from "@/lib/plants";

/** 業務紀錄的廠別欄位：必須屬於系統廠區清單，杜絕傳入 "HQ" 或任意字串污染資料 */
export const businessPlantIdSchema = z
  .string()
  .trim()
  .min(1, "廠別為必填")
  .max(60, "廠別長度超過上限")
  .refine((v) => ALL_PLANTS.includes(v), `廠別必須為系統設定的 ${ALL_PLANTS.length} 個廠區之一`);

/** 權限管理用的廠別欄位：總處可為 "HQ"，廠區帳號須屬於系統廠區清單 */
export const permissionPlantIdSchema = z
  .string()
  .trim()
  .min(1, "所屬廠區為必填")
  .max(60, "所屬廠區長度超過上限")
  .refine((v) => v === "HQ" || ALL_PLANTS.includes(v), `所屬廠區必須為「總處」或系統 ${ALL_PLANTS.length} 個廠區之一`);

/** Zod 4 相容選填日期：空字串與 undefined 統一轉為 null，避免 new Date("") 驗成 Invalid Date */
export const optionalDateSchema = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.coerce.date({ message: "請提供有效的日期格式" }).nullable().optional()
);

/** 選填非負金額（允許空白、null、數字或數字字串，拒絕 Infinity／NaN／負數與超大值） */
export const optionalNonNegativeAmountSchema = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((val) => (val !== null && val !== undefined && val !== "" ? Number(val) : null))
  .refine(
    (val) => val === null || (Number.isFinite(val) && val >= 0 && val <= 1_000_000_000),
    "金額必須為 0 至 10 億之間的有效數字"
  );

/** 選填長文字（描述、原因、對策等），防超長字串造成資料庫與 AuditLog 膨脹 */
export const optionalLongText = (label: string, max = 2000) =>
  z
    .string()
    .trim()
    .max(max, `${label}不可超過 ${max} 個字元`)
    .optional()
    .nullable()
    .transform((v) => (v === "" ? null : v ?? null));

/** 選填短文字（名稱、部門、地點等） */
export const optionalShortText = (label: string, max = 100) =>
  z
    .string()
    .trim()
    .max(max, `${label}不可超過 ${max} 個字元`)
    .optional()
    .nullable()
    .transform((v) => (v === "" ? null : v ?? null));

export const reportWeekSchema = z.coerce.number().int().min(1).max(53).optional();
export const reportYearSchema = z.coerce.number().int().min(2000).max(2100).optional();
