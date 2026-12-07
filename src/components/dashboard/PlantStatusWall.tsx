"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Icon, StatusDot } from "@/components/ui/Icon";
import type { PlantMetric } from "@/components/dashboard/DataGrid";

/**
 * 全集團廠區狀態牆（43 廠）。
 *
 * 一格一廠，用左側色條表示健康度，讓人「一眼掃過去就知道哪個廠出事」。
 * 這是主管最需要的視角——不是看總和數字，而是看「誰有問題」。
 *
 * 判定順序（由嚴重到輕微，取最嚴重者）：
 *   紅  本年度有失能／死亡事故，或人力配置未達法規要求，或有缺失逾期未改善
 *   黃  有未結案的缺失（尚未逾期）
 *   綠  有填報資料且無上述問題
 *   灰  本年度尚無任何資料（多半是還沒開始填報）
 */

type Health = "danger" | "warn" | "ok" | "idle";

interface TileState {
  plant: PlantMetric;
  health: Health;
  reasons: string[];
}

const HEALTH_ORDER: Record<Health, number> = { danger: 0, warn: 1, ok: 2, idle: 3 };

const HEALTH_META: Record<
  Health,
  { label: string; edge: string; text: string; dot: "danger" | "warn" | "ok" | "neutral" }
> = {
  danger: { label: "需立即處理", edge: "border-l-danger",      text: "text-danger",    dot: "danger" },
  warn:   { label: "待改善",     edge: "border-l-warn",        text: "text-warn",      dot: "warn" },
  ok:     { label: "正常",       edge: "border-l-ok",          text: "text-ok",        dot: "ok" },
  idle:   { label: "尚無資料",   edge: "border-l-line-strong", text: "text-ink-faint", dot: "neutral" },
};

function assess(plant: PlantMetric): TileState {
  const reasons: string[] = [];
  let health: Health = "idle";

  if (!plant.hasData) {
    return { plant, health: "idle", reasons: ["本年度尚無填報資料"] };
  }

  health = "ok";

  if ((plant.fatalityCount ?? 0) > 0) {
    reasons.push(`死亡事故 ${plant.fatalityCount} 件`);
    health = "danger";
  }
  if (plant.disablingCount > 0) {
    reasons.push(`失能事故 ${plant.disablingCount} 件`);
    health = "danger";
  }
  if (plant.isCompliant === false) {
    reasons.push(`安衛人力 ${plant.actualCount}/${plant.requiredCount} 未達標`);
    health = "danger";
  }
  if (plant.overdueCount > 0) {
    reasons.push(`${plant.overdueCount} 件缺失逾期`);
    health = "danger";
  }

  if (health === "ok") {
    const open = plant.rectificationRate !== null && plant.rectificationRate < 100;
    if (open) {
      reasons.push("尚有缺失未結案");
      health = "warn";
    }
  }

  if (plant.isCompliant === null) reasons.push("未申報人力月報");
  if (reasons.length === 0) reasons.push("無異常");

  return { plant, health, reasons };
}

/** 廠名縮短顯示，避免磚塊被超長名稱撐爛 */
function shortName(name: string): string {
  return name
    .replace("水泥製品廠", "製品廠")
    .replace("水泥廠", "廠")
    .replace("久遠環保", "久遠");
}

export interface PlantStatusWallProps {
  plants: PlantMetric[];
  isLoading?: boolean;
  /** 大螢幕模式下放大排列密度 */
  compact?: boolean;
  /** 預設顯示最需關注的前幾廠，點底部按鈕可原地展開全部 */
  maxItems?: number;
}

