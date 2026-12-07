import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  requireAuth,
  requireRecordWriteAccess,
  buildPlantWhereFilter,
  canAccessPlant,
  writeAuditLog,
} from "@/lib/auth-helpers";
import { businessPlantIdSchema, reportWeekSchema, reportYearSchema } from "@/lib/validations/common";
import { serverError } from "@/lib/api-error";
import { z } from "zod";

const WEEKLY_MODULES = ["hazard", "contractor", "training", "incident"] as const;

const confirmSchema = z.object({
  plantId: businessPlantIdSchema,
  reportYear: reportYearSchema.refine((v) => v !== undefined, "申報年度為必填"),
  reportWeek: reportWeekSchema.refine((v) => v !== undefined, "申報週次為必填"),
  module: z.enum(WEEKLY_MODULES, { message: "模組不正確" }),
});

/**
 * GET /api/weekly-confirmations?year=2026&week=48&plantId=...
 * 查詢某年度／週次的「零通報簽認」紀錄（嚴格依廠區隔離）。
 */
export async function GET(req: NextRequest) {
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;

  try {
    const params = req.nextUrl.searchParams;
    const wherePlant = buildPlantWhereFilter(authCtx, params.get("plantId"));
    const year = Number(params.get("year"));
    const week = Number(params.get("week"));

    const where: Record<string, unknown> = { ...wherePlant };
    if (Number.isInteger(year) && year >= 2000 && year <= 2100) where.reportYear = year;
    if (Number.isInteger(week) && week >= 1 && week <= 53) where.reportWeek = week;

    const data = await prisma.weeklyReportConfirmation.findMany({
      where,
      orderBy: [{ reportYear: "desc" }, { reportWeek: "desc" }, { confirmedAt: "desc" }],
      take: 500,
    });

    return NextResponse.json({ success: true, count: data.length, data });
  } catch (error: unknown) {
    return serverError("weekly-confirmations/GET", error);
  }
}

/**
 * POST /api/weekly-confirmations
 * 廠區填報員／總處簽認「本週該模組確認無新增案件（零通報）」，
 * 讓總處能清楚區分「零缺失／平安無事」與「尚未填報」。
 */
export async function POST(req: NextRequest) {
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;
  const writeDenied = requireRecordWriteAccess(authCtx);
  if (writeDenied) return writeDenied;

  try {
    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return NextResponse.json({ success: false, error: "請求內容格式不正確" }, { status: 400 });
    }
    const parsed = confirmSchema.parse(rawBody);
    const reportYear = parsed.reportYear!;
    const reportWeek = parsed.reportWeek!;

    if (!canAccessPlant(authCtx, parsed.plantId)) {
      return NextResponse.json({ success: false, error: "權限不足：無法代其他廠區簽認" }, { status: 403 });
    }

    const existing = await prisma.weeklyReportConfirmation.findUnique({
      where: {
        plantId_reportYear_reportWeek_module: {
          plantId: parsed.plantId,
          reportYear,
          reportWeek,
          module: parsed.module,
        },
      },
    });

    if (existing) {
      return NextResponse.json({ success: true, data: existing, alreadyConfirmed: true });
    }

    const created = await prisma.weeklyReportConfirmation.create({
      data: {
        plantId: parsed.plantId,
        reportYear,
        reportWeek,
        module: parsed.module,
        confirmedBy: authCtx.email,
      },
    });

    void writeAuditLog({
      action: "CREATE",
      entity: "WeeklyReportConfirmation",
      entityId: created.id,
      performedBy: authCtx.email,
      after: created as unknown as Record<string, unknown>,
      ip: req.headers.get("x-forwarded-for"),
    });

    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: error.issues[0]?.message ?? "驗證失敗" },
        { status: 400 }
      );
    }
    return serverError("weekly-confirmations/POST", error);
  }
}
