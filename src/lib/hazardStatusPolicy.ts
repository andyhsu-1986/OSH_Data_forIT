import { z } from "zod";
import { classifyImprovementLevel, type ImprovementLevel } from "@/lib/improvementLevel";
import { optionalDateSchema } from "@/lib/validations/common";

/** 缺失改善狀態更新（一般進度更新／結案） */
export const hazardProgressSchema = z
  .object({
    action: z.literal("update").optional().default("update"),
    status: z.enum(["改善中", "已結案"], {
      message: "狀態只能更新為「改善中」或「已結案」",
    }),
    actualCompletionDate: optionalDateSchema,
    correctiveAction: z
      .string()
      .trim()
      .min(1, "請填寫改善方式")
      .max(2000, "改善方式不可超過 2000 字元"),
  })
  .refine(
    (d) => (d.status === "已結案" ? d.actualCompletionDate != null : true),
    {
      message: "狀態設為「已結案」時，必須填寫實際完成日期",
      path: ["actualCompletionDate"],
    }
  );

/** 已結案缺失退回重改（僅限總處管理員與所屬廠區主管） */
export const hazardReopenSchema = z.object({
  action: z.literal("reopen"),
  reopenReason: z
    .string()
    .trim()
    .min(5, "請填寫退回理由（至少 5 個字元）")
    .max(500, "退回理由不可超過 500 字元"),
});

export interface ClosureQualityEvaluation {
  level: ImprovementLevel;
  specific: boolean;
  plannedOnly: boolean;
  isLowQualityHighRisk: boolean;
  warningMessage: string | null;
}

/**
 * 高風險缺失結案品質卡控（不強制鎖死，但對尚未完工語態、A 級表面結案或籠統描述給出醒目警示並要求二次確認）。
 */
export function evaluateClosureQuality(
  hazardLevel: string,
  correctiveAction: string,
  preventiveAction?: string | null
): ClosureQualityEvaluation {
  const { level, specific, plannedOnly } = classifyImprovementLevel(
    correctiveAction,
    preventiveAction
  );
  const isHighRisk = hazardLevel.trim().startsWith("高");
  const isLowQualityHighRisk = isHighRisk && (plannedOnly || level === "A" || !specific);

  if (!isLowQualityHighRisk) {
    return { level, specific, plannedOnly, isLowQualityHighRisk: false, warningMessage: null };
  }

  const warningMessage = plannedOnly
    ? "此筆為「高風險重大違規」，但改善內容看起來仍處於規劃、建議、請購或安排中階段，尚未實際完工。請確認現場已完成改善並更新實作結果後再結案。"
    : level === "A"
      ? "此筆為「高風險重大違規」，但改善方式目前偏向「A 表面結案」（如口頭提醒、宣導或僅恢復原狀）。建議補充具體工程改善、防護裝置或管理控制作為後再結案。"
      : "此筆為「高風險重大違規」，但改善方式描述偏籠統，較難從文字佐證具體落實作為。建議寫明實際改善設備與控制措施後再結案。";

  return {
    level,
    specific,
    plannedOnly,
    isLowQualityHighRisk: true,
    warningMessage,
  };
}
