"use client";

import React, { Suspense, useState } from "react";
import Image from "next/image";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";

/**
 * 只允許導向站內路徑，避免登入後被帶到外部網站。
 */
function toInternalPath(raw: string | null): string {
  if (!raw) return "/dashboard";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return "/dashboard";
  }
  return raw;
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError]       = useState("");

  const callbackUrl = toInternalPath(searchParams.get("callbackUrl"));
  const justChanged = searchParams.get("changed") === "1";
  const wasDisabled = searchParams.get("disabled") === "1";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!email.trim() || !password) {
      setError("請輸入公司信箱與密碼");
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await signIn("credentials", {
        email: email.trim(),
        password,
        redirect: false,
      });

      if (result?.error) {
        setError("信箱或密碼不正確。若為新帳號，請確認總處管理員已設定密碼。");
        setIsSubmitting(false);
        return;
      }

      router.push(callbackUrl);
      router.refresh();
    } catch {
      setError("無法連線至伺服器，請稍後再試。");
      setIsSubmitting(false);
    }
  };

  const inputCls =
    "min-h-11 w-full rounded-md border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent transition";

  return (
    <div className="flex min-h-screen items-center justify-center bg-base px-4 py-10">
      <div className="w-full max-w-sm space-y-6">

        {/* 品牌標頭 */}
        <div className="space-y-3 text-center">
          <div className="mx-auto flex h-20 w-48 items-center justify-center px-3">
            <Image src="/tcc-logo.png" alt="台灣水泥 TCC" width={168} height={76} priority className="h-auto w-full" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-ink">
              職業安全衛生資訊管理平台
            </h1>
            <p className="mt-1 text-xs text-ink-faint">請使用公司信箱登入</p>
          </div>
        </div>

        {/* 登入表單 */}
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-lg border border-line bg-surface p-6 shadow-sm"
        >
          <div className="space-y-1.5">
            <label htmlFor="email" className="block text-xs font-semibold text-ink-muted">
              公司信箱
            </label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setError(""); }}
              placeholder="請輸入公司信箱"
              className={inputCls}
              disabled={isSubmitting}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="password" className="block text-xs font-semibold text-ink-muted">
              密碼
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError(""); }}
                placeholder="請輸入密碼"
                className={`${inputCls} pr-16`}
                disabled={isSubmitting}
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-1.5 top-1/2 inline-flex min-h-11 -translate-y-1/2 items-center rounded px-2.5 text-xs font-semibold text-ink-faint transition hover:text-ink"
                tabIndex={-1}
              >
                {showPassword ? "隱藏" : "顯示"}
              </button>
            </div>
          </div>

          {justChanged && !error && (
            <div className="rounded-md border border-ok-line bg-ok-soft px-3.5 py-2.5 text-xs text-ok">
              密碼已變更，請使用新密碼登入。
            </div>
          )}

          {wasDisabled && !error && (
            <div role="status" className="rounded-md border border-warn-line bg-warn-soft px-3.5 py-2.5 text-xs text-warn">
              此帳號已停用或權限已撤銷，系統已自動登出。如有疑問請聯繫總處管理員。
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-md border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs leading-relaxed text-danger"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-accent py-2.5 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                登入中…
              </>
            ) : (
              "登入"
            )}
          </button>

          <p className="border-t border-line pt-4 text-center text-2xs leading-relaxed text-ink-faint">
            本系統採白名單管理，帳號由總處管理員建立。
            <br />
            忘記密碼或無法登入，請聯繫總處管理員重設。
          </p>
        </form>

        <p className="text-center text-2xs text-ink-faint">
          © 2026 職業安全衛生資訊管理平台
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-base">
        <div className="text-sm text-ink-faint">載入中…</div>
      </div>
    }>
      <LoginContent />
    </Suspense>
  );
}
