import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  requireAuth,
  requireRecordWriteAccess,
  buildPlantWhereFilter,
  canAccessPlant,
  writeAuditLog,
} from "@/lib/auth-helpers";
import { hazardInspectionSchema } from "@/lib/validations/hazard-inspection";
import { serverError } from "@/lib/api-error";
import { parsePageParams, buildPageMeta } from "@/lib/pagination";
import { parseKeyword, buildKeywordFilter } from "@/lib/search";
import { buildContainsAnyFilter, buildDateRangeFilter } from "@/lib/report-filters";
import { buildWorkbook } from "@/lib/reports/excelExport";
import { taipeiAddDays, taipeiTodayStart, taipeiTodayYmd, taipeiYearRange } from "@/lib/taipeiTime";
import { ZodError } from "zod";

/** 未結案 = 待改善 + 改善中 */
const OPEN_STATUSES = ["待改善", "改善中"];
const MAX_EXPORT_ROWS = 20_000;

const SEARCH_FIELDS = [
  "hazardDescription",
  "hazardType",
  "hazardLevel",
  "responsibleDept",
  "responsiblePerson",
  "inspectorName",
  "inspectingAgency",
  "rootCause",
  "correctiveAction",
  "preventiveAction",
] as const;

const SEARCH_DATE_FIELDS = ["inspectionDate"] as const;

/**
 * `status` 查詢參數：
 *   pending  → 未結案（待改善 + 改善中）
 *   overdue  → 已逾期（未結案且目標日 < 台北今日 00:00）
 *   dueSoon  → 7 日內到期（未結案且目標日介於今日至 7 日內）
 *   closed   → 已結案
 */
function statusWhere(status: string | null, startOfToday: Date): Prisma.HazardInspectionWhereInput {
  if (status === "pending") return { status: { in: OPEN_STATUSES } };
  if (status === "overdue") {
    return { status: { in: OPEN_STATUSES }, targetCompletionDate: { lt: startOfToday } };
  }
  if (status === "dueSoon") {
    return {
      status: { in: OPEN_STATUSES },
      targetCompletionDate: { gte: startOfToday, lt: taipeiAddDays(startOfToday, 7) },
    };
  }
  if (status === "closed") return { status: "已結案" };
  return {};
}

async function countByStatus(
  wherePlant: { plantId?: string },
  startOfToday: Date,
  yearRange?: { gte: Date; lt: Date }
) {
  const active: Prisma.HazardInspectionWhereInput = {
    ...wherePlant,
    voidedAt: null,
    ...(yearRange ? { inspectionDate: yearRange } : {}),
  };
  const in7Days = taipeiAddDays(startOfToday, 7);

  const [total, open, closed, overdue, dueSoon] = await Promise.all([
    prisma.hazardInspection.count({ where: active }),
    prisma.hazardInspection.count({ where: { ...active, status: { in: OPEN_STATUSES } } }),
    prisma.hazardInspection.count({ where: { ...active, status: "已結案" } }),
    prisma.hazardInspection.count({
      where: {
        ...active,
        status: { in: OPEN_STATUSES },
        targetCompletionDate: { lt: startOfToday },
      },
    }),
    prisma.hazardInspection.count({
      where: {
        ...active,
        status: { in: OPEN_STATUSES },
        targetCompletionDate: { gte: startOfToday, lt: in7Days },
      },
    }),
  ]);

  return {
    total,
    open,
    closed,
    overdue,
    dueSoon,
    closedRate: total > 0 ? Math.round((closed / total) * 100) : null,
  };
}

function statusLabel(status: string | null): string {
  if (status === "pending") return "未結案（待改善 + 改善中）";
  if (status === "overdue") return "已逾期";
  if (status === "dueSoon") return "7 日內到期";
  if (status === "closed") return "已結案";
  return "全部狀態";
}

