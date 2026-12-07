import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  requireAuth,
  requireRecordWriteAccess,
  canAccessPlant,
  recordLockedResponse,
  writeAuditLog,
} from "@/lib/auth-helpers";
import { serverError } from "@/lib/api-error";

const fillWorkHoursSchema = z.object({
  totalWorkManHours: z.coerce
    .number({ message: "當月工作總工時必須為數字" })
    .finite("當月工作總工時必須為有效數字")
    .min(0, "當月工作總工時不可小於 0")
    .max(50_000_000, "當月工作總工時超出合理上限"),
});

// GET /api/monthly-hse-personnel/[id]
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;

  try {
    const record = await prisma.monthlyHSEPersonnel.findUnique({
      where: { id: params.id },
    });

    if (!record) {
      return NextResponse.json({ success: false, error: "查無此紀錄" }, { status: 404 });
    }

    if (!canAccessPlant(authCtx, record.plantId)) {
      return NextResponse.json(
        { success: false, error: "權限不足：無法存取此廠區資料" },
        { status: 403 }
      );
    }

    return NextResponse.json({ success: true, data: record });
  } catch (error: unknown) {
    return serverError("monthly-hse-personnel/[id]/GET", error);
  }
}

/**
 * PATCH /api/monthly-hse-personnel/[id]
 *
 * 一次性「補登當月工作總工時」端點（方案 A）：
 * 僅允許當原紀錄尚未作廢且 `totalWorkManHours` 原為 null（留空）時補填一次；
 * 一旦填寫後即永久鎖定，其他欄位（人數、證照等）均不可透過此端點修改。
 */
export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;
  const writeDenied = requireRecordWriteAccess(authCtx);
  if (writeDenied) return writeDenied;

  try {
    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return NextResponse.json({ success: false, error: "請求內容格式不正確" }, { status: 400 });
    }
    const { totalWorkManHours } = fillWorkHoursSchema.parse(rawBody);

    const existing = await prisma.monthlyHSEPersonnel.findUnique({
      where: { id: params.id },
    });

    if (!existing || existing.deletedAt || existing.voidedAt) {
      return NextResponse.json({ success: false, error: "查無此筆有效月報紀錄" }, { status: 404 });
    }

    if (!canAccessPlant(authCtx, existing.plantId)) {
      return NextResponse.json(
        { success: false, error: "權限不足：無法補登其他廠區工時" },
        { status: 403 }
      );
    }

    if (existing.totalWorkManHours !== null) {
      return NextResponse.json(
        {
          success: false,
          error: `${existing.plantId} ${existing.reportMonth} 工作總工時已填報並鎖定，如需更正請聯繫總處管理員作廢後重填。`,
          code: "WORK_HOURS_LOCKED",
        },
        { status: 409 }
      );
    }

    // 條件式更新防止併發重複寫入
    const updatedCount = await prisma.monthlyHSEPersonnel.updateMany({
      where: {
        id: params.id,
        voidedAt: null,
        deletedAt: null,
        totalWorkManHours: null,
      },
      data: { totalWorkManHours },
    });

    if (updatedCount.count === 0) {
      return NextResponse.json(
        { success: false, error: "工作總工時已填報並鎖定，無法重複寫入" },
        { status: 409 }
      );
    }

    const updated = await prisma.monthlyHSEPersonnel.findUnique({
      where: { id: params.id },
    });

    void writeAuditLog({
      action: "UPDATE",
      entity: "MonthlyHSEPersonnel.fillWorkHours",
      entityId: existing.id,
      performedBy: authCtx.email,
      before: {
        plantId: existing.plantId,
        reportMonth: existing.reportMonth,
        totalWorkManHours: null,
      },
      after: {
        plantId: existing.plantId,
        reportMonth: existing.reportMonth,
        totalWorkManHours,
      },
      ip: req.headers.get("x-forwarded-for"),
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: error.issues[0]?.message ?? "驗證失敗" },
        { status: 400 }
      );
    }
    return serverError("monthly-hse-personnel/[id]/PATCH", error);
  }
}

// PUT / DELETE：職安衛紀錄送出後即鎖定
export async function PUT() {
  return recordLockedResponse();
}

export async function DELETE() {
  return recordLockedResponse();
}
