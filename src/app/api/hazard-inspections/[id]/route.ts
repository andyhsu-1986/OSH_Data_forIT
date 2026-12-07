import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  requireAuth,
  canAccessPlant,
  recordLockedResponse,
} from "@/lib/auth-helpers";
import { serverError } from "@/lib/api-error";

// GET /api/hazard-inspections/[id]（單筆查詢）
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;

  try {
    const record = await prisma.hazardInspection.findUnique({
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
    return serverError("hazard-inspections/[id]/GET", error);
  }
}

// ─── PUT / DELETE：職安衛紀錄送出後即鎖定 ────────────────────
// 依政策「送出後不得修改或刪除」，這兩個端點永久封鎖。
// 如需更正，請透過新增「更正紀錄」處理。

export async function PUT() {
  return recordLockedResponse();
}

export async function DELETE() {
  return recordLockedResponse();
}
