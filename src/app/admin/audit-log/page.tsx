import { Suspense } from "react";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { getAuthContext } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { AppShell } from "@/components/layout/AppShell";
import { Icon } from "@/components/ui/Icon";
import { redirect } from "next/navigation";

const PAGE_SIZE = 50;

type AuditSearchParams = {
  q?: string;
  action?: string;
  entity?: string;
  from?: string;
  to?: string;
  page?: string;
};

const ACTION_LABELS: Record<string, string> = {
  CREATE: "新增",
  UPDATE: "更新",
  DELETE: "刪除",
  SYSTEM: "系統",
};

const ENTITY_LABELS: Record<string, string> = {
  HazardInspection: "安衛檢查缺失",
  "HazardInspection.statusUpdate": "改善狀態更新",
  "HazardInspection.reopen": "缺失退回重開",
  "HazardInspection.void": "安衛缺失作廢",
  ContractorViolation: "承攬商違規",
  "ContractorViolation.void": "承攬商違規作廢",
  SafetyTrainingRecord: "教育訓練",
  "SafetyTrainingRecord.void": "教育訓練作廢",
  OccupationalIncident: "職災與虛驚",
  "OccupationalIncident.void": "職災通報作廢",
  MonthlyHSEPersonnel: "人力配置月報",
  "MonthlyHSEPersonnel.void": "人力月報作廢",
  WeeklyReportConfirmation: "每週零通報簽認",
  SystemDictionary: "系統字典",
  AnnualArchive: "年度全廠封存",
  "Auth.loginSuccess": "帳號登入成功",
  "Auth.loginFailed": "帳號登入失敗",
  UserPermission: "使用者權限",
  WeeklyReportImport: "週報批次匯入",
};

function actionBadgeClass(action: string): string {
  switch (action) {
    case "CREATE":
      return "border-ok-line bg-ok-soft text-ok";
    case "UPDATE":
      return "border-warn-line bg-warn-soft text-warn";
    case "DELETE":
      return "border-danger-line bg-danger-soft text-danger";
    case "SYSTEM":
    default:
      return "border-line-strong bg-surface-raised text-ink-muted";
  }
}

