"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { PLANT_GROUPS, ALL_PLANTS } from "@/lib/plants";
import { Icon, type IconName } from "@/components/ui/Icon";
import { useTheme } from "@/components/providers/ThemeProvider";
import { useOverdueCount } from "@/hooks/useOverdueCount";
import { clearFieldSuggestionsCache } from "@/hooks/useFieldSuggestions";

export interface AppShellProps {
  children: React.ReactNode;
  activeTab?: "dashboard" | "forms" | "home" | "reports" | "tracking";
  /** 保留舊介面相容（不再疊加裝飾性網格背景） */
  texture?: boolean;
  /** 大螢幕模式：隱藏導覽列，讓畫面滿版投影 */
  chromeless?: boolean;
}

const NAV_ITEMS: { key: string; href: string; icon: IconName; label: string }[] = [
  { key: "dashboard", href: "/dashboard",            icon: "dashboard", label: "數據看板" },
  { key: "forms",     href: "/forms",                icon: "form",      label: "週報填報" },
  { key: "tracking",  href: "/improvement-tracking", icon: "wrench",    label: "改善追蹤" },
  { key: "reports",   href: "/reports",              icon: "report",    label: "報表中心" },
];

export function AppShell({
  children,
  activeTab = "dashboard",
  texture = false,
  chromeless = false,
}: AppShellProps) {
  void texture;
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const { theme, toggleTheme } = useTheme();

  const [menuOpen, setMenuOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [plantQuery, setPlantQuery] = useState("");
  const [plantPickerOpen, setPlantPickerOpen] = useState(false);

  const overdue        = useOverdueCount();
  const userEmail      = session?.user?.email ?? "";
  const userRole       = session?.user?.role ?? null;
  const userPlantId    = session?.user?.plantId ?? null;
  const isHeadquarters = userRole === "總處管理員";
  const isSupervisor   = userRole === "廠區主管";

  const visibleNavItems = NAV_ITEMS.filter((item) => !(isSupervisor && item.key === "forms"));

  // 清除共用廠區電腦上的本機暫存草稿與離線佇列，避免下一位登入者看到他人填報內容
  const clearLocalDraftsAndQueue = () => {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && (key.startsWith("osh-draft:") || key.startsWith("osh-queue:"))) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // 忽略隱私模式或停用 storage 時的存取錯誤
    }
    clearFieldSuggestionsCache();
  };

  const handleSignOut = () => {
    setMenuOpen(false);
    clearLocalDraftsAndQueue();
    void signOut({ callbackUrl: "/login" });
  };

  // Session 定期重新驗證後若角色被清空，代表帳號已停用或刪除，立即登出。
  useEffect(() => {
    if (status === "authenticated" && !userRole) {
      clearLocalDraftsAndQueue();
      void signOut({ callbackUrl: "/login?disabled=1" });
    }
  }, [status, userRole]);

  const urlPlant = searchParams.get("plant") ?? "ALL";
  const selectedPlant = isHeadquarters ? urlPlant : (userPlantId ?? "ALL");

  // 廠區帳號若手動改網址想看別廠，把網址導回自己的廠
  useEffect(() => {
    if (status !== "authenticated") return;
    if (isHeadquarters || !userPlantId) return;
    if (urlPlant === userPlantId) return;

    const params = new URLSearchParams(searchParams.toString());
    params.set("plant", userPlantId);
    router.replace(`${pathname}?${params.toString()}`);
  }, [status, isHeadquarters, userPlantId, urlPlant, pathname, router, searchParams]);

  // 換頁時收起手機選單
  useEffect(() => { setNavOpen(false); }, [pathname]);

  const pickPlant = (val: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (val === "ALL") params.delete("plant");
    else params.set("plant", val);
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
    setPlantPickerOpen(false);
    setPlantQuery("");
  };

  const filteredGroups = PLANT_GROUPS.map((g) => ({
    label: g.label,
    plants: plantQuery
      ? g.plants.filter((p) => p.includes(plantQuery))
      : g.plants,
  })).filter((g) => g.plants.length > 0);

  return (
    <div className="min-h-screen bg-base text-ink font-sans antialiased selection:bg-accent selection:text-accent-fg">
      {!chromeless && (
        <header className="sticky top-0 z-50 border-t-[3px] border-t-accent border-b border-line bg-surface">
          <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-4 py-2.5 lg:px-6">

            {/* 品牌與主選單 */}
            <div className="flex min-w-0 items-center gap-3 lg:gap-5">
              {/* 手機：主選單開關 */}
              <button
                onClick={() => setNavOpen((o) => !o)}
                aria-label="開啟主選單"
                aria-expanded={navOpen}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-line text-ink-muted transition hover:bg-surface-raised hover:text-ink md:hidden"
              >
                <Icon name={navOpen ? "close" : "menu"} size={18} />
              </button>

              <Link href="/dashboard" className="group flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-[82px] shrink-0 items-center justify-center px-1">
                  <Image src="/tcc-logo.png" alt="台灣水泥 TCC" width={78} height={35} priority className="h-auto w-full" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold tracking-tight text-ink transition group-hover:text-accent">
                    職業安全衛生資訊管理平台
                  </span>
                </span>
              </Link>

              <span className="hidden h-5 w-px bg-line md:block" aria-hidden />

              {/* 桌機主選單 */}
              <nav className="hidden items-center gap-1 md:flex" aria-label="主導覽">
                {visibleNavItems.map((item) => {
                  const active = activeTab === item.key;
                  return (
                    <Link
                      key={item.key}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition ${
                        active
                          ? "bg-accent-soft text-accent"
                          : "text-ink-muted hover:bg-surface-inset hover:text-ink"
                      }`}
                    >
                      <Icon name={item.icon} size={15} />
                      <span className="hidden lg:inline">{item.label}</span>
                      {item.key === "tracking" && overdue !== null && overdue.overdue > 0 && (
                        <span
                          title={`${overdue.scope} 有 ${overdue.overdue} 件逾期未改善`}
                          className="ml-0.5 min-w-4 rounded-full bg-danger px-1.5 py-0.5 text-center font-numeric text-2xs font-bold text-danger-fg"
                        >
                          {overdue.overdue}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            </div>

            {/* 右側控制 */}
            <div className="flex shrink-0 items-center gap-2">
              {/* 廠區切換（總處） */}
              {isHeadquarters ? (
                <div className="relative hidden sm:block">
                  <button
                    onClick={() => setPlantPickerOpen((o) => !o)}
                    className="flex max-w-[190px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink transition hover:border-accent hover:bg-surface-raised"
                  >
                    <Icon name={selectedPlant === "ALL" ? "building" : "factory"} size={14} className="text-ink-faint" />
                    <span className="truncate">{selectedPlant === "ALL" ? "所有廠區" : selectedPlant}</span>
                    <Icon name="chevron-down" size={13} className="text-ink-faint" />
                  </button>

                  {plantPickerOpen && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setPlantPickerOpen(false)} aria-hidden />
                      <div className="absolute right-0 z-50 mt-1.5 w-72 overflow-hidden rounded-lg border border-line bg-surface shadow-lg">
                        <div className="border-b border-line p-2">
                          <div className="flex items-center gap-2 rounded-md border border-line bg-surface-inset px-2.5 py-2">
                            <Icon name="search" size={14} className="text-ink-faint" />
                            <input
                              autoFocus
                              value={plantQuery}
                              onChange={(e) => setPlantQuery(e.target.value)}
                              placeholder={`搜尋 ${ALL_PLANTS.length} 個廠區…`}
                              className="w-full bg-transparent text-xs text-ink placeholder:text-ink-faint focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="max-h-80 overflow-y-auto py-1">
                          <button
                            onClick={() => pickPlant("ALL")}
                            className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-ink transition hover:bg-surface-inset"
                          >
                            <Icon name="building" size={14} className="text-ink-faint" />
                            所有廠區
                          </button>
                          {filteredGroups.map((g) => (
                            <div key={g.label}>
                              <p className="px-3 pb-1 pt-2 text-2xs font-semibold text-ink-faint">{g.label}</p>
                              {g.plants.map((p) => (
                                <button
                                  key={p}
                                  onClick={() => pickPlant(p)}
                                  className={`flex w-full items-center px-3 py-2 text-left text-xs transition hover:bg-surface-inset ${
                                    p === selectedPlant ? "font-semibold text-accent bg-accent-soft" : "text-ink-muted"
                                  }`}
                                >
                                  {p}
                                </button>
                              ))}
                            </div>
                          ))}
                          {filteredGroups.length === 0 && (
                            <p className="px-3 py-6 text-center text-xs text-ink-faint">找不到符合的廠區</p>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : userPlantId ? (
                <span
                  title="您的帳號僅能檢視所屬廠區資料"
                  className="hidden max-w-[180px] items-center gap-1.5 truncate rounded-md border border-line bg-surface-inset px-3 py-2 text-xs font-semibold text-ink-muted sm:inline-flex"
                >
                  <Icon name="factory" size={14} className="text-ink-faint" />
                  {userPlantId}
                </span>
              ) : null}

              {/* 深色／淺色切換 */}
              <button
                onClick={toggleTheme}
                title={theme === "dark" ? "切換為淺色模式" : "切換為深色模式"}
                aria-label="切換深色或淺色主題"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-line bg-surface p-2 text-ink-muted transition hover:border-line-strong hover:bg-surface-inset hover:text-ink"
              >
                <Icon name={theme === "dark" ? "sun" : "moon"} size={15} />
              </button>

              {/* 帳號選單 */}
              <div className="relative">
                <button
                  onClick={() => setMenuOpen((o) => !o)}
                  aria-label="帳號選單"
                  aria-expanded={menuOpen}
                  className="flex min-h-11 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-2 text-xs font-semibold text-ink transition hover:border-line-strong hover:bg-surface-inset"
                >
                  <Icon name="users" size={15} className="text-accent" />
                  <span className="hidden md:inline">
                    {status === "loading" ? "載入中…" : (userRole ?? "未登入")}
                  </span>
                  <Icon name="chevron-down" size={13} className="text-ink-faint" />
                </button>

                {menuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} aria-hidden />
                    <div className="absolute right-0 z-50 mt-1.5 w-64 overflow-hidden rounded-lg border border-line bg-surface shadow-lg">
                      <div className="border-b border-line bg-surface-raised px-4 py-3">
                        <p className="truncate text-xs font-semibold text-ink">{userEmail || "未登入"}</p>
                        <p className="mt-0.5 text-2xs text-ink-faint">
                          {userRole ?? "無角色"}
                          {userPlantId === "HQ" ? " · 總處" : userPlantId ? ` · ${userPlantId}` : ""}
                        </p>
                      </div>

                      {[
                        { href: "/account/change-password", icon: "key" as IconName, label: "變更密碼", hq: false },
                        { href: "/admin/permissions", icon: "lock" as IconName, label: "權限管理", hq: true },
                        { href: "/admin/dictionaries", icon: "settings" as IconName, label: "系統字典管理", hq: true },
                        { href: "/admin/weekly-report-import", icon: "upload" as IconName, label: "週報批次匯入", hq: true },
                        { href: "/admin/audit-log", icon: "clipboard" as IconName, label: "稽核日誌", hq: true },
                      ]
                        .filter((i) => !i.hq || isHeadquarters)
                        .map((i) => (
                          <Link
                            key={i.href}
                            href={i.href}
                            onClick={() => setMenuOpen(false)}
                            className="flex min-h-11 items-center gap-2.5 px-4 py-2.5 text-xs font-medium text-ink-muted transition hover:bg-surface-inset hover:text-ink"
                          >
                            <Icon name={i.icon} size={15} className="text-ink-faint" />
                            {i.label}
                          </Link>
                        ))}

                      <button
                        onClick={handleSignOut}
                        className="flex min-h-11 w-full items-center gap-2.5 border-t border-line px-4 py-2.5 text-left text-xs font-semibold text-danger transition hover:bg-danger-soft"
                      >
                        <Icon name="logout" size={15} />
                        登出
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* 手機主選單展開 */}
          {navOpen && (
            <nav className="animate-slideInDown border-t border-line bg-surface px-3 py-2 md:hidden" aria-label="手機主導覽">
              {visibleNavItems.map((item) => {
                const active = activeTab === item.key;
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-11 items-center gap-3 rounded-md px-3 py-2.5 text-sm font-semibold transition ${
                      active ? "bg-accent-soft text-accent" : "text-ink-muted hover:bg-surface-inset"
                    }`}
                  >
                    <Icon name={item.icon} size={18} />
                    {item.label}
                  </Link>
                );
              })}
              {isHeadquarters && (
                <div className="mt-1 border-t border-line pt-1">
                  <p className="px-3 pb-1 pt-2 text-2xs font-semibold text-ink-faint">檢視廠區</p>
                  <select
                    value={selectedPlant}
                    onChange={(e) => pickPlant(e.target.value)}
                    className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                  >
                    <option value="ALL">所有廠區</option>
                    {PLANT_GROUPS.map((g) => (
                      <optgroup key={g.label} label={g.label}>
                        {g.plants.map((p) => <option key={p} value={p}>{p}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </div>
              )}
            </nav>
          )}
        </header>
      )}

      <main>{children}</main>

      {!chromeless && (
        <footer className="border-t border-line py-5 text-center text-xs text-ink-faint">
          © 2026 職業安全衛生資訊管理平台
        </footer>
      )}
    </div>
  );
}
