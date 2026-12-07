"use client";

import React, { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { fetchApi } from "@/lib/fetchApi";
import type { DashboardRegion } from "@/lib/dashboardScope";

/**
 * 熱危害資訊。
 *
 * 呈現原則：平時低調，危險以上才跳出來。
 * 如果三月的「注意」也跳警示，七月真正危險時就沒有人會看了。
 *
 * 同時顯示今天與明天：早上才知道今天很熱，人已經到現場了；
 * 前一天就知道明天危險，才來得及調整排班。
 */

interface DaySummary {
  date: string;
  peakIndex: number;
  peakTime: string;
  warningWindow: { from: string; to: string } | null;
  worstWarning: string | null;
  needsAttention: boolean;
  action: string;
  tone: "neutral" | "ok" | "warn" | "danger";
}

/**
 * 警示時段的說明文字。
 * 顯示區間而不是只顯示尖峰時刻 —— 09:00 與 12:00 的指數常常只差零點幾，
 * 只寫「最高於 09:00」會讓人以為中午可以作業。
 */
function windowText(day: DaySummary): string {
  if (!day.warningWindow) return `全日無警示 · 最高 ${day.peakTime}`;
  const { from, to } = day.warningWindow;
  return from === to ? `${from} 有警示` : `${from}–${to} 有警示`;
}
interface PlantHeat { plantId: string; county: string; town: string; days: DaySummary[] }
type HeatData =
  | { available: false; reason: string }
  | { available: true; mode: "single"; plant: PlantHeat }
  | { available: true; mode: "overview"; alerts: PlantHeat[]; watched: number };

const TONE_TEXT = { neutral: "text-ink-muted", ok: "text-ok", warn: "text-warn", danger: "text-danger" } as const;
const TONE_BORDER = { neutral: "border-line", ok: "border-ok-line", warn: "border-warn-line", danger: "border-danger-line" } as const;

/** 今天／明天／MM-DD */
function dayLabel(date: string): string {
  const today = new Date();
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (date === iso(today)) return "今天";
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  if (date === iso(tomorrow)) return "明天";
  return date.slice(5).replace("-", "/");
}

function DayCard({ day }: { day: DaySummary }) {
  return (
    <div className={`flex-1 rounded-lg border bg-surface px-4 py-3 ${TONE_BORDER[day.tone]}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-2xs font-semibold text-ink-muted">{dayLabel(day.date)}</span>
        <span className="text-2xs text-ink-faint">{windowText(day)}</span>
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className={`font-numeric text-2xl font-bold ${TONE_TEXT[day.tone]}`}>{day.peakIndex}</span>
        <span className={`text-xs font-semibold ${TONE_TEXT[day.tone]}`}>
          {day.worstWarning ?? "無警示"}
        </span>
        {day.warningWindow && (
          <span className="text-2xs text-ink-faint">最高於 {day.peakTime}</span>
        )}
      </div>
      <p className="mt-1 text-2xs leading-relaxed text-ink-muted">{day.action}</p>
    </div>
  );
}

export interface HeatPanelProps {
  /** 儀表板目前的區域篩選。大陸區沒有氣象署資料，整塊不顯示 */
  region?: DashboardRegion;
  /** 儀表板目前選定的單一廠；"ALL" 代表未指定 */
  plantId?: string;
}

export function HeatPanel({ region = "ALL", plantId = "ALL" }: HeatPanelProps) {
  const [data, setData] = useState<HeatData | null>(null);
  const [failed, setFailed] = useState(false);

  // 看板切到大陸區時不該再顯示台灣的熱危害資訊
  const hidden = region === "CN";

  useEffect(() => {
    if (hidden) { setData(null); return; }
    let alive = true;
    // 指定單一廠時就查那一廠，否則依區域／台灣業別查總覽
    const params = new URLSearchParams();
    if (plantId !== "ALL") params.set("plantId", plantId);
    else if (region !== "ALL") params.set("region", region);
    const query = params.size > 0 ? `?${params.toString()}` : "";
    setData(null);
    setFailed(false);
    fetchApi<{ success: boolean; data: HeatData }>(`/api/heat${query}`)
      .then((json) => { if (alive && json.success) setData(json.data); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [hidden, plantId, region]);

  // 熱危害是輔助資訊，取不到時安靜略過，不要在看板上擺一塊錯誤訊息
  if (hidden || failed || !data || !data.available) return null;

  if (data.mode === "overview") {
    // 總處：平時沒有廠超標，這一塊就不出現
    if (data.alerts.length === 0) return null;
    return (
      <section className="rounded-lg border border-danger-line bg-surface p-4 shadow-sm sm:p-5">
        <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
          <Icon name="alert-triangle" size={16} className="text-danger" />
          今明兩日熱危害需注意的廠區（<span className="font-numeric">{data.alerts.length} / {data.watched}</span>）
        </h3>
        <ul className="mt-3 space-y-2">
          {data.alerts.map((p) => {
            const worst = p.days.find((d) => d.needsAttention) ?? p.days[0];
            return (
              <li key={p.plantId} className="rounded-lg border border-line bg-surface-inset px-4 py-2.5">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-ink">{p.plantId}</p>
                    <p className="text-2xs text-ink-faint">{p.county}{p.town} · {windowText(worst)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-numeric text-sm font-bold text-danger">{worst.peakIndex}</span>
                    <span className="rounded-full border border-danger-line bg-danger-soft px-2 py-0.5 text-2xs font-semibold text-danger">
                      {dayLabel(worst.date)} {worst.worstWarning}
                    </span>
                  </div>
                </div>
                {/* 該做什麼才是這份清單的重點，光有等級沒有用 */}
                <p className="mt-1 text-2xs leading-relaxed text-ink-muted">{worst.action}</p>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-2xs text-ink-faint">資料來源：中央氣象署 熱傷害指數預報</p>
      </section>
    );
  }

  const { plant } = data;
  const alerting = plant.days.some((d) => d.needsAttention);

  return (
    <section className={`rounded-lg border bg-surface p-4 shadow-sm sm:p-5 ${alerting ? "border-danger-line" : "border-line"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
          {alerting && <Icon name="alert-triangle" size={16} className="text-danger" />}
          熱危害預報
        </h3>
        <span className="text-2xs text-ink-faint">{plant.county}{plant.town}</span>
      </div>

      <div className="mt-3 flex flex-col gap-3 sm:flex-row">
        {plant.days.map((d) => <DayCard key={d.date} day={d} />)}
      </div>

      <p className="mt-3 text-2xs text-ink-faint">
        數值為中央氣象署熱傷害指數（綜合溫度熱指數 WBGT）與其警示分級，等級直接引用氣象署發布內容。
      </p>
    </section>
  );
}