export function PlantStatusWall({
  plants,
  isLoading,
  compact = false,
  maxItems,
}: PlantStatusWallProps) {
  const [filter, setFilter] = useState<Health | "all">("all");
  const [activeTile, setActiveTile] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const tiles = useMemo(() => {
    return plants
      .map(assess)
      .sort((a, b) => {
        const d = HEALTH_ORDER[a.health] - HEALTH_ORDER[b.health];
        return d !== 0 ? d : a.plant.plantId.localeCompare(b.plant.plantId, "zh-Hant");
      });
  }, [plants]);

  const counts = useMemo(() => {
    const c: Record<Health, number> = { danger: 0, warn: 0, ok: 0, idle: 0 };
    tiles.forEach((t) => c[t.health]++);
    return c;
  }, [tiles]);

  const matching = filter === "all" ? tiles : tiles.filter((t) => t.health === filter);
  const canToggle = typeof maxItems === "number" && matching.length > maxItems;
  const visible = canToggle && !showAll ? matching.slice(0, maxItems) : matching;

  if (isLoading) {
    return (
      <div className="rounded-lg border border-line bg-surface p-5 shadow-sm">
        <div className="mb-4 h-5 w-40 animate-pulse rounded bg-surface-inset" />
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-20 animate-pulse rounded-lg bg-surface-inset" />
          ))}
        </div>
      </div>
    );
  }

  const FILTERS: { key: Health | "all"; label: string; count: number }[] = [
    { key: "all",    label: "全部",       count: tiles.length },
    { key: "danger", label: "需立即處理", count: counts.danger },
    { key: "warn",   label: "待改善",     count: counts.warn },
    { key: "ok",     label: "正常",       count: counts.ok },
    { key: "idle",   label: "尚無資料",   count: counts.idle },
  ];

  return (
    <section className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
      {/* 標頭 */}
      <div className="flex flex-col gap-3 border-b border-line px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          {tiles.length === 1 ? (
            <>
              <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                <Icon name="factory" size={16} className="text-accent" />
                本廠狀態
              </h3>
              <p className="mt-0.5 text-xs text-ink-faint">
                {tiles[0].plant.plantId} · 點選可查看明細
              </p>
            </>
          ) : (
            <>
              <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                <Icon name="factory" size={16} className="text-accent" />
                全廠區狀態
              </h3>
              <p className="mt-0.5 text-xs text-ink-faint">
                點選任一廠可查看該廠明細
              </p>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {FILTERS.map((f) => {
            const active = filter === f.key;
            const meta = f.key !== "all" ? HEALTH_META[f.key] : null;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition sm:min-h-8 sm:px-2.5 ${
                  active
                    ? "border-accent-line bg-accent-soft text-accent"
                    : "border-line bg-surface-raised text-ink-muted hover:border-line-strong hover:bg-surface hover:text-ink"
                }`}
              >
                {meta && <StatusDot tone={meta.dot} />}
                {f.label}
                <span className="font-numeric font-bold">{f.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 磚牆 */}
      {visible.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
          <Icon name="inbox" size={26} className="text-ink-faint" />
          <p className="text-sm font-semibold text-ink-muted">此分類目前沒有廠區</p>
        </div>
      ) : (
        <div
          className={`grid gap-2.5 p-4 ${
            compact
              ? "grid-cols-4 sm:grid-cols-6 lg:grid-cols-9 xl:grid-cols-11"
              : "grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8"
          }`}
        >
          {visible.map((tile) => {
            const meta = HEALTH_META[tile.health];
            const p = tile.plant;
            const isActive = activeTile === p.plantId;

            return (
              <Link
                key={p.plantId}
                href={`/dashboard?plant=${encodeURIComponent(p.plantId)}`}
                onMouseEnter={() => setActiveTile(p.plantId)}
                onMouseLeave={() => setActiveTile(null)}
                onFocus={() => setActiveTile(p.plantId)}
                onBlur={() => setActiveTile(null)}
                title={`${p.plantId}：${tile.reasons.join("、")}`}
                className={`group relative flex flex-col justify-between overflow-hidden rounded-lg border border-line border-l-[3px] bg-surface-raised p-2.5 transition hover:border-line-strong hover:bg-surface hover:shadow-sm ${meta.edge}`}
              >
                <div>
                  <p className={`truncate font-semibold leading-tight text-ink ${compact ? "text-2xs" : "text-xs"}`}>
                    {shortName(p.plantId)}
                  </p>
                  <p className="mt-0.5 truncate text-2xs text-ink-faint">{p.region}</p>
                </div>

                <div className="mt-2.5 flex items-end justify-between gap-1">
                  <div className="min-w-0">
                    <p
                      className={`font-numeric font-bold leading-none ${
                        p.hasData ? "text-ink" : "text-ink-faint"
                      } ${compact ? "text-base" : "text-lg"}`}
                    >
                      {p.hasData ? p.inspectionCount : "—"}
                    </p>
                    <p className="mt-0.5 text-2xs text-ink-faint">缺失</p>
                  </div>
                  {(p.fatalityCount ?? 0) > 0 ? (
                    <span className="font-numeric rounded bg-danger-soft px-1.5 py-0.5 text-2xs font-semibold text-danger">
                      死亡{p.fatalityCount}
                    </span>
                  ) : p.overdueCount > 0 ? (
                    <span className="font-numeric rounded bg-danger-soft px-1.5 py-0.5 text-2xs font-semibold text-danger">
                      逾{p.overdueCount}
                    </span>
                  ) : p.disablingCount > 0 ? (
                    <span className="font-numeric rounded bg-danger-soft px-1.5 py-0.5 text-2xs font-semibold text-danger">
                      失能{p.disablingCount}
                    </span>
                  ) : null}
                </div>

                {/* 滑鼠移上或鍵盤聚焦時顯示狀態原因 */}
                {isActive && !compact && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 border-t border-line bg-surface p-2 shadow-sm">
                    <p className={`text-2xs font-semibold ${meta.text}`}>{meta.label}</p>
                    <p className="mt-0.5 line-clamp-2 text-2xs leading-snug text-ink-muted">
                      {tile.reasons.join("、")}
                    </p>
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}

      {/* 原地展開 / 收合全部廠區 */}
      {canToggle && (
        <div className="border-t border-line bg-surface-inset px-4 py-2.5 text-center">
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            aria-expanded={showAll}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line bg-surface px-4 py-1.5 text-xs font-semibold text-ink-muted transition hover:border-line-strong hover:bg-surface-raised hover:text-ink sm:min-h-8"
          >
            <Icon
              name="chevron-down"
              size={14}
              className={`transition-transform ${showAll ? "rotate-180" : ""}`}
            />
            {showAll
              ? `收合為前 ${maxItems} 廠`
              : `顯示全部 ${matching.length} 廠（還有 ${matching.length - visible.length} 廠）`}
          </button>
        </div>
      )}
    </section>
  );
}
