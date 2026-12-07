import { z } from "zod";
import { isFineAction } from "@/lib/contractorRules";
import {
  businessPlantIdSchema,
  optionalDateSchema,
  optionalLongText,
  optionalNonNegativeAmountSchema,
  optionalShortText,
  reportWeekSchema,
  reportYearSchema,
} from "./common";

export const contractorViolationSchema = z
  .object({
    plantId: businessPlantIdSchema,
    violationDate: z.coerce.date({ message: "請提供有效的違規日期" }),
    contractorName: z.string().trim().min(1, "承攬商名稱為必填").max(150, "承攬商名稱不可超過 150 字元"),
    workArea: optionalShortText("違規作業區域", 200),
    violationDetail: z.string().trim().min(1, "違規細節描述為必填").max(2000, "違規細節描述不可超過 2000 字元"),
    actionTaken: z.string().trim().min(1, "處置措施為必填").max(100, "處置措施過長"),
    fineAmount: optionalNonNegativeAmountSchema,
    improvementPlan: optionalLongText("改善計畫", 2000),
    improvementDeadline: optionalDateSchema,
    reportWeek: reportWeekSchema,
    reportYear: reportYearSchema,
  })
  .refine(
    (data) => {
      if (isFineAction(data.actionTaken)) {
        return data.fineAmount !== null && data.fineAmount > 0;
      }
      return true;
    },
    {
      message: "處置措施包含「罰款」或「罰金」時，須填寫大於 0 的罰款金額",
      path: ["fineAmount"],
    }
  );

export type ContractorViolationInput = z.infer<typeof contractorViolationSchema>;
