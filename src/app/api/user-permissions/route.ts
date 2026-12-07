import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth, writeAuditLog } from "@/lib/auth-helpers";
import {
  userPermissionSchema,
  USER_PERMISSION_PUBLIC_SELECT,
} from "@/lib/validations/user-permission";
import { hashPassword, validatePasswordStrength } from "@/lib/password";
import { serverError } from "@/lib/api-error";
import { ZodError } from "zod";

// GET /api/user-permissions (僅總處管理員可查閱)
export async function GET(req: NextRequest) {
  try {
    const authCtx = await requireAuth(req);
    if (authCtx instanceof NextResponse) return authCtx;

    if (!authCtx.isHeadquarters) {
      return NextResponse.json(
        { success: false, error: "權限不足：僅「總處管理員」可查閱使用者權限白名單" },
        { status: 403 }
      );
    }

    const data = await prisma.userPermission.findMany({
      select: USER_PERMISSION_PUBLIC_SELECT,
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ success: true, count: data.length, data });
  } catch (error: unknown) {
    return serverError("user-permissions/GET", error);
  }
}

// POST /api/user-permissions (新增使用者權限白名單)
export async function POST(req: NextRequest) {
  try {
    const authCtx = await requireAuth(req);
    if (authCtx instanceof NextResponse) return authCtx;

    if (!authCtx.isHeadquarters) {
      return NextResponse.json(
        { success: false, error: "權限不足：僅「總處管理員」可維護使用者權限白名單" },
        { status: 403 }
      );
    }

    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return NextResponse.json({ success: false, error: "請求內容格式不正確" }, { status: 400 });
    }
    const { password, ...permissionData } = userPermissionSchema.parse(rawBody);

    let passwordHash: string | null = null;
    if (password) {
      const strengthError = validatePasswordStrength(password);
      if (strengthError) {
        return NextResponse.json({ success: false, error: strengthError }, { status: 400 });
      }
      passwordHash = await hashPassword(password);
    }

    const newPermission = await prisma.userPermission.create({
      data: {
        ...permissionData,
        passwordHash,
        passwordSetAt: passwordHash ? new Date() : null,
        mustChangePassword: passwordHash !== null,
      },
      select: USER_PERMISSION_PUBLIC_SELECT,
    });

    await writeAuditLog({
      action: "CREATE",
      entity: "UserPermission",
      entityId: newPermission.id,
      performedBy: authCtx.email,
      after: {
        email: newPermission.email,
        role: newPermission.role,
        plantId: newPermission.plantId,
        passwordSet: passwordHash !== null,
      },
      ip: req.headers.get("x-forwarded-for"),
    });

    return NextResponse.json({ success: true, data: newPermission }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues[0]?.message ?? "表單資料驗證失敗",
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
        { success: false, error: "此公司信箱已存在於權限白名單中" },
        { status: 409 }
      );
    }
    return serverError("user-permissions/POST", error);
  }
}
