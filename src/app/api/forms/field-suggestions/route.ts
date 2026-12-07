import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth-helpers";
import { resolveSinglePlantSuggestionScope } from "@/lib/fieldSuggestionsScope";
import { serverError } from "@/lib/api-error";

const EMPTY_DATA = {
  departments: [] as string[],
  responsiblePersons: [] as string[],
  inspectors: [] as string[],
  agents: [] as string[],
  workAreas: [] as string[],
  trainers: [] as string[],
  locations: [] as string[],
};

function topDistinct(values: Array<string | null | undefined>, limit = 12): string[] {
  const counts = new Map<string, number>();
  for (const raw of values) {
    const v = (raw ?? "").trim();
    if (!v) continue;
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hant"))
    .slice(0, limit)
    .map(([v]) => v);
}

/**
 * GET /api/forms/field-suggestions?plantId=...
 *
 * 回傳「單一廠區」近期最常使用之部門、責任人、檢查人員、媒介物、作業區域、講師與訓練地點，
 * 供五大表單快選 Chips 使用，減少重複打字與部門名稱拼寫分歧。
 *
 * 嚴格各廠切開、絕不跨廠共用：
 * - 廠區帳號一律鎖定自己所屬廠區。
 * - 總處帳號須明確指定單一廠區才回傳該廠常用值；未選廠區時回傳空陣列。
 */
export async function GET(req: NextRequest) {
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;

  try {
    const targetPlant = resolveSinglePlantSuggestionScope(
      authCtx,
      req.nextUrl.searchParams.get("plantId")
    );

    if (!targetPlant) {
      return NextResponse.json({ success: true, data: EMPTY_DATA });
    }

    const whereSinglePlant = { plantId: targetPlant, voidedAt: null };

    const [hazards, incidents, violations, trainings] = await Promise.all([
      prisma.hazardInspection.findMany({
        where: whereSinglePlant,
        select: { responsibleDept: true, responsiblePerson: true, inspectorName: true },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      prisma.occupationalIncident.findMany({
        where: whereSinglePlant,
        select: { department: true, agent: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.contractorViolation.findMany({
        where: whereSinglePlant,
        select: { workArea: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.safetyTrainingRecord.findMany({
        where: whereSinglePlant,
        select: { organizingDept: true, trainer: true, trainingLocation: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        departments: topDistinct([
          ...hazards.map((h) => h.responsibleDept),
          ...trainings.map((t) => t.organizingDept),
          ...incidents.map((i) => i.department),
        ]),
        responsiblePersons: topDistinct(hazards.map((h) => h.responsiblePerson)),
        inspectors: topDistinct(hazards.map((h) => h.inspectorName)),
        agents: topDistinct(incidents.map((i) => i.agent)),
        workAreas: topDistinct(violations.map((v) => v.workArea)),
        trainers: topDistinct(trainings.map((t) => t.trainer)),
        locations: topDistinct(trainings.map((t) => t.trainingLocation)),
      },
    });
  } catch (error: unknown) {
    return serverError("forms/field-suggestions/GET", error);
  }
}
