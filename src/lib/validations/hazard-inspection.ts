import { z } from "zod";
import {
  businessPlantIdSchema,
  optionalDateSchema,
  optionalLongText,
  optionalShortText,
  reportWeekSchema,
  reportYearSchema,
} from "./common";

export const HAZARD_STATUS_VALUES = ["待改善", "改善中", "已結案"] as const;

export const hazardInspectionSchema = z
  .object({
    plantId: businessPlantIdSchema,
    inspectionSource: z.string().trim().min(1, "檢查來源為必填").max(50, "檢查來源過長"),
    inspectionDate: z.coerce.date({ message: "請提供有效的檢查日期" }),
    inspectingAgency: optionalShortText("檢查機構／單位", 150),
    inspectorName: z.string().trim().min(1, "檢查人員姓名為必填").max(100, "檢查人員姓名過長"),
    hazardDescription: z.string().trim().min(1, "缺失與危害描述為必填").max(2000, "缺失與危害描述不可超過 2000 字元"),
    hazardType: z.string().trim().min(1, "危害類型為必填").max(100, "危害類型過長"),
    hazardLevel: z.string().trim().min(1, "危害等級為必填").max(100, "危害等級過長"),
    rootCause: optionalLongText("根本原因", 2000),
    correctiveAction: optionalLongText("矯正措施", 2000),
    preventiveAction: optionalLongText("預防措施", 2000),
    responsibleDept: z.string().trim().min(1, "責任部門為必填").max(100, "責任部門過長"),
    responsiblePerson: z.string().trim().min(1, "責任人姓名為必填").max(100, "責任人姓名過長"),
    targetCompletionDate: optionalDateSchema,
    actualCompletionDate: optionalDateSchema,
    status: z.enum(HAZARD_STATUS_VALUES, {
      message: "改善狀態必須為「待改善」、「改善中」或「已結案」",
    }),
    reportWeek: reportWeekSchema,
    reportYear: reportYearSchema,
  })
  .refine(
    (data) => {
      if (data.targetCompletionDate && data.inspectionDate) {
        return new Date(data.targetCompletionDate) >= new Date(data.inspectionDate);
      }
      return true;
    },
    {
      message: "預計完成日期必須大於或等於檢查日期",
      path: ["targetCompletionDate"],
    }
  );

export type HazardInspectionInput = z.infer<typeof hazardInspectionSchema>;
