"use client";

import { Icon } from "@/components/ui/Icon";
import React, { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { signOut } from "next-auth/react";
import { ApiError, fetchApi, type ApiResponse } from "@/lib/fetchApi";
import { AppShell } from "@/components/layout/AppShell";
import { PASSWORD_MIN_LENGTH } from "@/lib/password";

const inputCls =
  "min-h-11 w-full rounded-md border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent transition";

function ChangePasswordContent() {
  const searchParams = useSearchParams();
  const isFirstLogin = searchParams.get("first") === "1";
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword]         = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting]       = useState(false);
  const [error, setError]                     = useState("");
  const [done, setDone]                       = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (newPassword !== confirmPassword) {
      setError("兩次輸入的新密碼不一致");
      return;
    }

    setIsSubmitting(true);
    try {
      const json = await fetchApi<ApiResponse>("/api/account/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      if (json.success) {
        setDone(true);
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      } else {
        setError(json.error ?? "變更失敗，請稍後再試");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "無法連線至伺服器，請稍後再試");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AppShell activeTab="dashboard">
      <div className="min-h-screen px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-md space-y-6">

          <div className="border-b border-line pb-4">
            <h2 className="text-xl font-bold tracking-tight text-ink">變更密碼</h2>
            <p className="mt-1 text-xs text-ink-muted">
              密碼長度至少 {PASSWORD_MIN_LENGTH} 個字元，須同時包含英文字母與數字。
            </p>
          </div>

          {isFirstLogin && !done && (
            <div className="rounded-lg border border-warn-line bg-warn-soft px-4 py-3 text-xs leading-relaxed text-warn">
              <p className="font-semibold">首次登入請先變更密碼</p>
              <p className="mt-1">
                目前使用的是管理員代設的初始密碼，請先設定一組只有您本人知道的新密碼。
              </p>
            </div>
          )}

          {done ? (
            <div className="space-y-4 rounded-lg border border-ok-line bg-ok-soft p-6 text-center shadow-sm">
              <Icon name="check-circle" size={28} className="mx-auto text-ok" />
              <h3 className="text-base font-bold text-ink">密碼已更新</h3>
              <p className="text-xs leading-relaxed text-ink-muted">
                為了讓新密碼生效，請使用新密碼重新登入。
              </p>
              <div className="flex justify-center pt-1">
                <button
                  onClick={() => signOut({ callbackUrl: "/login" })}
                  className="inline-flex min-h-11 items-center gap-2 rounded-md bg-accent px-5 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover"
                >
                  <Icon name="logout" size={15} />用新密碼重新登入
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="space-y-4 rounded-lg border border-line bg-surface p-6 shadow-sm"
            >
              <div className="space-y-1.5">
                <label htmlFor="current" className="block text-xs font-semibold text-ink-muted">
                  目前密碼 <span className="text-danger">*</span>
                </label>
                <input
                  id="current"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => { setCurrentPassword(e.target.value); setError(""); }}
                  className={inputCls}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="next" className="block text-xs font-semibold text-ink-muted">
                  新密碼 <span className="text-danger">*</span>
                </label>
                <input
                  id="next"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => { setNewPassword(e.target.value); setError(""); }}
                  className={inputCls}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="confirm" className="block text-xs font-semibold text-ink-muted">
                  再次輸入新密碼 <span className="text-danger">*</span>
                </label>
                <input
                  id="confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => { setConfirmPassword(e.target.value); setError(""); }}
                  className={inputCls}
                  required
                />
                {confirmPassword && newPassword !== confirmPassword && (
                  <p className="text-2xs text-warn">兩次輸入的新密碼不一致</p>
                )}
              </div>

              {error && (
                <div role="alert" className="rounded-md border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-accent py-2.5 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? "更新中…" : "更新密碼"}
              </button>
            </form>
          )}
        </div>
      </div>
    </AppShell>
  );
}

export default function ChangePasswordPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-base">
        <div className="text-sm text-ink-faint">載入中…</div>
      </div>
    }>
      <ChangePasswordContent />
    </Suspense>
  );
}
