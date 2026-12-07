import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, recordLockedResponse, writeAuditLog } from "@/lib/auth-helpers";
import { systemDictionaryPatchSchema } from "@/lib/validations/system-dictionary";
import { serverError } from "@/lib/api-error";
import { ZodError } from "zod";

// GET /api/system-dictionaries/[id]
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;

  try {
    const record = await prisma.systemDictionary.findUnique({ where: { id: params.id } });
    if (!record) {
      return NextResponse.json({ success: false, error: "查無此字典項目" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: record });
  } catch (error: unknown) {
    return serverError("system-dictionaries/[id]/GET", error);
  }
}

// PATCH /api/system-dictionaries/[id] — 限總處管理員停用／重新啟用選項（保留不刪除以相容歷史紀錄）
export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;

  if (!authCtx.isHeadquarters) {
    return NextResponse.json(
      { success: false, error: "權限不足：僅總處管理員可調整字典選項狀態" },
      { status: 403 }
    );
  }

  try {
    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return NextResponse.json({ success: false, error: "請求內容格式不正確" }, { status: 400 });
    }
    const { isActive } = systemDictionaryPatchSchema.parse(rawBody);

    const existing = await prisma.systemDictionary.findUnique({ where: { id: params.id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "查無此字典項目" }, { status: 404 });
    }
    if (existing.category === "PLANT") {
      return NextResponse.json(
        { success: false, error: "廠區清單由 src/lib/plants.json 統一管理，不可於此修改" },
        { status: 400 }
      );
    }

    const updated = await prisma.systemDictionary.update({
      where: { id: params.id },
      data: { isActive },
    });

    void writeAuditLog({
      action: "UPDATE",
      entity: "SystemDictionary",
      entityId: updated.id,
      performedBy: authCtx.email,
      before: { value: existing.value, region: existing.region, isActive: existing.isActive },
      after: { value: updated.value, region: updated.region, isActive: updated.isActive },
      ip: req.headers.get("x-forwarded-for"),
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { success: false, error: "驗證失敗", details: error.issues },
        { status: 400 }
      );
    }
    return serverError("system-dictionaries/[id]/PATCH", error);
  }
}

export async function PUT() {
  return recordLockedResponse();
}

export async function DELETE() {
  return recordLockedResponse();
}
