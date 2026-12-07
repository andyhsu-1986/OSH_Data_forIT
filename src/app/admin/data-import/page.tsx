import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

/**
 * /admin/data-import —— 已停用（2026-08-20）
 */
export default function DataImportRetiredPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-base px-4 py-8 sm:px-6">
      <div className="mx-auto w-full max-w-md">
        <div className="overflow-hidden rounded-lg border border-line border-t-[3px] border-t-warn bg-surface shadow-sm">
          <div className="space-y-5 p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <Icon name="form" size={22} className="text-warn" />
              <div>
                <h1 className="text-lg font-bold tracking-tight text-ink">此匯入功能已停用</h1>
                <p className="text-xs text-ink-faint">已由「週報批次匯入」取代</p>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-ink-muted">
              舊版通用 CSV／Excel 匯入未檢查上傳者權限與廠區歸屬，亦無稽核紀錄，已於 2026-08-20 停用。
            </p>

            <div className="space-y-2 rounded-md border border-line bg-surface-raised px-4 py-3.5 text-left">
              <p className="text-xs font-semibold text-ink">改用方式</p>
              <ul className="space-y-1 text-xs text-ink-muted">
                <li>· 歷史資料請改用「週報批次匯入」，一次匯入一個廠、一個年度</li>
                <li>· 匯入前可先預覽檢查內容，確認無誤再寫入</li>
                <li>· 職災與虛驚不走匯入，請由各廠以線上表單填報</li>
              </ul>
            </div>

            <Link
              href="/admin/weekly-report-import"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-accent px-5 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover"
            >
              <Icon name="upload" size={15} />前往週報批次匯入
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
