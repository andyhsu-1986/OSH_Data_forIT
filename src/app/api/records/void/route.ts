import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, writeAuditLog } from "@/lib/auth-helpers";
import { serverError } from "@/lib/api-error";
import { z } from "zod";

const VOID_MODULES = ["hazard", "contractor", "incident", "training", "personnel"] as const;
type VoidModule = (typeof VOID_MODULES)[number];

const ENTITY_NAME: Record<VoidModule, string> = {
  hazard: "HazardInspection",
  contractor: "ContractorViolation",
  incident: "OccupationalIncident",
  training: "SafetyTrainingRecord",
  personnel: "MonthlyHSEPersonnel",
};

const voidSchema = z.object({
  module: z.enum(VOID_MODULES, { message: "模組類型不正確" }),
  id: z.string().trim().min(1, "缺少紀錄 ID").max(100),
  voidReason: z
    .string()
    .trim()
    .min(3, "請填寫作廢原因（至少 3 個字元）")
    .max(500, "作廢原因不可超過 500 個字元"),
});

/**
 * POST /api/records/void
 *
 * 僅限「總處管理員」將誤填或重複送出的業務紀錄標記為「已作廢」：
 * - 不刪除、不改寫原紀錄內容，僅寫入 voidedAt / voidedBy / voidReason
 * - 所有統計、FR/SR 分母、逾期與預設清單自動排除已作廢紀錄
 * - 報表中心勾選「顯示已作廢」仍可查閱完整歷史軌跡；人力月報作廢後該廠可立即補報當月
 */
export async function POST(req: NextRequest) {
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;

  if (!authCtx.isHeadquarters) {
    return NextResponse.json(
      { success: false, error: "權限不足：僅總處管理員可將紀錄標記作廢" },
      { status: 403 }
    );
  }

  try {
    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return NextResponse.json({ success: false, error: "請求內容格式不正確" }, { status: 400 });
    }
    const { module: mod, id, voidReason } = voidSchema.parse(rawBody);
    const now = new Date();
    const voidData = { voidedAt: now, voidedBy: authCtx.email, voidReason };

    let updatedCount = 0;
    let plantId = "";

    if (mod === "hazard") {
      const cur = await prisma.hazardInspection.findUnique({ where: { id }, select: { plantId: true, voidedAt: true } });
      if (!cur) return NextResponse.json({ success: false, error: "查無此筆紀錄" }, { status: 404 });
      if (cur.voidedAt) return NextResponse.json({ success: false, error: "此筆紀錄先前已標記作廢" }, { status: 409 });
      plantId = cur.plantId;
      updatedCount = (await prisma.hazardInspection.updateMany({ where: { id, voidedAt: null }, data: voidData })).count;
    } else if (mod === "contractor") {
      const cur = await prisma.contractorViolation.findUnique({ where: { id }, select: { plantId: true, voidedAt: true } });
      if (!cur) return NextResponse.json({ success: false, error: "查無此筆紀錄" }, { status: 404 });
      if (cur.voidedAt) return NextResponse.json({ success: false, error: "此筆紀錄先前已標記作廢" }, { status: 409 });
      plantId = cur.plantId;
      updatedCount = (await prisma.contractorViolation.updateMany({ where: { id, voidedAt: null }, data: voidData })).count;
    } else if (mod === "incident") {
      const cur = await prisma.occupationalIncident.findUnique({ where: { id }, select: { plantId: true, voidedAt: true } });
      if (!cur) return NextResponse.json({ success: false, error: "查無此筆紀錄" }, { status: 404 });
      if (cur.voidedAt) return NextResponse.json({ success: false, error: "此筆紀錄先前已標記作廢" }, { status: 409 });
      plantId = cur.plantId;
      updatedCount = (await prisma.occupationalIncident.updateMany({ where: { id, voidedAt: null }, data: voidData })).count;
    } else if (mod === "training") {
      const cur = await prisma.safetyTrainingRecord.findUnique({ where: { id }, select: { plantId: true, voidedAt: true } });
      if (!cur) return NextResponse.json({ success: false, error: "查無此筆紀錄" }, { status: 404 });
      if (cur.voidedAt) return NextResponse.json({ success: false, error: "此筆紀錄先前已標記作廢" }, { status: 409 });
      plantId = cur.plantId;
      updatedCount = (await prisma.safetyTrainingRecord.updateMany({ where: { id, voidedAt: null }, data: voidData })).count;
    } else {
      const cur = await prisma.monthlyHSEPersonnel.findUnique({ where: { id }, select: { plantId: true, voidedAt: true } });
      if (!cur) return NextResponse.json({ success: false, error: "查無此筆紀錄" }, { status: 404 });
      if (cur.voidedAt) return NextResponse.json({ success: false, error: "此筆紀錄先前已標記作廢" }, { status: 409 });
      plantId = cur.plantId;
      updatedCount = (await prisma.monthlyHSEPersonnel.updateMany({ where: { id, voidedAt: null }, data: voidData })).count;
    }

    if (updatedCount === 0) {
      return NextResponse.json({ success: false, error: "此筆紀錄已被作廢或不存在" }, { status: 409 });
    }

    void writeAuditLog({
      action: "UPDATE",
      entity: `${ENTITY_NAME[mod]}.void`,
      entityId: id,
      performedBy: authCtx.email,
      before: { plantId, voidedAt: null },
      after: { plantId, voidedAt: now.toISOString(), voidedBy: authCtx.email, voidReason },
      ip: req.headers.get("x-forwarded-for"),
    });

    return NextResponse.json({
      success: true,
      data: { id, module: mod, voidedAt: now.toISOString(), voidedBy: authCtx.email, voidReason },
    });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: error.issues[0]?.message ?? "驗證失敗" },
        { status: 400 }
      );
    }
    return serverError("records/void/POST", error);
  }
}
