import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { isSessionExpiredOrRevoked } from "@/lib/session-policy";

/**
 * 全站存取控制。
 *
 * 頁面請求：未登入時導向 /login，並把原本的網址帶在 callbackUrl，
 *           登入成功後自動回到原本要去的地方。
 *
 * API 請求：未登入時回傳 401 的 JSON，「不」導向登入頁。
 *           若導向登入頁，前端拿到的會是一整頁 HTML，
 *           在解析 JSON 時直接爆掉，使用者只會看到壞掉的畫面，
 *           而不是「請重新登入」。
 *
 * 開發旁路（?dev=true / dev_mode Cookie）必須同時滿足兩個條件才會生效：
 *   1. NODE_ENV = development
 *   2. .env 中 ENABLE_DEV_BYPASS = "true"
 * 雙重條件是為了避免正式環境誤設 NODE_ENV 時整站門戶洞開。預設為關閉。
 */
const devBypassEnabled =
  process.env.NODE_ENV === "development" &&
  process.env.ENABLE_DEV_BYPASS === "true";

export default async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const isApiRoute = pathname.startsWith("/api/");

  if (devBypassEnabled) {
    const hasDevParam = req.nextUrl.searchParams.get("dev") === "true";
    const hasDevCookie = req.cookies.has("dev_mode");
    if (isApiRoute && hasDevCookie) return NextResponse.next();
    if (!isApiRoute && (hasDevParam || hasDevCookie)) return NextResponse.next();
  }

  const token = await getToken({
    req,
    secret: process.env.NEXTAUTH_SECRET,
  });

  const tokenExpired =
    !token ||
    !token.role ||
    isSessionExpiredOrRevoked({
      loginAt: typeof token.loginAt === "number" ? token.loginAt : null,
      iat: typeof token.iat === "number" ? token.iat : null,
    });

  if (token && !tokenExpired) {
    // 管理員代設或重設的密碼，使用者必須先自行變更才能使用系統。
    // 只放行變更密碼頁本身與其 API，其餘一律導向該頁。
    const mustChange = token.mustChangePassword === true;
    const isChangePasswordPage = pathname === "/account/change-password";
    const isChangePasswordApi = pathname === "/api/account/change-password";

    if (mustChange && !isChangePasswordPage && !isChangePasswordApi) {
      if (isApiRoute) {
        return NextResponse.json(
          {
            success: false,
            error: "請先變更密碼後才能使用系統",
            code: "PASSWORD_CHANGE_REQUIRED",
          },
          { status: 403 }
        );
      }
      return NextResponse.redirect(new URL("/account/change-password?first=1", req.url));
    }

    // 管理頁面一律只允許總處管理員進入（各頁面 Server Component 與 API 亦會二次查庫把關）
    if (pathname.startsWith("/admin") && token.role !== "總處管理員") {
      return NextResponse.redirect(new URL("/dashboard", req.url));
    }

    return NextResponse.next();
  }

  if (isApiRoute) {
    return NextResponse.json(
      {
        success: false,
        error: "未登入或 Session 已逾期，請重新登入",
        code: "UNAUTHENTICATED",
      },
      { status: 401 }
    );
  }

  const loginUrl = new URL("/login", req.url);
  loginUrl.searchParams.set("callbackUrl", `${pathname}${search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/forms/:path*",
    "/reports/:path*",
    "/admin/:path*",
    "/improvement-tracking/:path*",
    "/account/:path*",
    // 保護所有 API 路由（只排除 /api/auth/* 與 /api/health，避免誤放行 /api/authz 或 /api/healthz）
    "/api/((?!auth(?:/|$)|health(?:/|$)).*)",
  ],
};
