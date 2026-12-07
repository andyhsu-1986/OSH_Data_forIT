/**
 * Session 效期、密碼變更撤銷、IP 擷取與日誌遮罩純邏輯。
 *
 * 刻意不引入 Prisma 或 Node 專屬模組，讓 `src/proxy.ts`、`src/lib/auth.ts`
 * 與 Vitest 單元測試都可以直接共用同一套規則。
 */

/** 單次登入絕對最長效期：8 小時（約一個上班日），不因輪詢而無限順延。 */
export const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;
export const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SECONDS * 1000;

export interface SessionValidityInput {
  /** 登入當下寫入 JWT 的毫秒時間戳（不可隨 refresh 覆寫） */
  loginAt?: number | null;
  /** 舊版 Token 退而使用的秒級簽發時間（NextAuth 預設 iat） */
  iat?: number | null;
  /** 資料庫記錄之密碼最後設定／變更時間；若晚於登入時間，舊 Session 一律失效 */
  passwordSetAt?: Date | string | null;
  /** 供測試注入的當前毫秒時間戳，預設為 Date.now() */
  nowMs?: number;
}

/**
 * 判斷 JWT Session 是否已超過 8 小時絕對上限，或因密碼變更／重設而應立即撤銷。
 */
export function isSessionExpiredOrRevoked(input: SessionValidityInput): boolean {
  const issuedAtMs =
    typeof input.loginAt === "number" && Number.isFinite(input.loginAt)
      ? input.loginAt
      : typeof input.iat === "number" && Number.isFinite(input.iat)
        ? input.iat * 1000
        : null;

  if (issuedAtMs === null) return true;

  const nowMs = input.nowMs ?? Date.now();
  if (nowMs - issuedAtMs > SESSION_MAX_AGE_MS) {
    return true;
  }

  if (input.passwordSetAt) {
    const pwMs =
      input.passwordSetAt instanceof Date
        ? input.passwordSetAt.getTime()
        : new Date(input.passwordSetAt).getTime();
    if (Number.isFinite(pwMs) && pwMs > issuedAtMs) {
      return true;
    }
  }

  return false;
}

const VALID_IP_RE = /^[0-9a-fA-F:.]{3,45}$/;

/**
 * 安全擷取用戶端 IP（供 AuditLog 記錄）。
 * 防止呼叫端塞入超長或非 IP 字串污染日誌；若無合法格式則回傳 null。
 */
export function extractClientIp(
  headers: Pick<Headers, "get"> | null | undefined
): string | null {
  if (!headers) return null;

  const raw = headers.get("x-forwarded-for") ?? headers.get("x-real-ip");
  if (!raw) return null;

  const first = raw.split(",")[0]?.trim();
  if (!first) return null;

  // 去掉 IPv4 尾端埠號（例如 "203.0.113.5:54321"）與 IPv6 方括號（例如 "[::1]:8080"）
  let candidate = first;
  if (candidate.startsWith("[")) {
    const endBracket = candidate.indexOf("]");
    if (endBracket > 1) candidate = candidate.slice(1, endBracket);
  } else if (candidate.includes(".") && candidate.includes(":")) {
    candidate = candidate.split(":")[0] ?? candidate;
  }

  if (!VALID_IP_RE.test(candidate)) return null;
  return candidate.slice(0, 45);
}

/**
 * 遮罩電子郵件供系統日誌使用，避免明文信箱直接寫進 stdout。
 * 例：user.name@company.example → u***@company.example
 */
export function maskEmailForLog(email: string): string {
  const trimmed = email.trim();
  const at = trimmed.indexOf("@");
  if (at <= 0) return "***";
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  return `${local[0]}***@${domain}`;
}
