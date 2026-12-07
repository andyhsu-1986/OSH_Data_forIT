import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth, writeAuditLog } from "@/lib/auth-helpers";
import {
  userPermissionUpdateSchema,
  USER_PERMISSION_PUBLIC_SELECT,
} from "@/lib/validations/user-permission";
import { hashPassword, validatePasswordStrength } from "@/lib/password";
import { serverError } from "@/lib/api-error";
import { ZodError } from "zod";

class ConflictError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

async function requireHQ(req: NextRequest) {
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;
  if (!authCtx.isHeadquarters) {
    return NextResponse.json(
      { success: false, error: "權限不足：僅總處管理員可執行此操作" },
      { status: 403 }
    );
  }
  return authCtx;
}

// GET /api/user-permissions/[id]
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await requireHQ(req);
  if (ctx instanceof NextResponse) return ctx;

  try {
    const record = await prisma.userPermission.findUnique({
      where: { id: params.id },
      select: USER_PERMISSION_PUBLIC_SELECT,
    });
    if (!record) {
      return NextResponse.json({ success: false, error: "查無此使用者" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: record });
  } catch (error: unknown) {
    return serverError("user-permissions/[id]/GET", error);
  }
}

// PUT /api/user-permissions/[id] — 更新角色 / 廠區 / 啟用狀態 / 重設密碼（Email 不可變）
export async function PUT(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await requireHQ(req);
  if (ctx instanceof NextResponse) return ctx;

  try {
    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return NextResponse.json({ success: false, error: "請求內容格式不正確" }, { status: 400 });
    }
    const { password, ...fields } = userPermissionUpdateSchema.parse(rawBody);

    let passwordHash: string | undefined;
    if (password !== undefined) {
      const strengthError = validatePasswordStrength(password);
      if (strengthError) {
        return NextResponse.json({ success: false, error: strengthError }, { status: 400 });
      }
      passwordHash = await hashPassword(password);
    }

    // 使用 Serializable 交易防止併發將最後兩位總處管理員同時停用／降權
    const { existing, updated } = await prisma.$transaction(
      async (tx) => {
        const cur = await tx.userPermission.findUnique({
          where: { id: params.id },
          select: USER_PERMISSION_PUBLIC_SELECT,
        });
        if (!cur) throw new ConflictError("查無此使用者", 404);

        const nextRole = fields.role ?? cur.role;
        const nextPlantId = fields.plantId ?? cur.plantId;
        if (nextRole === "總處管理員" && nextPlantId !== "HQ") {
          throw new ConflictError("總處管理員的所屬廠區必須為「總處（HQ）」", 400);
        }
        if (nextRole !== "總處管理員" && nextPlantId === "HQ") {
          throw new ConflictError("廠區主管與填報員不可指派為「總處（HQ）」，請選擇實際廠區", 400);
        }

        const losingAdminAccess =
          cur.role === "總處管理員" &&
          ((fields.role !== undefined && fields.role !== "總處管理員") ||
            fields.isActive === false);

        if (losingAdminAccess) {
          const remainingAdmins = await tx.userPermission.count({
            where: {
              role: "總處管理員",
              isActive: true,
              id: { not: params.id },
            },
          });
          if (remainingAdmins === 0) {
            throw new ConflictError(
              "這是系統中最後一位啟用中的總處管理員，不可降權或停用，否則將無人能管理權限。請先指派另一位總處管理員。",
              409
            );
          }
        }

        const data: Record<string, unknown> = { ...fields };
        if (passwordHash !== undefined) {
          data.passwordHash = passwordHash;
          data.passwordSetAt = new Date();
          data.mustChangePassword = true;
        }

        const next = await tx.userPermission.update({
          where: { id: params.id },
          data,
          select: USER_PERMISSION_PUBLIC_SELECT,
        });

        return { existing: cur, updated: next };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );

    await writeAuditLog({
      action: "UPDATE",
      entity: "UserPermission",
      entityId: updated.id,
      performedBy: ctx.email,
      before: { role: existing.role, plantId: existing.plantId, isActive: existing.isActive },
      after: {
        role: updated.role,
        plantId: updated.plantId,
        isActive: updated.isActive,
        passwordReset: password !== undefined,
      },
      ip: req.headers.get("x-forwarded-for"),
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: unknown) {
    if (error instanceof ConflictError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    if (error instanceof ZodError) {
      return NextResponse.json(
        { success: false, error: error.issues[0]?.message ?? "資料驗證失敗", details: error.issues },
        { status: 400 }
      );
    }
    return serverError("user-permissions/[id]/PUT", error);
  }
}

// DELETE /api/user-permissions/[id] — 撤銷使用者存取（移出白名單）
export async function DELETE(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await requireHQ(req);
  if (ctx instanceof NextResponse) return ctx;

  try {
    const existing = await prisma.$transaction(
      async (tx) => {
        const cur = await tx.userPermission.findUnique({
          where: { id: params.id },
          select: USER_PERMISSION_PUBLIC_SELECT,
        });
        if (!cur) throw new ConflictError("查無此使用者", 404);

        if (cur.email === ctx.email) {
          throw new ConflictError("不可刪除自己的帳號。如需移交，請先指派另一位總處管理員。", 409);
        }

        if (cur.role === "總處管理員") {
          const remainingAdmins = await tx.userPermission.count({
            where: { role: "總處管理員", isActive: true, id: { not: params.id } },
          });
          if (remainingAdmins === 0) {
            throw new ConflictError(
              "這是系統中最後一位啟用中的總處管理員，不可刪除，否則將無人能管理權限。",
              409
            );
          }
        }

        await tx.userPermission.delete({ where: { id: params.id } });
        return cur;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );

    await writeAuditLog({
      action: "DELETE",
      entity: "UserPermission",
      entityId: params.id,
      performedBy: ctx.email,
      before: { email: existing.email, role: existing.role, plantId: existing.plantId },
      ip: req.headers.get("x-forwarded-for"),
    });

    return NextResponse.json({ success: true, message: "已撤銷使用者存取權限" });
  } catch (error: unknown) {
    if (error instanceof ConflictError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    return serverError("user-permissions/[id]/DELETE", error);
  }
}
