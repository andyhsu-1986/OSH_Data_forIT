"use client";

import React from "react";
import { PLANT_GROUPS } from "@/lib/plants";
import { Icon } from "@/components/ui/Icon";

/**
 * 五支表單共用的「廠別」欄位。
 *
 * 依登入身分決定呈現方式：
 *  - 廠區主管／填報員：鎖定顯示自己的廠，不提供下拉。
 *    後端本來就會擋下跨廠送出（canAccessPlant），但如果前端還開放選，
 *    使用者選了別廠再被拒絕，只會看到一句看不懂的錯誤，不知道哪裡做錯。
 *  - 總處管理員：可自由選擇全集團廠區（43 廠），預設空白等使用者挑。
 *    ⚠️ 總處帳號的 plantId 是 "HQ"，那是「不屬於任何單一廠」的標記，
 *    不是真實廠區，絕不可當成預設值塞進選單 —— 那會讓下拉框顯示空白
 *    （與先前 inspectionSource 的錯誤同類）。
 */

export interface PlantFieldProps {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  /** 是否鎖定（廠區帳號）。鎖定時顯示唯讀樣式。 */
  locked: boolean;
  inputCls: string;
}

export function PlantField({ value, onChange, locked, inputCls }: PlantFieldProps) {
  if (locked) {
    return (
      <>
        <div
          role="textbox"
          aria-label="廠別"
          aria-readonly="true"
          className="flex min-h-11 w-full cursor-not-allowed items-center gap-2 rounded-md border border-line bg-surface-inset px-3 py-2 text-sm text-ink"
        >
          <Icon name="factory" size={15} className="text-ink-faint" />
          <span className="font-semibold">{value}</span>
          <Icon name="lock" size={14} className="ml-auto text-ink-faint" />
        </div>
        {/* 表單仍需送出此欄位，用隱藏欄位帶值 */}
        <input type="hidden" name="plantId" value={value} />
        <p className="mt-1 text-2xs text-ink-faint">
          僅能填報所屬廠區，此欄位已鎖定
        </p>
      </>
    );
  }

  return (
    <select name="plantId" aria-label="廠別" value={value} onChange={onChange} className={inputCls}>
      <option value="">— 請選擇廠區 —</option>
      {PLANT_GROUPS.map((group) => (
        <optgroup key={group.label} label={group.label}>
          {group.plants.map((plant) => (
            <option key={plant} value={plant}>{plant}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
