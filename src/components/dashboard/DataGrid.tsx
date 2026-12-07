"use client";

import { Icon } from "@/components/ui/Icon";
import React, { useState } from "react";

/** 來自 /api/dashboard/summary 的各廠績效資料 */
export interface PlantMetric {
  plantId: string;
  region: string;
  inspectionCount: number;
  /** null = 本年度尚無缺失紀錄（不是 0%） */
  rectificationRate: number | null;
  overdueCount: number;
  incidentCount: number;
  disablingCount: number;
  fatalityCount?: number;
  disabledDays: number;
  violationCount: number;
  trainingManHours: number;
  workManHours: number;
  /** null = 該廠未申報工時，無法計算 */
  fr: number | null;
  sr: number | null;
  requiredCount: number | null;
  actualCount: number | null;
  latestReportMonth: string | null;
  /** null = 尚未申報人力月報，合規狀態未知 */
  isCompliant: boolean | null;
  hasData: boolean;
}

export interface DataGridProps {
  data: PlantMetric[];
  isLoading?: boolean;
}

type SortField = "plantId" | "inspectionCount" | "rectificationRate" | "fr" | "sr";
type SortOrder = "asc" | "desc";

/** 手機沒有欄位標頭可以點，排序改用下拉選單，這裡是共用的欄位名稱 */
const SORT_LABELS: Record<SortField, string> = {
  plantId: "廠區名稱",
  inspectionCount: "安衛缺失件數",
  rectificationRate: "缺失結案率",
  fr: "失能頻率 (FR)",
  sr: "失能嚴重率 (SR)",
};

/** 區域只是分類標籤，不是狀態，所以一律用中性色，不佔用狀態色 */
function RegionBadge({ region }: { region: string }) {
  return (
    <span className="inline-flex rounded-full border border-line bg-surface-inset px-2.5 py-0.5 text-2xs font-medium text-ink-muted">
      {region}
    </span>
  );
}

/** 結案率長條。95 以上綠、85 以上琥珀、其餘紅 */
function RateBar({ rate }: { rate: number }) {
  const tone = rate >= 95 ? "ok" : rate >= 85 ? "warn" : "danger";
  const bar = { ok: "bg-ok", warn: "bg-warn", danger: "bg-danger" }[tone];
  const text = { ok: "text-ok", warn: "text-warn", danger: "text-danger" }[tone];
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-2 w-20 shrink-0 overflow-hidden rounded-full bg-surface-inset">
        <div
          className={`h-full rounded-full transition-all duration-300 ${bar}`}
          style={{ width: `${Math.min(Math.max(rate, 0), 100)}%` }}
        />
      </div>
      <span className={`font-numeric text-xs font-semibold ${text}`}>{rate}%</span>
    </div>
  );
}

/** 人力合規徽章。未申報要跟「不合規」分得清楚，不能混為一談 */
function ComplianceBadge({ plant }: { plant: PlantMetric }) {
  if (plant.isCompliant === null) {
    return (
      <span
        title="該廠尚未提交人力配置月報"
        className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-inset px-2.5 py-0.5 text-2xs font-semibold text-ink-muted"
      >
        未申報
      </span>
    );
  }
  if (plant.isCompliant) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-ok-line bg-ok-soft px-2.5 py-0.5 text-2xs font-semibold text-ok">
        <Icon name="check" size={11} />
        <span className="font-numeric">達標 ({plant.actualCount}/{plant.requiredCount})</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-danger-line bg-danger-soft px-2.5 py-0.5 text-2xs font-semibold text-danger">
      <Icon name="alert-triangle" size={11} />
      <span className="font-numeric">未達標 ({plant.actualCount}/{plant.requiredCount})</span>
    </span>
  );
}

