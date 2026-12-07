import { z } from "zod";
import { ALL_PLANTS } from "@/lib/plants";

export const DICTIONARY_CATEGORIES = [
  "HAZARD_TYPE",
  "HAZARD_LEVEL",
  "TRAINING_TOPIC",
  "ACTION_TAKEN",
] as const;

export type DictionaryCategory = (typeof DICTIONARY_CATEGORIES)[number];

export const systemDictionarySchema = z.object({
  category: z.enum(DICTIONARY_CATEGORIES, {
    message: "字典分類不正確",
  }),
  value: z.string().trim().min(1, "字典值為必填").max(100, "字典值不可超過 100 字元"),
  plantId: z
    .string()
    .trim()
    .max(60)
    .optional()
    .nullable()
    .transform((v) => (v === "" ? null : v ?? null))
    .refine((v) => v === null || ALL_PLANTS.includes(v), `廠別必須為系統 ${ALL_PLANTS.length} 個廠區之一`),
  region: z.enum(["台灣", "大陸"], {
    message: "區域必須為「台灣」或「大陸」",
  }),
});

export const systemDictionaryPatchSchema = z.object({
  isActive: z.boolean({ message: "啟用狀態必須為布林值" }),
});

export type SystemDictionaryInput = z.infer<typeof systemDictionarySchema>;
