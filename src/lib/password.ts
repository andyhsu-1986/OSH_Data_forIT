import bcrypt from "bcryptjs";

/**
 * 密碼處理工具
 *
 * 系統「絕不」儲存明文密碼。設定密碼時先用 bcrypt 轉成一串不可逆的雜湊值，
 * 驗證時是把使用者輸入的密碼重新雜湊後比對，而不是把原密碼解回來。
 * 因此即使資料庫外洩，也無法還原出任何人的密碼。
 */

// bcrypt 運算強度。數字每加 1，破解難度加倍、登入耗時也加倍。
// 10 是目前的通用建議值（約 50~100ms），足以擋住暴力破解又不影響登入體驗。
const SALT_ROUNDS = 10;

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;

/**
 * 固定虛擬雜湊（cost=10）。
 * 當嘗試登入的帳號不存在或已停用時仍比對一次，消除「有帳號 vs 無帳號」的回應時間差（Timing Side-Channel）。
 */
export const DUMMY_BCRYPT_HASH =
  "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

/** 密碼強度規則檢查。通過回傳 null，不通過回傳給使用者看的錯誤訊息。 */
export function validatePasswordStrength(password: string): string | null {
  if (!password || password.length < PASSWORD_MIN_LENGTH) {
    return `密碼長度至少需要 ${PASSWORD_MIN_LENGTH} 個字元`;
  }
  if (Buffer.byteLength(password, "utf8") > PASSWORD_MAX_BYTES) {
    // bcrypt 只會採用前 72 個 UTF-8 位元組（中文字每字佔 3 bytes），超過的部分會被靜默忽略
    return "密碼長度不可超過 72 位元組（若含中文字請縮短長度）";
  }
  if (!/[A-Za-z]/.test(password)) {
    return "密碼必須包含至少一個英文字母";
  }
  if (!/[0-9]/.test(password)) {
    return "密碼必須包含至少一個數字";
  }
  return null;
}

/** 把明文密碼轉成可存進資料庫的雜湊值。 */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

/**
 * 驗證明文密碼是否與資料庫中的雜湊值相符。
 * hash 為 null（帳號尚未設定密碼）時一律回傳 false。
 */
export async function verifyPassword(
  password: string,
  hash: string | null | undefined
): Promise<boolean> {
  if (!hash) return false;
  return bcrypt.compare(password, hash);
}
