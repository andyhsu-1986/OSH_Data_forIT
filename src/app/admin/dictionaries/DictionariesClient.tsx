"use client";

import React, { Suspense, useState, useEffect, useCallback } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Icon } from "@/components/ui/Icon";
import { ApiError, fetchApi, type ApiResponse } from "@/lib/fetchApi";
import type { DictionaryCategory } from "@/lib/validations/system-dictionary";

interface SystemDictionaryItem {
  id: string;
  category: string;
  value: string;
  plantId: string | null;
  region: "台灣" | "大陸";
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const CATEGORY_TABS: { key: DictionaryCategory; label: string; hint: string }[] = [
  { key: "HAZARD_TYPE", label: "危害類型", hint: "安衛檢查缺失表單之危害分類選項" },
  { key: "HAZARD_LEVEL", label: "危害等級", hint: "安衛檢查缺失表單之風險等級選項" },
  { key: "TRAINING_TOPIC", label: "訓練主題", hint: "教育訓練表單之課程主題選項" },
  { key: "ACTION_TAKEN", label: "承攬商處置措施", hint: "承攬商違規表單之處置方式選項" },
];

const REGIONS = ["台灣", "大陸"] as const;
type RegionOption = (typeof REGIONS)[number];

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
}

function DictionariesContent() {
  const [category, setCategory] = useState<DictionaryCategory>("HAZARD_TYPE");
  const [region, setRegion] = useState<RegionOption>("台灣");
  const [items, setItems] = useState<SystemDictionaryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [newValue, setNewValue] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  const [reloadTick, setReloadTick] = useState(0);

  const triggerReload = useCallback(() => {
    setIsLoading(true);
    setLoadError("");
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams({
      category,
      region,
      includeInactive: "1",
    });

    fetchApi<ApiResponse<SystemDictionaryItem[]>>(
      `/api/system-dictionaries?${qs.toString()}`
    )
      .then((res) => {
        if (cancelled) return;
        if (res.success) {
          setItems(res.data);
          setLoadError("");
        } else {
          setLoadError(res.error ?? "載入字典項目失敗");
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : "載入字典項目失敗"
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [category, region, reloadTick]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newValue.trim();
    if (!trimmed) {
      setFeedback({ type: "error", text: "請輸入要新增的選項名稱" });
      return;
    }

    setIsAdding(true);
    setFeedback(null);
    try {
      const res = await fetchApi<ApiResponse<SystemDictionaryItem>>(
        "/api/system-dictionaries",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category,
            region,
            value: trimmed,
          }),
        }
      );
      if (res.success) {
        setNewValue("");
        setFeedback({
          type: "ok",
          text: `已新增「${res.data.value}」（${region}）`,
        });
        triggerReload();
      } else {
        setFeedback({ type: "error", text: res.error ?? "新增失敗" });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : "新增失敗，請稍後再試",
      });
    } finally {
      setIsAdding(false);
    }
  };

  const handleToggle = async (item: SystemDictionaryItem) => {
    setTogglingId(item.id);
    setFeedback(null);
    try {
      const nextActive = !item.isActive;
      const res = await fetchApi<ApiResponse<SystemDictionaryItem>>(
        `/api/system-dictionaries/${encodeURIComponent(item.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: nextActive }),
        }
      );
      if (res.success) {
        setItems((prev) =>
          prev.map((row) =>
            row.id === item.id ? { ...row, isActive: res.data.isActive } : row
          )
        );
        setFeedback({
          type: "ok",
          text: nextActive
            ? `已重新啟用「${item.value}」`
            : `已停用「${item.value}」（既有歷史紀錄仍可正常顯示）`,
        });
      } else {
        setFeedback({ type: "error", text: res.error ?? "狀態更新失敗" });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : "狀態更新失敗，請稍後再試",
      });
    } finally {
      setTogglingId(null);
    }
  };

  const currentTab =
    CATEGORY_TABS.find((t) => t.key === category) ?? CATEGORY_TABS[0];
  const activeCount = items.filter((i) => i.isActive).length;
  const inactiveCount = items.length - activeCount;

  return (
    <AppShell activeTab="dashboard">
      <div className="min-h-screen px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-5xl space-y-6">
          {/* 標題 */}
          <div className="border-b border-line pb-5">
            <h2 className="text-xl font-bold tracking-tight text-ink">
              系統字典管理
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              維護各區表單下拉選項（危害類型、危害等級、訓練主題、承攬商處置措施）。
            </p>
          </div>

          {/* 說明卡片 */}
          <div className="flex items-start gap-2.5 rounded-lg border border-accent-line bg-accent-soft px-4 py-3 text-xs text-ink-muted">
            <Icon name="info" size={15} className="mt-0.5 text-accent" />
            <p className="leading-relaxed">
              停用的選項將不再出現於填報表單的下拉選單中，但系統會完整保留既有字典項目，確保過去已送出的歷史紀錄仍可正常檢視與彙整。
            </p>
          </div>

          {/* 分類頁籤與區域切換 */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="tablist"
              aria-label="字典分類"
              className="flex flex-wrap items-center gap-1.5"
            >
              {CATEGORY_TABS.map((tab) => {
                const active = tab.key === category;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      if (tab.key !== category) {
                        setIsLoading(true);
                        setLoadError("");
                        setCategory(tab.key);
                      }
                      setFeedback(null);
                    }}
                    className={`inline-flex min-h-11 items-center rounded-md px-3.5 text-xs font-semibold transition ${
                      active
                        ? "bg-accent text-accent-fg shadow-sm"
                        : "border border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div
              role="group"
              aria-label="選擇區域"
              className="inline-flex self-start rounded-md border border-line bg-surface p-1 shadow-sm sm:self-auto"
            >
              {REGIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    if (r !== region) {
                      setIsLoading(true);
                      setLoadError("");
                      setRegion(r);
                    }
                    setFeedback(null);
                  }}
                  aria-pressed={region === r}
                  className={`inline-flex min-h-11 items-center rounded px-3.5 text-xs font-semibold transition ${
                    region === r
                      ? "bg-accent text-accent-fg shadow-sm"
                      : "text-ink-muted hover:bg-surface-raised hover:text-ink"
                  }`}
                >
                  {r}區
                </button>
              ))}
            </div>
          </div>

          {/* 新增表單 */}
          <form
            onSubmit={handleAdd}
            className="space-y-3 rounded-lg border border-line bg-surface p-5 shadow-sm"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  新增「{currentTab.label}」選項（{region}區）
                </h3>
                <p className="mt-0.5 text-2xs text-ink-faint">{currentTab.hint}</p>
              </div>
              <span className="font-numeric text-2xs text-ink-faint">
                啟用 {activeCount} 項 · 停用 {inactiveCount} 項
              </span>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <label htmlFor="dict-new-value" className="sr-only">
                新選項名稱
              </label>
              <input
                id="dict-new-value"
                type="text"
                maxLength={100}
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                placeholder={`輸入新的${currentTab.label}名稱…`}
                className="min-h-11 flex-1 rounded-md border border-line-strong bg-surface-inset px-3 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
              <button
                type="submit"
                disabled={isAdding || !newValue.trim()}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-md bg-accent px-5 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover disabled:opacity-50"
              >
                {isAdding ? (
                  <>
                    <Icon name="refresh" size={14} className="animate-spin" />
                    新增中…
                  </>
                ) : (
                  <>
                    <Icon name="plus" size={15} />
                    新增選項
                  </>
                )}
              </button>
            </div>

            {feedback && (
              <div
                role="status"
                className={`flex items-center gap-2 rounded-md border px-3.5 py-2.5 text-xs font-semibold ${
                  feedback.type === "ok"
                    ? "border-ok-line bg-ok-soft text-ok"
                    : "border-danger-line bg-danger-soft text-danger"
                }`}
              >
                <Icon
                  name={feedback.type === "ok" ? "check-circle" : "alert-circle"}
                  size={15}
                />
                {feedback.text}
              </div>
            )}
          </form>

          {/* 選項清單 */}
          <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
            {isLoading ? (
              <div className="space-y-3 p-5">
                {[...Array(5)].map((_, idx) => (
                  <div
                    key={idx}
                    className="h-11 animate-pulse rounded-md bg-surface-inset"
                  />
                ))}
              </div>
            ) : loadError ? (
              <div className="space-y-3 px-6 py-12 text-center">
                <Icon name="alert-triangle" size={26} className="mx-auto text-danger" />
                <p className="text-sm font-semibold text-danger">{loadError}</p>
                <button
                  type="button"
                  onClick={triggerReload}
                  className="inline-flex min-h-11 items-center rounded-md border border-line-strong bg-surface px-4 text-xs font-semibold text-ink transition hover:bg-surface-raised"
                >
                  重新載入
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="space-y-1.5 px-6 py-12 text-center text-ink-faint">
                <Icon name="inbox" size={26} className="mx-auto" />
                <p className="text-sm font-semibold text-ink-muted">
                  此分類於{region}區尚無字典項目
                </p>
                <p className="text-xs">可由上方欄位新增常用選項。</p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {items.map((item) => {
                  const busy = togglingId === item.id;
                  return (
                    <li
                      key={item.id}
                      className="flex flex-col gap-3 px-5 py-3.5 transition hover:bg-surface-raised sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-sm font-semibold ${
                              item.isActive
                                ? "text-ink"
                                : "text-ink-faint line-through"
                            }`}
                          >
                            {item.value}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-semibold ${
                              item.isActive
                                ? "border-ok-line bg-ok-soft text-ok"
                                : "border-line-strong bg-surface-inset text-ink-faint"
                            }`}
                          >
                            {item.isActive ? "啟用中" : "已停用"}
                          </span>
                        </div>
                        <p className="text-2xs text-ink-faint">
                          適用範圍：{item.plantId ?? `${item.region}全區通用`}
                          {" · "}建立於{" "}
                          <span className="font-numeric">{fmtDate(item.createdAt)}</span>
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggle(item)}
                        className={`inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border px-4 text-xs font-semibold transition disabled:opacity-50 ${
                          item.isActive
                            ? "border-warn-line bg-warn-soft text-warn hover:border-warn"
                            : "border-ok-line bg-ok-soft text-ok hover:border-ok"
                        }`}
                      >
                        {busy
                          ? "更新中…"
                          : item.isActive
                            ? "停用"
                            : "重新啟用"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

export default function DictionariesClient() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-base text-sm text-ink-faint">
          載入系統字典管理…
        </div>
      }
    >
      <DictionariesContent />
    </Suspense>
  );
}