export function DataGrid({ data, isLoading }: DataGridProps) {
  const [sortField, setSortField] = useState<SortField>("rectificationRate");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [hideEmpty, setHideEmpty] = useState(true);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortOrder("desc");
    }
  };

  const visible = hideEmpty ? data.filter((p) => p.hasData) : data;

  const sortedData = [...visible].sort((a, b) => {
    const aVal = a[sortField];
    const bVal = b[sortField];

    // 無資料（null）一律排在最後，不管升冪或降冪，避免「沒填報」被誤讀成「表現最差」
    if (aVal === null && bVal === null) return 0;
    if (aVal === null) return 1;
    if (bVal === null) return -1;

    if (typeof aVal === "number" && typeof bVal === "number") {
      return sortOrder === "asc" ? aVal - bVal : bVal - aVal;
    }
    return sortOrder === "asc"
      ? String(aVal).localeCompare(String(bVal), "zh-Hant")
      : String(bVal).localeCompare(String(aVal), "zh-Hant");
  });

  const getSortIcon = (field: SortField) => {
    if (sortField !== field) return "↕";
    return sortOrder === "asc" ? "↑" : "↓";
  };

  const emptyCount = data.length - data.filter((p) => p.hasData).length;

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
      <div className="flex flex-col gap-3 border-b border-line px-4 py-4 md:flex-row md:items-center md:justify-between md:px-5">
        <h3 className="flex items-center gap-2 text-base font-bold text-ink">
          <Icon name="dashboard" size={16} className="text-accent" />
          各廠安衛缺失與結案率
        </h3>

        {emptyCount > 0 && (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-ink-muted md:min-h-0">
            <input
              type="checkbox"
              checked={hideEmpty}
              onChange={(e) => setHideEmpty(e.target.checked)}
              className="h-4 w-4 rounded accent-accent"
            />
            隱藏本年度尚無資料的廠區（{emptyCount} 廠）
          </label>
        )}
      </div>

      {/* 手機：沒有欄位標頭可點，改用下拉選單排序 */}
      {!isLoading && sortedData.length > 0 && (
        <div className="flex items-center gap-2 border-b border-line bg-surface-inset px-4 py-2.5 md:hidden">
          <label htmlFor="plant-sort" className="shrink-0 text-2xs font-semibold text-ink-faint">排序</label>
          <select
            id="plant-sort"
            value={sortField}
            onChange={(e) => setSortField(e.target.value as SortField)}
            className="min-h-11 min-w-0 flex-1 rounded-md border border-line-strong bg-surface px-2.5 text-xs font-semibold text-ink focus:border-accent focus:outline-none"
          >
            {(Object.keys(SORT_LABELS) as SortField[]).map((f) => (
              <option key={f} value={f}>{SORT_LABELS[f]}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSortOrder(sortOrder === "asc" ? "desc" : "asc")}
            aria-label={sortOrder === "asc" ? "改為由大到小" : "改為由小到大"}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-line-strong bg-surface text-sm font-semibold text-accent transition hover:bg-surface-raised"
          >
            {sortOrder === "asc" ? "↑" : "↓"}
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="divide-y divide-line">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-14 animate-pulse bg-surface-inset" />
          ))}
        </div>
      ) : sortedData.length === 0 ? (
        <div className="space-y-2 px-6 py-14 text-center">
          <Icon name="inbox" size={28} className="mx-auto text-ink-faint" />
          <p className="text-sm font-semibold text-ink-muted">本年度尚無任何廠區資料</p>
          <p className="text-xs text-ink-faint">各廠開始填報後，此表會自動統計</p>
        </div>
      ) : (
        <>
          {/* 桌機：表格 */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs text-ink-muted">
              <thead className="border-b border-line bg-surface-inset text-ink-muted">
                <tr>
                  <th
                    onClick={() => handleSort("plantId")}
                    className="cursor-pointer select-none px-5 py-3 font-semibold transition hover:text-accent"
                  >
                    廠區名稱 <span className="font-bold text-accent">{getSortIcon("plantId")}</span>
                  </th>
                  <th className="px-5 py-3 font-semibold">區域</th>
                  <th
                    onClick={() => handleSort("inspectionCount")}
                    className="cursor-pointer select-none px-5 py-3 font-semibold text-ink transition hover:text-accent"
                  >
                    安衛缺失件數 <span className="font-bold text-accent">{getSortIcon("inspectionCount")}</span>
                  </th>
                  <th
                    onClick={() => handleSort("rectificationRate")}
                    className="cursor-pointer select-none px-5 py-3 font-semibold text-ink transition hover:text-accent"
                  >
                    缺失結案率 (%) <span className="font-bold text-accent">{getSortIcon("rectificationRate")}</span>
                  </th>
                  <th
                    onClick={() => handleSort("fr")}
                    className="cursor-pointer select-none px-5 py-3 font-semibold text-ink transition hover:text-accent"
                  >
                    失能頻率 (FR) <span className="font-bold text-accent">{getSortIcon("fr")}</span>
                  </th>
                  <th
                    onClick={() => handleSort("sr")}
                    className="cursor-pointer select-none px-5 py-3 font-semibold text-ink transition hover:text-accent"
                  >
                    失能嚴重率 (SR) <span className="font-bold text-accent">{getSortIcon("sr")}</span>
                  </th>
                  <th className="px-5 py-3 font-semibold">人力合規狀態</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sortedData.map((plant) => (
                  <tr key={plant.plantId} className="transition hover:bg-surface-raised">
                    <td className="px-5 py-3.5 font-semibold text-ink">
                      {plant.plantId}
                      {plant.overdueCount > 0 && (
                        <span className="font-numeric ml-2 rounded-full border border-danger-line bg-danger-soft px-2 py-0.5 text-2xs font-semibold text-danger">
                          逾期 {plant.overdueCount}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5"><RegionBadge region={plant.region} /></td>
                    <td className="font-numeric px-5 py-3.5 font-medium text-ink">
                      {plant.inspectionCount.toLocaleString("zh-TW")} 件
                    </td>
                    <td className="px-5 py-3.5">
                      {plant.rectificationRate === null
                        ? <span className="text-ink-faint">尚無缺失紀錄</span>
                        : <RateBar rate={plant.rectificationRate} />}
                    </td>
                    <td className="font-numeric px-5 py-3.5 font-semibold text-ink">
                      {plant.fr === null
                        ? <span className="font-normal text-ink-faint" title="該廠尚未申報總工時，無法計算">未申報工時</span>
                        : plant.fr}
                    </td>
                    <td className="font-numeric px-5 py-3.5 font-semibold text-ink">
                      {plant.sr === null ? <span className="font-normal text-ink-faint">—</span> : plant.sr}
                    </td>
                    <td className="px-5 py-3.5"><ComplianceBadge plant={plant} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 手機：卡片。七欄的表格在窄螢幕只能橫向捲動，等於看不到 */}
          <ul className="divide-y divide-line md:hidden">
            {sortedData.map((plant) => (
              <li key={plant.plantId} className="space-y-3 px-4 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-ink">{plant.plantId}</span>
                  <RegionBadge region={plant.region} />
                  {plant.overdueCount > 0 && (
                    <span className="font-numeric rounded-full border border-danger-line bg-danger-soft px-2 py-0.5 text-2xs font-semibold text-danger">
                      逾期 {plant.overdueCount}
                    </span>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-2xs text-ink-faint">安衛缺失件數</span>
                    <span className="font-numeric text-xs font-semibold text-ink">
                      {plant.inspectionCount.toLocaleString("zh-TW")} 件
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="shrink-0 text-2xs text-ink-faint">缺失結案率</span>
                    {plant.rectificationRate === null
                      ? <span className="text-xs text-ink-faint">尚無缺失紀錄</span>
                      : <RateBar rate={plant.rectificationRate} />}
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-2xs text-ink-faint">失能頻率 (FR)</span>
                    <span className="font-numeric text-xs font-semibold text-ink">
                      {plant.fr === null ? <span className="font-normal text-ink-faint">未申報工時</span> : plant.fr}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-2xs text-ink-faint">失能嚴重率 (SR)</span>
                    <span className="font-numeric text-xs font-semibold text-ink">
                      {plant.sr === null ? <span className="font-normal text-ink-faint">—</span> : plant.sr}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="shrink-0 text-2xs text-ink-faint">人力合規狀態</span>
                    <ComplianceBadge plant={plant} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
