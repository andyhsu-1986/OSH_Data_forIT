"use client";

import React from "react";

export interface QuickChipsProps {
  /** 建議選項清單（最多顯示 maxItems 筆） */
  items: string[];
  /** 目前輸入框的值，用於高亮已選項目 */
  currentValue?: string;
  /** 點選快選標籤時回填欄位 */
  onSelect: (value: string) => void;
  /** 最多顯示幾筆，預設 6 */
  maxItems?: number;
  /** 前綴文字，預設「本廠常用：」 */
  label?: string;
}

/**
 * 表單欄位下方的輕量快選列：一鍵帶入本廠近期常用值，減少重複輸入。
 * 清單為空時自動隱藏，不占畫面空間。
 */
export function QuickChips({
  items,
  currentValue,
  onSelect,
  maxItems = 6,
  label = "本廠常用：",
}: QuickChipsProps) {
  const visible = items.slice(0, maxItems);
  if (visible.length === 0) return null;

  const trimmedCurrent = (currentValue ?? "").trim();

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5" role="group" aria-label="常用項目快選">
      <span className="text-2xs font-medium text-ink-faint">{label}</span>
      {visible.map((item) => {
        const isSelected = trimmedCurrent !== "" && trimmedCurrent === item;
        return (
          <button
            key={item}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelect(item)}
            className={`inline-flex min-h-8 items-center rounded-full border px-2.5 py-1 text-xs transition-colors ${
              isSelected
                ? "border-accent-line bg-accent-soft font-semibold text-accent"
                : "border-line bg-surface-raised text-ink-muted hover:border-line-strong hover:bg-surface-inset hover:text-ink"
            }`}
          >
            {item}
          </button>
        );
      })}
    </div>
  );
}
