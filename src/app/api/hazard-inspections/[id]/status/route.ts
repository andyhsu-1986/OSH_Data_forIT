import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  requireAuth,
  requireRecordWriteAccess,
  canReopenHazard,
  canAccessPlant,
  writeAuditLog,
} from "@/lib/auth-helpers";
import { hazardProgressSchema, hazardReopenSchema } from "@/lib/hazardStatusPolicy";
import { serverError } from "@/lib/api-error";
import { z } from "zod";

/**
 * PUT /api/hazard-inspections/[id]/status
 *
 * 支援兩種安全動作：
 * 1. action = "update"（預設）：填報員／總處更新「改善中／已結案」、實際完成日期與改善方式
 *    （使用條件式 updateMany 防止併發 TOCTOU 覆寫已結案資料）
 * 2. action = "reopen"：總處管理員或所屬廠區主管將品質不合格的「已結案」退回「改善中」
 *    （須填寫退回理由並留存完整前後對照於 AuditLog）
 */
export async function PUT(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;

  const { id } = params;
  if (!id) {
    return NextResponse.json({ success: false, error: "缺少紀錄 ID" }, { status: 400 });
  }

  try {
    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return NextResponse.json({ success: false, error: "請求內容格式不正確" }, { status: 400 });
    }

    const existing = await prisma.hazardInspection.findUnique({
      where: { id },
      select: {
        id: true,
        plantId: true,
        status: true,
        correctiveAction: true,
        actualCompletionDate: true,
        voidedAt: true,
      },
    });

    if (!existing || existing.voidedAt) {
      return NextResponse.json({ success: false, error: "找不到該筆有效缺失紀錄" }, { status: 404 });
    }

    if (!canAccessPlant(authCtx, existing.plantId)) {
      return NextResponse.json(
        { success: false, error: "權限不足：無法操作其他廠區的缺失紀錄" },
        { status: 403 }
      );
    }

    // ─── 分支 A：已結案退回重改（總處管理員／所屬廠區主管）───────────
    if ((rawBody as { action?: unknown }).action === "reopen") {
      if (!canReopenHazard(authCtx)) {
        return NextResponse.json(
          { success: false, error: "權限不足：僅總處管理員或所屬廠區主管可退回已結案缺失" },
          { status: 403 }
        );
      }

      const validated = hazardReopenSchema.parse(rawBody);

      const res = await prisma.hazardInspection.updateMany({
        where: { id, voidedAt: null, status: "已結案" },
        data: {
          status: "改善中",
          actualCompletionDate: null,
        },
      });

      if (res.count === 0) {
        return NextResponse.json(
          { success: false, error: "此缺失非已結案狀態或已被異動，無法退回" },
          { status: 409 }
        );
      }

      const updated = await prisma.hazardInspection.findUnique({ where: { id } });

      void writeAuditLog({
        action: "UPDATE",
        entity: "HazardInspection.reopen",
        entityId: id,
        performedBy: authCtx.email,
        before: {
          status: existing.status,
          actualCompletionDate: existing.actualCompletionDate,
          correctiveAction: existing.correctiveAction,
        },
        after: {
          status: "改善中",
          actualCompletionDate: null,
          reopenReason: validated.reopenReason,
          reopenedBy: authCtx.email,
        },
        ip: req.headers.get("x-forwarded-for"),
      });

      return NextResponse.json({ success: true, data: updated });
    }

    // ─── 分支 B：一般進度更新／結案（總處管理員／填報員）──────────────
    const writeDenied = requireRecordWriteAccess(authCtx);
    if (writeDenied) return writeDenied;

    if (existing.status === "已結案") {
      return NextResponse.json(
        { success: false, error: "此缺失紀錄已結案，不允許再次修改" },
        { status: 409 }
      );
    }

    const validated = hazardProgressSchema.parse(rawBody);
    const nextActualDate =
      validated.status === "已結案" ? validated.actualCompletionDate ?? null : null;

    // 條件式原子更新：防止併發請求同時通過上面的狀態檢查造成已結案覆寫（TOCTOU）
    const res = await prisma.hazardInspection.updateMany({
      where: { id, voidedAt: null, status: { not: "已結案" } },
      data: {
        status: validated.status,
        actualCompletionDate: nextActualDate,
        correctiveAction: validated.correctiveAction,
      },
    });

    if (res.count === 0) {
      return NextResponse.json(
        { success: false, error: "此缺失紀錄已結案或已作廢，不允許再次修改" },
        { status: 409 }
      );
    }

    const updated = await prisma.hazardInspection.findUnique({ where: { id } });

    void writeAuditLog({
      action: "UPDATE",
      entity: "HazardInspection.statusUpdate",
      entityId: id,
      performedBy: authCtx.email,
      before: {
        status: existing.status,
        actualCompletionDate: existing.actualCompletionDate,
        correctiveAction: existing.correctiveAction,
      },
      after: {
        status: validated.status,
        actualCompletionDate: nextActualDate,
        correctiveAction: validated.correctiveAction,
        updatedBy: authCtx.email,
      },
      ip: req.headers.get("x-forwarded-for"),
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message ?? "資料驗證失敗",
          details: error.issues.map((e) => ({ path: e.path.join("."), message: e.message })),
        },
        { status: 400 }
      );
    }
    return serverError("hazard-inspections/status/PUT", error);
  }
}