function taipeiDay(value: string | undefined, nextDay = false): Date | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00+08:00`);
  if (Number.isNaN(date.getTime())) return undefined;
  if (nextDay) date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

function pageHref(params: AuditSearchParams, page: number) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key !== "page" && value) query.set(key, value);
  }
  query.set("page", String(page));
  return `/admin/audit-log?${query.toString()}`;
}

async function AuditLogContent({ searchParams }: { searchParams: Promise<AuditSearchParams> }) {
  const authCtx = await getAuthContext();
  if (!authCtx) redirect("/login");
  if (authCtx.mustChangePassword) redirect("/account/change-password?first=1");
  if (!authCtx.isHeadquarters) redirect("/dashboard");

  const params = await searchParams;
  const q = (params.q ?? "").trim().slice(0, 100);
  const action = ["CREATE", "UPDATE", "DELETE", "SYSTEM"].includes(params.action ?? "") ? params.action : undefined;
  const entity = (params.entity ?? "").trim() || undefined;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const from = taipeiDay(params.from);
  const to = taipeiDay(params.to, true);

  const where: Prisma.AuditLogWhereInput = {
    ...(action ? { action } : {}),
    ...(entity ? { entity } : {}),
    ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } } : {}),
    ...(q ? {
      OR: [
        { performedBy: { contains: q, mode: "insensitive" } },
        { entity: { contains: q, mode: "insensitive" } },
        { entityId: { contains: q, mode: "insensitive" } },
      ],
    } : {}),
  };

  const [logs, total, entityRows] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ distinct: ["entity"], select: { entity: true }, orderBy: { entity: "asc" } }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <AppShell activeTab="dashboard">
      <div className="min-h-screen px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="border-b border-line pb-5">
            <h2 className="text-xl font-bold tracking-tight text-ink">稽核日誌</h2>
            <p className="mt-1 text-xs text-ink-muted">記錄所有新增、修改、刪除與週報批次匯入操作（批次匯入以單次匯入為一筆）。</p>
          </div>

          <form className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-surface p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
            <div className="lg:col-span-2">
              <label htmlFor="audit-q" className="mb-1 block text-xs font-semibold text-ink-muted">操作者／功能／紀錄 ID</label>
              <input id="audit-q" name="q" defaultValue={q} placeholder="輸入關鍵字" className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent" />
            </div>
            <div>
              <label htmlFor="audit-action" className="mb-1 block text-xs font-semibold text-ink-muted">動作</label>
              <select id="audit-action" name="action" defaultValue={action ?? ""} className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent">
                <option value="">全部</option><option value="CREATE">新增</option><option value="UPDATE">更新</option><option value="DELETE">刪除</option><option value="SYSTEM">系統</option>
              </select>
            </div>
            <div>
              <label htmlFor="audit-entity" className="mb-1 block text-xs font-semibold text-ink-muted">功能</label>
              <select id="audit-entity" name="entity" defaultValue={entity ?? ""} className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent">
                <option value="">全部</option>
                {entityRows.map((row) => <option key={row.entity} value={row.entity}>{ENTITY_LABELS[row.entity] ?? row.entity}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="audit-from" className="mb-1 block text-xs font-semibold text-ink-muted">起始日期</label>
              <input id="audit-from" name="from" type="date" defaultValue={params.from ?? ""} className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent" />
            </div>
            <div>
              <label htmlFor="audit-to" className="mb-1 block text-xs font-semibold text-ink-muted">結束日期</label>
              <input id="audit-to" name="to" type="date" defaultValue={params.to ?? ""} className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent" />
            </div>
            <div className="flex items-end gap-2 lg:col-span-6">
              <button type="submit" className="inline-flex min-h-11 items-center gap-2 rounded-md bg-accent px-5 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover"><Icon name="search" size={14} />套用篩選</button>
              <Link href="/admin/audit-log" className="inline-flex min-h-11 items-center rounded-md border border-line-strong bg-surface px-4 text-sm font-semibold text-ink-muted transition hover:bg-surface-raised hover:text-ink">清除</Link>
              <span className="ml-auto text-xs text-ink-faint">共 {total.toLocaleString("zh-TW")} 筆</span>
            </div>
          </form>

          <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm text-ink-muted">
                <thead className="border-b border-line bg-surface-inset text-xs text-ink-faint"><tr><th className="px-5 py-3.5 font-semibold">時間</th><th className="px-5 py-3.5 font-semibold">動作</th><th className="px-5 py-3.5 font-semibold">功能／對象</th><th className="px-5 py-3.5 font-semibold">操作者</th><th className="px-5 py-3.5 font-semibold">變更細節</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {logs.length === 0 ? <tr><td colSpan={5} className="px-6 py-12 text-center text-ink-faint">沒有符合篩選條件的紀錄</td></tr> : logs.map((log) => {
                    const dt = new Date(log.createdAt);
                    return <tr key={log.id} className="transition hover:bg-surface-raised">
                      <td className="whitespace-nowrap px-5 py-4 font-numeric"><p>{dt.toLocaleDateString("zh-TW")}</p><p className="text-xs text-ink-faint">{dt.toLocaleTimeString("zh-TW", { hour12: false })}</p></td>
                      <td className="px-5 py-4"><span className={`inline-flex rounded-full border px-2.5 py-0.5 text-2xs font-semibold ${actionBadgeClass(log.action)}`}>{ACTION_LABELS[log.action] ?? log.action}</span></td>
                      <td className="px-5 py-4"><p className="font-semibold text-ink">{ENTITY_LABELS[log.entity] ?? log.entity}</p><p className="max-w-52 truncate text-xs text-ink-faint" title={log.entityId}>ID: {log.entityId}</p></td>
                      <td className="px-5 py-4">{log.performedBy}</td>
                      <td className="max-w-sm px-5 py-4"><details><summary className="cursor-pointer text-xs font-semibold text-accent hover:underline">檢視內容</summary><div className="mt-2 max-h-40 overflow-auto break-all rounded-md border border-line bg-surface-inset p-2 text-xs">{log.before && <p>變更前：{log.before}</p>}{log.after && <p>變更後：{log.after}</p>}</div></details></td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-line md:hidden">
              {logs.length === 0 ? <li className="px-5 py-12 text-center text-sm text-ink-faint">沒有符合篩選條件的紀錄</li> : logs.map((log) => {
                const dt = new Date(log.createdAt);
                return <li key={log.id} className="space-y-2 px-4 py-4">
                  <div className="flex items-center justify-between gap-2"><span className="font-semibold text-ink">{ENTITY_LABELS[log.entity] ?? log.entity}</span><span className="text-xs text-ink-faint">{dt.toLocaleString("zh-TW", { hour12: false })}</span></div>
                  <p className="text-sm text-ink-muted">{log.performedBy}</p>
                  <div className="flex items-center justify-between"><span className={`inline-flex rounded-full border px-2.5 py-0.5 text-2xs font-semibold ${actionBadgeClass(log.action)}`}>{ACTION_LABELS[log.action] ?? log.action}</span><details className="text-xs"><summary className="cursor-pointer font-semibold text-accent hover:underline">檢視內容</summary><div className="mt-2 max-h-40 overflow-auto break-all rounded-md border border-line bg-surface-inset p-2">{log.before && <p>變更前：{log.before}</p>}{log.after && <p>變更後：{log.after}</p>}</div></details></div>
                </li>;
              })}
            </ul>
          </div>

          {totalPages > 1 && <nav aria-label="稽核日誌分頁" className="flex items-center justify-center gap-3">
            {page > 1 && <Link href={pageHref(params, page - 1)} className="inline-flex min-h-11 items-center rounded-md border border-line-strong bg-surface px-4 text-sm font-semibold text-ink-muted transition hover:border-accent hover:text-accent">上一頁</Link>}
            <span className="text-sm text-ink-muted">第 {page} / {totalPages} 頁</span>
            {page < totalPages && <Link href={pageHref(params, page + 1)} className="inline-flex min-h-11 items-center rounded-md border border-line-strong bg-surface px-4 text-sm font-semibold text-ink-muted transition hover:border-accent hover:text-accent">下一頁</Link>}
          </nav>}
        </div>
      </div>
    </AppShell>
  );
}

export default function AuditLogPage({ searchParams }: { searchParams: Promise<AuditSearchParams> }) {
  return <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-base text-sm text-ink-faint">載入稽核日誌…</div>}><AuditLogContent searchParams={searchParams} /></Suspense>;
}
