import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, writeAuditLog } from "@/lib/auth-helpers";
import { hashPassword, verifyPassword, validatePasswordStrength } from "@/lib/password";
import { serverError } from "@/lib/api-error";

/**
 * POST /api/account/change-password
 *
 * 讓「已登入的使用者」自行變更密碼。必須提供目前密碼才能變更，
 * 避免有人趁他人未登出時偷改密碼。總處管理員重設他人密碼走的是
 * PUT /api/user-permissions/[id]，不是這支。
 */
export async function POST(req: NextRequest) {
  try {
    const authCtx = await requireAuth(req, { allowMustChangePassword: true });
    if (authCtx instanceof NextResponse) return authCtx;

    const body = await req.json().catch(() => null);
    const currentPassword = typeof body?.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";

    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { success: false, error: "請填寫目前密碼與新密碼" },
        { status: 400 }
      );
    }

    const strengthError = validatePasswordStrength(newPassword);
    if (strengthError) {
      return NextResponse.json({ success: false, error: strengthError }, { status: 400 });
    }

    if (currentPassword === newPassword) {
      return NextResponse.json(
        { success: false, error: "新密碼不可與目前密碼相同" },
        { status: 400 }
      );
    }

    const account = await prisma.userPermission.findUnique({
      where: { email: authCtx.email.toLowerCase().trim() },
    });

    if (!account || !account.isActive) {
      return NextResponse.json({ success: false, error: "查無此帳號或帳號已停用" }, { status: 404 });
    }

    const isValid = await verifyPassword(currentPassword, account.passwordHash);
    if (!isValid) {
      return NextResponse.json({ success: false, error: "目前密碼不正確" }, { status: 400 });
    }

    await prisma.userPermission.update({
      where: { id: account.id },
      data: {
        passwordHash: await hashPassword(newPassword),
        passwordSetAt: new Date(),
        mustChangePassword: false,
      },
    });

    await writeAuditLog({
      action: "UPDATE",
      entity: "UserPermission",
      entityId: account.id,
      performedBy: authCtx.email,
      // 只記錄事件本身，絕不記錄任何密碼內容
      after: { event: "SELF_PASSWORD_CHANGE" },
      ip: req.headers.get("x-forwarded-for"),
    });

    return NextResponse.json({ success: true, message: "密碼已更新" });
  } catch (error: unknown) {
    return serverError("account/change-password/POST", error);
  }
}
