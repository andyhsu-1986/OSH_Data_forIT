import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRecordWriteAccess, buildPlantWhereFilter, canAccessPlant, writeAuditLog } from "@/lib/auth-helpers";
import { contractorViolationSchema } from "@/lib/validations/contractor-violation";
import { serverError } from "@/lib/api-error";
import { parsePageParams, buildPageMeta } from "@/lib/pagination";
import { parseKeyword, buildKeywordFilter } from "@/lib/search";
import { buildContainsAnyFilter, buildDateRangeFilter } from "@/lib/report-filters";
import { ZodError } from "zod";

export async function GET(req: NextRequest) {
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;
  try {
    const params = req.nextUrl.searchParams;
    const wherePlant = buildPlantWhereFilter(authCtx, params.get("plantId"));
    const pageParams = parsePageParams(params);
    const includeVoided = authCtx.isHeadquarters && params.get("includeVoided") === "1";
    const where = {
      ...wherePlant,
      ...(includeVoided ? {} : { voidedAt: null }),
      ...buildDateRangeFilter("violationDate", params.get("start"), params.get("end")),
      AND: [
        buildKeywordFilter(parseKeyword(params.get("q")), ["contractorName", "workArea", "violationDetail", "actionTaken", "improvementPlan"], ["violationDate"]),
        buildContainsAnyFilter(params.get("person"), ["contractorName"]),
      ],
    };
    const [total, data] = await Promise.all([
      prisma.contractorViolation.count({ where }),
      prisma.contractorViolation.findMany({ where, orderBy: { violationDate: "desc" }, skip: pageParams.skip, take: pageParams.take }),
    ]);
    return NextResponse.json({ success: true, count: data.length, data, meta: buildPageMeta(total, pageParams) });
  } catch (error: unknown) {
    return serverError("contractor-violations/GET", error);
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
    const validatedData = contractorViolationSchema.parse(rawBody);
    if (!canAccessPlant(authCtx, validatedData.plantId))
      return NextResponse.json({ success: false, error: "權限不足" }, { status: 403 });
    const newRecord = await prisma.contractorViolation.create({ data: { ...validatedData, submittedBy: authCtx.email } });
    void writeAuditLog({ action: "CREATE", entity: "ContractorViolation", entityId: newRecord.id, performedBy: authCtx.email, after: newRecord as unknown as Record<string, unknown>, ip: req.headers.get("x-forwarded-for") });
    return NextResponse.json({ success: true, data: newRecord }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof ZodError)
      return NextResponse.json({ success: false, error: error.issues[0]?.message ?? "驗證失敗", details: error.issues.map(e => ({ path: e.path.join("."), message: e.message })) }, { status: 400 });
    return serverError("contractor-violations/POST", error);
  }
}
