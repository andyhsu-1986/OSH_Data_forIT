import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import { DUMMY_BCRYPT_HASH, verifyPassword } from "@/lib/password";
import {
  SESSION_MAX_AGE_SECONDS,
  isSessionExpiredOrRevoked,
  maskEmailForLog,
} from "@/lib/session-policy";

function resolveAuthSecret(): string | undefined {
  const secret = process.env.NEXTAUTH_SECRET;
  if (
    process.env.NODE_ENV === "production" &&
    (!secret || secret.length < 16 || secret.includes("generate-with-openssl"))
  ) {
    throw new Error(
      "正式環境必須設定長度至少 16 字元且非範本字串的 NEXTAUTH_SECRET。"
    );
  }
  return secret;
}

function recordAuthAudit(params: {
  entity: "Auth.loginSuccess" | "Auth.loginFailed";
  entityId: string;
  performedBy: string;
  detail?: Record<string, unknown>;
}) {
  void prisma.auditLog
    .create({
      data: {
        action: "SYSTEM",
        entity: params.entity,
        entityId: params.entityId,
        performedBy: params.performedBy,
        after: params.detail ? JSON.stringify(params.detail) : null,
      },
    })
    .catch((e) => console.error("[AuthAudit] 寫入失敗：", e));
}

/**
 * 登入設定
 *
 * 採用「帳號密碼 + 白名單」：帳號必須先由總處管理員在 /admin/permissions
 * 建立（寫入 UserPermission 資料表）並設定密碼，才能登入。沒有自助註冊。
 *
 * 登入成功後，該帳號的角色（role）與所屬廠區（plantId）會寫進 Session，
 * 後端所有 API 的廠區隔離都以此為準，不信任前端傳來的任何身分資訊。
 */
export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "帳號密碼",
      credentials: {
        email:    { label: "公司信箱", type: "email" },
        password: { label: "密碼",     type: "password" },
      },
      async authorize(credentials) {
        const email = credentials?.email?.toLowerCase().trim();
        const password = credentials?.password;

        if (!email || !password) return null;

        try {
          const account = await prisma.userPermission.findUnique({
            where: { email },
          });

          // 帳號不存在、已停用、或尚未設定密碼 —— 仍執行一次虛擬雜湊比對，
          // 消除回應時間差（Timing Side-Channel），且不將明文信箱印入 stdout。
          if (!account || !account.isActive || !account.passwordHash) {
            await verifyPassword(password, DUMMY_BCRYPT_HASH);
            const reason = !account
              ? "NOT_IN_WHITELIST"
              : !account.isActive
                ? "INACTIVE"
                : "NO_PASSWORD";
            const masked = maskEmailForLog(email);
            console.warn(`[登入失敗] ${reason}：${masked}`);
            recordAuthAudit({
              entity: "Auth.loginFailed",
              entityId: account?.id ?? "unknown",
              performedBy: account?.email ?? masked,
              detail: { reason },
            });
            return null;
          }

          const isValid = await verifyPassword(password, account.passwordHash);
          if (!isValid) {
            const masked = maskEmailForLog(email);
            console.warn(`[登入失敗] INVALID_PASSWORD：${masked}`);
            recordAuthAudit({
              entity: "Auth.loginFailed",
              entityId: account.id,
              performedBy: account.email,
              detail: { reason: "INVALID_PASSWORD" },
            });
            return null;
          }

          // 記錄最後登入時間與登入稽核（失敗不影響登入流程）
          prisma.userPermission
            .update({
              where: { id: account.id },
              data: { lastLoginAt: new Date() },
            })
            .catch((e) => console.error("[登入] 更新最後登入時間失敗：", e));

          recordAuthAudit({
            entity: "Auth.loginSuccess",
            entityId: account.id,
            performedBy: account.email,
            detail: { role: account.role, plantId: account.plantId },
          });

          return {
            id:      account.id,
            mustChangePassword: account.mustChangePassword,
            email:   account.email,
            name:    account.email.split("@")[0],
            role:    account.role,
            plantId: account.plantId,
          };
        } catch (error) {
          console.error("[登入] 查詢帳號時發生錯誤：", error);
          return null;
        }
      },
    }),
  ],

  session: {
    strategy: "jwt",
    maxAge: SESSION_MAX_AGE_SECONDS, // 8 小時（搭配 token.loginAt 強制絕對上限，不隨輪詢順延）
  },

  pages: {
    signIn: "/login",
    error:  "/login",
  },

  callbacks: {
    // 每次簽發／檢核 JWT 時，都重新從資料庫讀一次角色、啟用狀態與密碼異動時間。
    // 確保：(1) 權限調整即時生效；(2) 絕對 8 小時上限不因 60 秒輪詢順延；
    // (3) 變更或重設密碼立即撤銷所有舊 Session；(4) 資料庫異常時採 Fail-Closed。
    async jwt({ token, user }) {
      if (user) {
        token.loginAt = Date.now();
        token.role    = user.role;
        token.plantId = user.plantId;
        token.mustChangePassword = user.mustChangePassword ?? false;
      } else if (token.email) {
        try {
          const account = await prisma.userPermission.findUnique({
            where: { email: token.email.toLowerCase().trim() },
            select: {
              role: true,
              plantId: true,
              isActive: true,
              mustChangePassword: true,
              passwordSetAt: true,
            },
          });

          const revoked =
            !account ||
            !account.isActive ||
            isSessionExpiredOrRevoked({
              loginAt: token.loginAt,
              iat: typeof token.iat === "number" ? token.iat : null,
              passwordSetAt: account.passwordSetAt,
            });

          if (!revoked && account) {
            token.role    = account.role;
            token.plantId = account.plantId;
            token.mustChangePassword = account.mustChangePassword;
          } else {
            // 帳號被刪除、停用、超過絕對 8 小時上限或密碼已變更 —— 清空權限撤銷 Session
            token.role    = null;
            token.plantId = null;
            token.mustChangePassword = false;
          }
        } catch (error) {
          console.error("[登入] 更新 Session 權限資訊失敗（Fail-Closed）：", error);
          token.role    = null;
          token.plantId = null;
          token.mustChangePassword = false;
        }
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.role    = (token.role    as string | null) ?? null;
        session.user.plantId = (token.plantId as string | null) ?? null;
        session.user.mustChangePassword = Boolean(token.mustChangePassword);
      }
      return session;
    },
  },

  secret: resolveAuthSecret(),
};
