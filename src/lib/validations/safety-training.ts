import { z } from "zod";
import {
  businessPlantIdSchema,
  optionalLongText,
  optionalShortText,
  reportWeekSchema,
  reportYearSchema,
} from "./common";

export const safetyTrainingRecordSchema = z
  .object({
    plantId: businessPlantIdSchema,
    targetAudience: z.string().trim().min(1, "參訓對象為必填").max(50, "參訓對象過長"),
    trainingDate: z.coerce.date({ message: "請提供有效的訓練日期" }),
    trainingTopic: z.string().trim().min(1, "訓練主題為必填").max(200, "訓練主題不可超過 200 字元"),
    trainingContent: optionalLongText("訓練內容", 2000),
    organizingDept: z.string().trim().min(1, "主辦部門為必填").max(100, "主辦部門過長"),
    trainer: optionalShortText("講師／訓練機構", 100),
    trainingLocation: optionalShortText("訓練地點", 200),
    attendeeCount: z.coerce
      .number({ message: "參訓人數必須為數字" })
      .finite("參訓人數必須為有效數字")
      .int("參訓人數必須為整數")
      .positive("參訓人數必須大於零")
      .max(100_000, "參訓人數超出合理上限"),
    durationHours: z.coerce
      .number({ message: "訓練時數必須為數字" })
      .finite("訓練時數必須為有效數字")
      .positive("訓練時數必須大於零")
      .max(1_000, "單次訓練時數不可超過 1000 小時"),
    reportWeek: reportWeekSchema,
    reportYear: reportYearSchema,
  })
  .transform((data) => ({
    ...data,
    // 系統自動計算總人時數 totalManHours
    totalManHours: Number((data.attendeeCount * data.durationHours).toFixed(2)),
  }));

export type SafetyTrainingRecordInput = z.infer<typeof safetyTrainingRecordSchema>;
