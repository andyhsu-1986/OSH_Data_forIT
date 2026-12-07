import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-base px-4 text-ink">
      <section className="w-full max-w-md rounded-lg border border-line bg-surface p-7 text-center shadow-sm">
        <Icon name="search" size={28} className="mx-auto text-ink-faint" />
        <h1 className="mt-3 text-lg font-bold">找不到這個頁面</h1>
        <p className="mt-2 text-sm text-ink-muted">網址可能已變更，或您沒有可用的操作入口。</p>
        <Link
          href="/dashboard"
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-md bg-accent px-5 text-sm font-semibold text-accent-fg transition hover:bg-accent-hover"
        >
          返回數據看板
        </Link>
      </section>
    </main>
  );
}
