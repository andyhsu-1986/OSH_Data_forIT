import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

export default function UnauthorizedPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-base px-4 py-8 sm:px-6">
      <div className="mx-auto w-full max-w-md animate-scaleIn">
        <div className="overflow-hidden rounded-lg border border-line border-t-[3px] border-t-danger bg-surface shadow-sm">
          <div className="space-y-5 p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <Icon name="lock" size={22} className="text-danger" />
              <div>
                <h1 className="text-lg font-bold tracking-tight text-ink">尚無存取權限</h1>
                <p className="text-xs text-ink-faint">HTTP 403</p>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-ink-muted">
              您的帳號尚未列入「職業安全衛生資訊管理平台」的使用者白名單，目前無法進入系統。
            </p>

            <div className="space-y-2.5 rounded-md border border-line bg-surface-raised px-4 py-3.5 text-left">
              <p className="text-xs font-semibold text-ink">權限開通步驟</p>
              <ol className="space-y-1.5 text-xs text-ink-muted">
                {[
                  "向所屬廠區職安人員提出開通申請",
                  "由總處管理員將公司信箱加入白名單並設定初始密碼",
                  "首次登入後依指示變更密碼即可使用",
                ].map((step, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface font-numeric text-2xs font-semibold text-ink-muted">
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
              <Link
                href="/login"
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md bg-accent px-5 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover"
              >
                返回登入頁
              </Link>
            </div>
          </div>
        </div>

        <p className="mt-4 text-center text-2xs text-ink-faint">
          © 2026 職業安全衛生資訊管理平台
        </p>
      </div>
    </div>
  );
}
