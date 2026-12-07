import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { extractClientIp } from "@/lib/session-policy";

export { extractClientIp };

// ─── 型別（對應 auth.ts session callback 附加的欄位）────────
export interface AuthContext {
  email: string;
  plantId: string | null;
  role: string | null;
  isHeadquarters: boolean;
  mustChangePassword?: boolean;
}

export const USER_ROLES = ["總處管理員", "廠區主管", "填報員"] as const;

/** 廠區主管不可新增表單或直接結案；只有總處管理員與填報員可以新增或更新業務資料。 */
export function canWriteRecords(ctx: Pick<AuthContext, "role">): boolean {
  return ctx.role === "總處管理員" || ctx.role === "填報員";
}

/** 缺失已結案後若改善品質不合格，總處管理員與所屬廠區主管可退回至「改善中」要求重改。 */
export function canReopenHazard(ctx: Pick<AuthContext, "role">): boolean {
  return ctx.role === "總處管理員" || ctx.role === "廠區主管";
}

/**
 * 業務寫入守衛。必須放在每一個新增／改善狀態更新 API 的最前面，
 * 不能只靠前端隱藏按鈕，否則直接呼叫 API 仍可寫入。
 */
export function requireRecordWriteAccess(ctx: AuthContext): NextResponse | null {
  if (canWriteRecords(ctx)) return null;
  return NextResponse.json(
    {
      success: false,
      error: "您的角色為廠區主管，目前僅能檢視資料，不能新增或修改紀錄。",
      code: "READ_ONLY_ROLE",
    },
    { status: 403 }
  );
}

// ─── 開發模式旁路（僅 NODE_ENV=development 有效）──────────────
//     注意：只允許跳過身分驗證；廠區隔離邏輯在正式驗證中仍強制執行。
const DEV_FALLBACK_CONTEXT: AuthContext = {
  email: "dev@localhost",
  plantId: null,       // null = 可存取全廠區（模擬總處管理員）
  role: "總處管理員",
  isHeadquarters: true,
  mustChangePassword: false,
};

/**
 * 從 NextAuth JWT Session 取得驗證後的使用者資訊。
 * 不信任任何 Client 傳入的 Header（x-user-role、x-plant-id 等）。
 */
export async function getAuthContext(req?: NextRequest): Promise<AuthContext | null> {
  // 開發旁路：同時需要 NODE_ENV=development 且 ENABLE_DEV_BYPASS=true
  // 雙重條件確保 staging 環境誤設 NODE_ENV 時不會意外開啟旁路
  if (
    process.env.NODE_ENV === "development" &&
    process.env.ENABLE_DEV_BYPASS === "true" &&
    req?.cookies?.has("dev_mode")
  ) {
    return DEV_FALLBACK_CONTEXT;
  }

  // 正式路徑：從 NextAuth JWT Session 讀取
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return null;

  const plantId = (session.user as { plantId?: string | null }).plantId ?? null;
  const role    = (session.user as { role?: string | null }).role ?? null;
  const mustChangePassword = Boolean(
    (session.user as { mustChangePassword?: boolean }).mustChangePassword
  );

  // 帳號被停用／刪除、超過 8 小時絕對上限或密碼已變更時 auth.ts 會把角色清空。
  // 這裡視同未登入，讓既有 Session 無法繼續呼叫任何受保護 API。
  if (!role || !USER_ROLES.includes(role as (typeof USER_ROLES)[number])) return null;

  return {
    email:          session.user.email,
    plantId,
    role,
    isHeadquarters: role === "總處管理員",
    mustChangePassword,
  };
}

/**
 * API Route 守衛：取得 AuthContext，若未登入回傳 401；若必須先變更密碼則回傳 403。
 * 僅 `/api/account/change-password` 傳入 `{ allowMustChangePassword: true }` 放行。
 */
export async function requireAuth(
  req?: NextRequest,
  options?: { allowMustChangePassword?: boolean }
): Promise<AuthContext | NextResponse> {
  const ctx = await getAuthContext(req);
  if (!ctx) {
    return NextResponse.json(
      {
        success: false,
        error: "未登入或 Session 已逾期，請重新登入",
        code: "UNAUTHENTICATED",
      },
      { status: 401 }
    );
  }
  if (ctx.mustChangePassword && !options?.allowMustChangePassword) {
    return NextResponse.json(
      {
        success: false,
        error: "請先變更密碼後才能使用系統",
        code: "PASSWORD_CHANGE_REQUIRED",
      },
      { status: 403 }
    );
  }
  return ctx;
}

/**
 * 建立依權限隔離的 Prisma plantId Where 條件。
 * 總處管理員可查詢全廠區；廠區帳號只能查詢本廠。
 */
export function buildPlantWhereFilter(
  ctx: AuthContext,
  requestedPlantId?: string | null
): { plantId?: string } {
  if (ctx.isHeadquarters) {
    return requestedPlantId ? { plantId: requestedPlantId } : {};
  }

  if (!ctx.plantId) {
    throw new Error("帳號未設定廠區，無法執行廠區隔離查詢。請聯繫總處管理員。");
  }
  return { plantId: ctx.plantId };
}

/**
 * 檢查使用者是否有權限操作特定廠區的資料。
 */
export function canAccessPlant(ctx: AuthContext, targetPlantId: string): boolean {
  if (ctx.isHeadquarters) return true;
  return ctx.plantId === targetPlantId;
}

/**
 * 統一回傳「已提交紀錄不可修改」的 405 回應。
 * 用於封鎖所有 PUT / DELETE API 端點。
 */
export function recordLockedResponse(): NextResponse {
  return NextResponse.json(
    {
      success: false,
      error: "職安衛紀錄送出後即鎖定，不允許修改或刪除。如需更正，請聯繫總處管理員作廢後重填。",
      code: "RECORD_LOCKED",
    },
    {
      status: 405,
      headers: { Allow: "GET, POST" },
    }
  );
}

/**
 * 將操作寫入 AuditLog 資料表。
 * 設計為「fire-and-forget」：即使 AuditLog 寫入失敗，也不影響主流程。
 * IP 位址一律經過 extractClientIp() 驗證與長度限制，避免日誌注入。
 */
export async function writeAuditLog(params: {
  action: "CREATE" | "UPDATE" | "DELETE" | "SYSTEM";
  entity: string;
  entityId: string;
  performedBy: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  ip?: string | null;
}): Promise<void> {
  try {
    const { prisma } = await import("@/lib/prisma");
    const safeIp = params.ip ? extractClientIp({ get: () => params.ip ?? null }) : null;
    await prisma.auditLog.create({
      data: {
        action:      params.action,
        entity:      params.entity,
        entityId:    params.entityId,
        performedBy: params.performedBy,
        before:      params.before ? JSON.stringify(params.before) : null,
        after:       params.after ? JSON.stringify(params.after) : null,
        ipAddress:   safeIp,
      },
    });
  } catch (auditErr) {
    // AuditLog 寫入失敗不影響主流程，但必須記入 console
    console.error("[AuditLog] 寫入失敗（主流程不受影響）:", auditErr);
  }
}
