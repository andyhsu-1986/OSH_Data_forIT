import { z } from "zod";
import { effectiveIncidentLostDays } from "@/lib/metrics";
import {
  businessPlantIdSchema,
  optionalDateSchema,
  optionalLongText,
  optionalNonNegativeAmountSchema,
  optionalShortText,
  reportWeekSchema,
  reportYearSchema,
} from "./common";

const TIME_HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const optionalIncidentTimeSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .optional()
  .transform((v) => {
    const trimmed = typeof v === "string" ? v.trim() : "";
    return trimmed === "" ? null : trimmed;
  })
  .refine(
    (v) => v === null || TIME_HHMM_RE.test(v),
    "事故發生時間格式須為 HH:mm（例如 14:30）"
  );

export const occupationalIncidentSchema = z.object({
  plantId: businessPlantIdSchema,
  incidentLevel: z.enum(["虛驚", "輕傷", "失能", "死亡"], {
    message: "事件等級必須為「虛驚」、「輕傷」、「失能」或「死亡」",
  }),
  incidentDate: z.coerce.date({ message: "請提供有效的發生日期" }),
  incidentTime: optionalIncidentTimeSchema,
  department: z.string().trim().min(1, "發生部門為必填").max(100, "發生部門過長"),
  hazardCategory: z.string().trim().min(1, "危害類別為必填").max(100, "危害類別過長"),
  agent: z.string().trim().min(1, "媒介物為必填").max(150, "媒介物過長"),
  description: z.string().trim().min(1, "事故事實描述為必填").max(2000, "事故事實描述不可超過 2000 字元"),
  rootCause: optionalLongText("根本原因", 2000),
  injuredPart: optionalShortText("受傷部位", 150),
  preventiveAction: optionalLongText("防範對策", 2000),
  targetDate: optionalDateSchema,
  actualDate: optionalDateSchema,
  penaltyDesc: optionalLongText("處罰描述", 1000),
  penaltyAmount: optionalNonNegativeAmountSchema,
  disabledDays: z.coerce
    .number()
    .finite("失能損失日數必須為有效數字")
    .int("失能損失日數必須為整數")
    .min(0, "失能損失日數不可小於 0")
    .max(6000, "失能損失日數不可超過 6000 天")
    .default(0)
    .optional(),
  reportWeek: reportWeekSchema,
  reportYear: reportYearSchema,
}).transform((data) => ({
  ...data,
  disabledDays: effectiveIncidentLostDays(data.incidentLevel, data.disabledDays),
}));

export type OccupationalIncidentInput = z.infer<typeof occupationalIncidentSchema>;
