import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, writeAuditLog } from "@/lib/auth-helpers";
import { systemDictionarySchema } from "@/lib/validations/system-dictionary";
import { serverError } from "@/lib/api-error";
import { ZodError } from "zod";

// GET /api/system-dictionaries (字典檔查詢，所有已驗證使用者可查)
export async function GET(req: NextRequest) {
  try {
    const authCtx = await requireAuth(req);
    if (authCtx instanceof NextResponse) return authCtx;

    const searchParams = req.nextUrl.searchParams;
    const category = searchParams.get("category");
    const region = searchParams.get("region");
    const plantIdParam = searchParams.get("plantId");
    const includeInactive = authCtx.isHeadquarters && searchParams.get("includeInactive") === "1";
    const targetPlantId = authCtx.isHeadquarters ? plantIdParam : authCtx.plantId;

    const whereClause: Record<string, unknown> = {};
    if (category) whereClause.category = category;
    if (region) whereClause.region = region;
    if (!includeInactive) whereClause.isActive = true;

    if (targetPlantId) {
      whereClause.OR = [{ plantId: null }, { plantId: targetPlantId }];
    } else if (!authCtx.isHeadquarters) {
      whereClause.plantId = null;
    }

    const data = await prisma.systemDictionary.findMany({
      where: whereClause,
      orderBy: [{ createdAt: "asc" }],
    });

    return NextResponse.json({ success: true, count: data.length, data });
  } catch (error: unknown) {
    return serverError("system-dictionaries/GET", error);
  }
}

// POST /api/system-dictionaries (限總處管理員)
export async function POST(req: NextRequest) {
  try {
    const authCtx = await requireAuth(req);
    if (authCtx instanceof NextResponse) return authCtx;

    if (!authCtx.isHeadquarters) {
      return NextResponse.json(
        { success: false, error: "權限不足：僅「總處管理員」可新增系統字典選項" },
        { status: 403 }
      );
    }

    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return NextResponse.json({ success: false, error: "請求內容格式不正確" }, { status: 400 });
    }
    const validatedData = systemDictionarySchema.parse(rawBody);

    const existing = await prisma.systemDictionary.findFirst({
      where: {
        category: validatedData.category,
        value: validatedData.value,
        region: validatedData.region,
        plantId: validatedData.plantId ?? null,
      },
    });
    if (existing) {
      return NextResponse.json(
        { success: false, error: `該區域的「${validatedData.value}」選項已存在` },
        { status: 409 }
      );
    }

    const newDict = await prisma.systemDictionary.create({
      data: {
        category: validatedData.category,
        value: validatedData.value,
        region: validatedData.region,
        plantId: validatedData.plantId ?? null,
        isActive: true,
      },
    });

    void writeAuditLog({
      action: "CREATE",
      entity: "SystemDictionary",
      entityId: newDict.id,
      performedBy: authCtx.email,
      after: newDict as unknown as Record<string, unknown>,
      ip: req.headers.get("x-forwarded-for"),
    });

    return NextResponse.json({ success: true, data: newDict }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: "表單資料驗證失敗",
          details: error.issues.map((e) => ({ path: e.path.join("."), message: e.message })),
        },
        { status: 400 }
      );
    }
    return serverError("system-dictionaries/POST", error);
  }
}
