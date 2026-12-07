import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  requireAuth,
  requireRecordWriteAccess,
  buildPlantWhereFilter,
  canAccessPlant,
  writeAuditLog,
} from "@/lib/auth-helpers";
import { monthlyHSEPersonnelSchema } from "@/lib/validations/monthly-hse";
import { evaluateReportMonthAvailability } from "@/lib/monthlyReportWindow";
import { serverError } from "@/lib/api-error";
import { parsePageParams, buildPageMeta } from "@/lib/pagination";
import { ZodError } from "zod";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function GET(req: NextRequest) {
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;
  try {
    const params = req.nextUrl.searchParams;
    const wherePlant = buildPlantWhereFilter(authCtx, params.get("plantId"));
    const pageParams = parsePageParams(params);
    const includeVoided = authCtx.isHeadquarters && params.get("includeVoided") === "1";

    const reportMonth = params.get("reportMonth")?.trim();
    const start = params.get("start")?.trim();
    const end = params.get("end")?.trim();
    const q = params.get("q")?.trim().slice(0, 100);

    const monthWhere: Prisma.StringFilter = {};
    if (reportMonth && MONTH_RE.test(reportMonth)) {
      monthWhere.equals = reportMonth;
    } else {
      if (start && /^\d{4}-\d{2}/.test(start)) monthWhere.gte = start.slice(0, 7);
      if (end && /^\d{4}-\d{2}/.test(end)) monthWhere.lte = end.slice(0, 7);
    }

    const where: Prisma.MonthlyHSEPersonnelWhereInput = {
      ...wherePlant,
      ...(includeVoided ? {} : { voidedAt: null }),
      ...(Object.keys(monthWhere).length > 0 ? { reportMonth: monthWhere } : {}),
      ...(q
        ? {
            OR: [
              { plantId: { contains: q, mode: "insensitive" } },
              { reportMonth: { contains: q, mode: "insensitive" } },
              { submittedBy: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [total, data] = await Promise.all([
      prisma.monthlyHSEPersonnel.count({ where }),
      prisma.monthlyHSEPersonnel.findMany({
        where,
        orderBy: [{ reportMonth: "desc" }, { createdAt: "desc" }],
        skip: pageParams.skip,
        take: pageParams.take,
      }),
    ]);

    return NextResponse.json({
      success: true,
      count: data.length,
      data,
      meta: buildPageMeta(total, pageParams),
    });
  } catch (error: unknown) {
    return serverError("monthly-hse-personnel/GET", error);
  }
}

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
    const validatedData = monthlyHSEPersonnelSchema.parse(rawBody);
    if (!canAccessPlant(authCtx, validatedData.plantId)) {
      return NextResponse.json({ success: false, error: "權限不足" }, { status: 403 });
    }

    // 檢查填報視窗：每月 25 日前不可提前送出尚未結算之當月，且禁止未來月份
    const monthWindow = evaluateReportMonthAvailability(validatedData.reportMonth);
    if (!monthWindow.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: monthWindow.message ?? "目前尚未開放此月份申報",
          code: "MONTH_NOT_OPEN",
        },
        { status: 400 }
      );
    }

    // 先查同廠同月是否已有有效申報（加上底層 PostgreSQL partial unique index 雙重保護）
    const existing = await prisma.monthlyHSEPersonnel.findFirst({
      where: {
        plantId: validatedData.plantId,
        reportMonth: validatedData.reportMonth,
        voidedAt: null,
      },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        {
          success: false,
          error: `${validatedData.plantId} 於 ${validatedData.reportMonth} 已申報過人力配置月報。如需更正，請聯繫總處管理員作廢後再重新填報。`,
          code: "ALREADY_EXISTS",
        },
        { status: 409 }
      );
    }

    const newRecord = await prisma.monthlyHSEPersonnel.create({
      data: { ...validatedData, submittedBy: authCtx.email },
    });

    void writeAuditLog({
      action: "CREATE",
      entity: "MonthlyHSEPersonnel",
      entityId: newRecord.id,
      performedBy: authCtx.email,
      after: newRecord as unknown as Record<string, unknown>,
      ip: req.headers.get("x-forwarded-for"),
    });

    return NextResponse.json({ success: true, data: newRecord }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: "驗證失敗",
          details: error.issues.map((e) => ({ path: e.path.join("."), message: e.message })),
        },
        { status: 400 }
      );
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "該廠區於此月份已申報過人力配置月報，不可重複送出。如需更正請聯繫總處管理員作廢後重填。",
          code: "ALREADY_EXISTS",
        },
        { status: 409 }
      );
    }
    return serverError("monthly-hse-personnel/POST", error);
  }
}