export async function GET(req: NextRequest) {
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;
  try {
    const params = req.nextUrl.searchParams;
    const wherePlant = buildPlantWhereFilter(authCtx, params.get("plantId"));
    const pageParams = parsePageParams(params);
    const keyword = parseKeyword(params.get("q"));
    const startOfToday = taipeiTodayStart();
    const includeVoided = authCtx.isHeadquarters && params.get("includeVoided") === "1";

    const risk = params.get("risk")?.trim();
    const department = params.get("department")?.trim().slice(0, 100);
    const sort = params.get("sort");
    const rawYear = params.get("year")?.trim();
    let yearRange: { gte: Date; lt: Date } | undefined;
    if (rawYear && rawYear !== "ALL") {
      const parsedYear = parseInt(rawYear, 10);
      if (!Number.isInteger(parsedYear) || parsedYear < 2000 || parsedYear > 2100) {
        return NextResponse.json({ success: false, error: "年度參數不正確" }, { status: 400 });
      }
      yearRange = taipeiYearRange(parsedYear);
    }

    const explicitDateRange = buildDateRangeFilter("inspectionDate", params.get("start"), params.get("end"));
    const dateCondition: Prisma.HazardInspectionWhereInput =
      Object.keys(explicitDateRange).length > 0
        ? explicitDateRange
        : yearRange
          ? { inspectionDate: yearRange }
          : {};

    const listWhere: Prisma.HazardInspectionWhereInput = {
      ...wherePlant,
      ...(includeVoided ? {} : { voidedAt: null }),
      ...statusWhere(params.get("status"), startOfToday),
      ...(risk ? { hazardLevel: risk } : {}),
      ...(department ? { responsibleDept: { contains: department, mode: "insensitive" } } : {}),
      ...dateCondition,
      AND: [
        buildKeywordFilter(keyword, SEARCH_FIELDS, SEARCH_DATE_FIELDS),
        buildContainsAnyFilter(params.get("person"), ["responsiblePerson", "inspectorName", "responsibleDept"]),
      ],
    };

    const orderBy: Prisma.HazardInspectionOrderByWithRelationInput[] =
      sort === "urgency"
        ? [{ targetCompletionDate: "asc" }, { inspectionDate: "desc" }]
        : [{ inspectionDate: "desc" }];

    if (params.get("format") === "xlsx") {
      return exportXlsx(listWhere, orderBy, {
        plantFilter: wherePlant,
        status: params.get("status"),
        keyword,
        yearLabel: rawYear && rawYear !== "ALL" ? `${rawYear} 年（1/1～12/31）` : null,
        email: authCtx.email,
      });
    }

    const [total, data, statusCounts] = await Promise.all([
      prisma.hazardInspection.count({ where: listWhere }),
      prisma.hazardInspection.findMany({
        where: listWhere,
        orderBy,
        skip: pageParams.skip,
        take: pageParams.take,
      }),
      params.get("withStatusCounts") === "1"
        ? countByStatus(wherePlant, startOfToday, yearRange)
        : Promise.resolve(null),
    ]);

    return NextResponse.json({
      success: true,
      count: data.length,
      data,
      meta: { ...buildPageMeta(total, pageParams), statusCounts },
    });
  } catch (error: unknown) {
    return serverError("hazard-inspections/GET", error);
  }
}

async function exportXlsx(
  listWhere: Prisma.HazardInspectionWhereInput,
  orderBy: Prisma.HazardInspectionOrderByWithRelationInput[],
  info: {
    plantFilter: { plantId?: string };
    status: string | null;
    keyword: string | null;
    yearLabel: string | null;
    email: string;
  }
): Promise<NextResponse> {
  const total = await prisma.hazardInspection.count({ where: listWhere });
  if (total > MAX_EXPORT_ROWS) {
    return NextResponse.json(
      {
        success: false,
        error: `符合條件的缺失共 ${total.toLocaleString("zh-TW")} 筆，超過單次匯出上限（${MAX_EXPORT_ROWS.toLocaleString("zh-TW")} 筆），請縮小篩選範圍。`,
      },
      { status: 413 }
    );
  }

  const rows = await prisma.hazardInspection.findMany({ where: listWhere, orderBy });
  const plantLabel = info.plantFilter.plantId ?? "全公司（所有可檢視廠區）";

  const extraInfo: [string, string][] = [
    ["統計年度", info.yearLabel ?? "全部年度"],
    ["改善狀態", statusLabel(info.status)],
    ["關鍵字", info.keyword ?? "（未使用）"],
    ["匯出筆數", `${rows.length} 筆`],
  ];

  const buffer = await buildWorkbook(
    { hazard: rows as unknown as Record<string, unknown>[] },
    {
      rangeLabel: info.yearLabel
        ? `缺失改善追蹤 — ${info.yearLabel}`
        : "缺失改善追蹤 — 依下列篩選條件匯出全部符合的紀錄（未設年度區間）",
      plantLabel,
      generatedBy: info.email,
      extraInfo,
    }
  );

  const stamp = taipeiTodayYmd().replace(/-/g, "");
  const safe = (v: string) => v.replace(/[\\/:*?"<>|]/g, "");
  const filename = `缺失改善追蹤_${safe(plantLabel)}_${safe(statusLabel(info.status))}_${stamp}.xlsx`;

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="improvement-tracking.xlsx"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
    },
  });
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
    const validatedData = hazardInspectionSchema.parse(rawBody);
    if (!canAccessPlant(authCtx, validatedData.plantId))
      return NextResponse.json({ success: false, error: "權限不足" }, { status: 403 });
    const newRecord = await prisma.hazardInspection.create({
      data: { ...validatedData, submittedBy: authCtx.email },
    });
    void writeAuditLog({
      action: "CREATE",
      entity: "HazardInspection",
      entityId: newRecord.id,
      performedBy: authCtx.email,
      after: newRecord as unknown as Record<string, unknown>,
      ip: req.headers.get("x-forwarded-for"),
    });
    return NextResponse.json({ success: true, data: newRecord }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof ZodError)
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message ?? "驗證失敗",
          details: error.issues.map((e) => ({ path: e.path.join("."), message: e.message })),
        },
        { status: 400 }
      );
    return serverError("hazard-inspections/POST", error);
  }
}
