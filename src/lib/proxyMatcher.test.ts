import { describe, it, expect } from "vitest";
import { config } from "@/proxy";

/**
 * 將 proxy.ts 的 API matcher 字串轉為可測試的正則（比對整段 pathname），
 * 確保任何未來修改 matcher 時不會誤放行敏感 API 或誤擋公開端點。
 */
function matchesApiProtection(pathname: string): boolean {
  const apiMatcher = config.matcher.find((m) => m.startsWith("/api/"));
  if (!apiMatcher) {
    throw new Error("proxy.ts 缺少 /api/ 保護規則");
  }
  const regex = new RegExp(`^${apiMatcher}$`);
  return regex.test(pathname);
}

describe("proxy.ts API 存取控制 matcher", () => {
  it("公開放行 /api/auth 與 /api/auth/*（NextAuth 認證端點）", () => {
    expect(matchesApiProtection("/api/auth")).toBe(false);
    expect(matchesApiProtection("/api/auth/session")).toBe(false);
    expect(matchesApiProtection("/api/auth/callback/credentials")).toBe(false);
  });

  it("公開放行 /api/health（供監控探針檢查資料庫連線）", () => {
    expect(matchesApiProtection("/api/health")).toBe(false);
    expect(matchesApiProtection("/api/health/")).toBe(false);
  });

  it("絕不誤放行前綴相似的非公開路由（例如 /api/authz、/api/health-debug）", () => {
    expect(matchesApiProtection("/api/authz")).toBe(true);
    expect(matchesApiProtection("/api/auth-evil")).toBe(true);
    expect(matchesApiProtection("/api/health-debug")).toBe(true);
    expect(matchesApiProtection("/api/healthz")).toBe(true);
  });

  it("強制保護所有業務、管理與報表 API 路由", () => {
    expect(matchesApiProtection("/api/dashboard/summary")).toBe(true);
    expect(matchesApiProtection("/api/hazard-inspections")).toBe(true);
    expect(matchesApiProtection("/api/records/void")).toBe(true);
    expect(matchesApiProtection("/api/reports/annual-archive")).toBe(true);
    expect(matchesApiProtection("/api/user-permissions")).toBe(true);
    expect(matchesApiProtection("/api/system-dictionaries")).toBe(true);
    expect(matchesApiProtection("/api/weekly-confirmations")).toBe(true);
  });

  it("涵蓋所有頁面路由（含 /admin/:path* 與 /account/:path*）", () => {
    expect(config.matcher).toContain("/dashboard/:path*");
    expect(config.matcher).toContain("/forms/:path*");
    expect(config.matcher).toContain("/reports/:path*");
    expect(config.matcher).toContain("/admin/:path*");
    expect(config.matcher).toContain("/improvement-tracking/:path*");
    expect(config.matcher).toContain("/account/:path*");
  });
});
