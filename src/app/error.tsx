"use client";

import { useEffect } from "react";
import { Icon } from "@/components/ui/Icon";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[頁面錯誤]", error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-base px-4 text-ink">
      <section className="w-full max-w-md rounded-lg border border-line border-t-[3px] border-t-danger bg-surface p-7 text-center shadow-sm">
        <Icon name="alert-triangle" size={28} className="mx-auto text-danger" />
        <h1 className="mt-3 text-lg font-bold">系統暫時異常</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          本頁無法正常顯示，請先重新載入。若問題持續發生，請聯繫系統管理員。
        </p>
        {error.digest && <p className="mt-2 font-mono text-2xs text-ink-faint">錯誤識別碼：{error.digest}</p>}
        <button
          type="button"
          onClick={reset}
          className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-accent px-5 text-sm font-semibold text-accent-fg transition hover:bg-accent-hover"
        >
          <Icon name="refresh" size={15} />重新載入
        </button>
      </section>
    </main>
  );
}
