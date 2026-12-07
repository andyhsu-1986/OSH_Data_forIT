import { z } from "zod";
import { businessPlantIdSchema } from "./common";

const certCountSchema = z.coerce
  .number()
  .finite("人數必須為有效數字")
  .int("人數必須為整數")
  .min(0, "人數不可小於 0")
  .max(10_000, "人數超出合理上限")
  .default(0);

const optionalWorkManHoursSchema = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((v) => (v === null || v === undefined || v === "" ? null : Number(v)))
  .refine(
    (v) => v === null || (Number.isFinite(v) && v >= 0 && v <= 50_000_000),
    "當月工作總工時必須為 0 至 50,000,000 之間的有效數字"
  );

export const monthlyHSEPersonnelSchema = z.object({
  reportMonth: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "申報月份格式必須為 YYYY-MM（例如：2026-07）"),
  plantId: businessPlantIdSchema,
  // 事業類別：台灣法規第一類/第二類/第三類，大陸廠區可不填
  businessCategory: z.string().trim().max(50, "事業類別過長").optional().default(""),
  requiredCount: z.coerce
    .number({ message: "應配置人數必須為數字" })
    .finite("應配置人數必須為有效數字")
    .int("應配置人數必須為整數")
    .min(0, "應配置人數不可小於 0")
    .max(10_000, "應配置人數超出合理上限"),
  actualCount: z.coerce
    .number({ message: "實際配置人數必須為數字" })
    .finite("實際配置人數必須為有效數字")
    .int("實際配置人數必須為整數")
    .min(0, "實際配置人數不可小於 0")
    .max(10_000, "實際配置人數超出合理上限"),
  // 台灣法規證照
  certJiaYe: certCountSchema,
  certYiYe: certCountSchema,
  certBingYe: certCountSchema,
  certJiaAn: certCountSchema,
  certJiaWei: certCountSchema,
  certYiYuan: certCountSchema,
  certNurse: certCountSchema,
  certFireManager: certCountSchema,
  // 中國法規安全生產證照
  certCnSeniorEngineer: certCountSchema,
  certCnMidEngineer: certCountSchema,
  certCnJuniorEngineer: certCountSchema,
  certCnSafetyB: certCountSchema,
  certCnSafetyC: certCountSchema,
  totalWorkManHours: optionalWorkManHoursSchema,
});

export type MonthlyHSEPersonnelInput = z.infer<typeof monthlyHSEPersonnelSchema>;
