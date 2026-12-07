import { describe, it, expect } from "vitest";
import { validatePasswordStrength } from "@/lib/password";
import {
  SESSION_MAX_AGE_MS,
  extractClientIp,
  isSessionExpiredOrRevoked,
  maskEmailForLog,
} from "@/lib/session-policy";

describe("validatePasswordStrength（含 UTF-8 72 位元組上限）", () => {
  it("接受合法英數混合密碼", () => {
    expect(validatePasswordStrength("Safety2026")).toBeNull();
    expect(validatePasswordStrength("a".repeat(71) + "1")).toBeNull();
  });

  it("拒絕過短、缺英文或缺數字的密碼", () => {
    expect(validatePasswordStrength("a123456")).not.toBeNull();
    expect(validatePasswordStrength("12345678")).not.toBeNull();
    expect(validatePasswordStrength("abcdefgh")).not.toBeNull();
  });

  it("依 UTF-8 位元組而非字元數攔截超過 72 bytes 的密碼（含中文字）", () => {
    // 24 個中文字 = 72 bytes，再加上 "a1" 共 74 bytes（字元數僅 26，但已超過 bcrypt 上限）
    const cjkTooLong = "安".repeat(24) + "a1";
    expect(cjkTooLong.length).toBeLessThan(72);
    expect(validatePasswordStrength(cjkTooLong)).toContain("72");

    // 23 個中文字 = 69 bytes，加 "a1" 共 71 bytes → 合法
    const cjkOk = "安".repeat(23) + "a1";
    expect(validatePasswordStrength(cjkOk)).toBeNull();
  });
});

describe("isSessionExpiredOrRevoked（絕對 8 小時效期與改密撤銷）", () => {
  const baseMs = Date.UTC(2026, 10, 30, 0, 0, 0);

  it("登入後 8 小時內且密碼未變動時有效", () => {
    expect(
      isSessionExpiredOrRevoked({
        loginAt: baseMs,
        passwordSetAt: new Date(baseMs - 60_000),
        nowMs: baseMs + SESSION_MAX_AGE_MS - 1_000,
      })
    ).toBe(false);
  });

  it("超過 8 小時絕對上限即失效（不受輪詢續期影響）", () => {
    expect(
      isSessionExpiredOrRevoked({
        loginAt: baseMs,
        nowMs: baseMs + SESSION_MAX_AGE_MS + 1_000,
      })
    ).toBe(true);
  });

  it("密碼在登入之後被變更或重設，舊 Session 立即撤銷", () => {
    expect(
      isSessionExpiredOrRevoked({
        loginAt: baseMs,
        passwordSetAt: new Date(baseMs + 5_000),
        nowMs: baseMs + 10_000,
      })
    ).toBe(true);
  });

  it("缺少 loginAt 與 iat 時採 Fail-Closed（視為失效）", () => {
    expect(isSessionExpiredOrRevoked({ nowMs: baseMs })).toBe(true);
  });

  it("舊版僅含秒級 iat 的 Cookie 仍可正確判斷效期", () => {
    const iatSec = Math.floor(baseMs / 1000);
    expect(
      isSessionExpiredOrRevoked({ iat: iatSec, nowMs: baseMs + 3_600_000 })
    ).toBe(false);
    expect(
      isSessionExpiredOrRevoked({ iat: iatSec, nowMs: baseMs + SESSION_MAX_AGE_MS + 5_000 })
    ).toBe(true);
  });
});

describe("extractClientIp 與 maskEmailForLog", () => {
  const makeHeaders = (map: Record<string, string>) => ({
    get: (k: string) => map[k.toLowerCase()] ?? null,
  });

  it("取出 x-forwarded-for 第一個合法 IP 並移除埠號", () => {
    expect(
      extractClientIp(makeHeaders({ "x-forwarded-for": "203.0.113.9:51234, 10.0.0.1" }))
    ).toBe("203.0.113.9");
    expect(extractClientIp(makeHeaders({ "x-real-ip": "::1" }))).toBe("::1");
  });

  it("拒絕非 IP 格式或超長偽造標頭", () => {
    expect(extractClientIp(makeHeaders({ "x-forwarded-for": "evil<script>alert(1)</script>" }))).toBeNull();
    expect(extractClientIp(makeHeaders({ "x-forwarded-for": "1".repeat(100) }))).toBeNull();
  });

  it("遮罩信箱避免明文進 console", () => {
    expect(maskEmailForLog("user.name@company.example")).toBe("u***@company.example");
    expect(maskEmailForLog("invalid")).toBe("***");
  });
});
