import React from "react";

/**
 * 統一圖示元件。
 *
 * 全站原本用 46 種表情符號（📊 🚨 🔧 …）當圖示，問題是：
 *   1. 每個作業系統的表情符號字體長得不一樣 —— 你在自己電腦上看到的，
 *      跟廠區同仁看到的不同，Windows 10 / 11 / Mac 各一套。
 *   2. 顏色寫死，無法隨狀態變色。
 *   3. 大小與線條粗細不一致，排在一起會參差不齊。
 *
 * 這裡改用內嵌 SVG（不需安裝任何套件），統一 1.5 線寬、24 網格，
 * 顏色一律繼承 currentColor，跟著文字色走。
 */

export type IconName =
  // 導覽
  | "dashboard" | "form" | "wrench" | "report" | "settings" | "menu" | "close"
  // 業務模組
  | "clipboard" | "hardhat" | "graduation" | "siren" | "users" | "factory" | "building"
  // 狀態
  | "check" | "check-circle" | "alert-triangle" | "alert-circle" | "info" | "clock" | "pause"
  // 動作
  | "plus" | "eye" | "download" | "upload" | "trash" | "edit" | "search" | "refresh"
  | "chevron-down" | "chevron-right" | "arrow-right" | "logout" | "key" | "lock"
  // 資料
  | "trend-up" | "trend-down" | "target" | "calendar" | "inbox" | "megaphone" | "expand" | "shrink"
  // 主題
  | "sun" | "moon";

const PATHS: Record<IconName, React.ReactNode> = {
  dashboard: <><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></>,
  form: <><path d="M4 4a1 1 0 0 1 1-1h9l6 6v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z" /><path d="M14 3v6h6" /><path d="M8 13h8M8 17h5" /></>,
  wrench: <path d="M14.7 6.3a4 4 0 0 0 5 5l-9 9a2.8 2.8 0 0 1-4-4l9-9Z" />,
  report: <><path d="M5 3h9l5 5v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" /><path d="M14 3v5h5" /><path d="M9 17v-4M12 17v-6M15 17v-3" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,

  clipboard: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1" /><path d="M9 11h6M9 15h4" /></>,
  hardhat: <><path d="M4 16a8 8 0 0 1 16 0" /><path d="M9 16V8a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v8" /><path d="M2 16h20v2a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1Z" /></>,
  graduation: <><path d="M2 9l10-5 10 5-10 5Z" /><path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5" /></>,
  siren: <><path d="M6 18a6 6 0 0 1 12 0" /><path d="M4 18h16v2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z" /><path d="M12 3v3M4.5 7.5l2 1.5M19.5 7.5l-2 1.5" /></>,
  users: <><circle cx="9" cy="8" r="3.2" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16.5 5.5a3.2 3.2 0 0 1 0 6M18 14.5a6.5 6.5 0 0 1 3.5 5.5" /></>,
  factory: <><path d="M3 21V10l6 4V10l6 4V6l6 3v12Z" /><path d="M8 21v-4M13 21v-4M18 21v-4" /></>,
  building: <><rect x="4" y="3" width="16" height="18" rx="1.5" /><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2" /><path d="M10 21v-3h4v3" /></>,

  check: <path d="M4.5 12.5l5 5 10-11" />,
  "check-circle": <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.8 2.8L16 9.5" /></>,
  "alert-triangle": <><path d="M12 3.5 22 20H2Z" /><path d="M12 10v4.5M12 17.4v.1" /></>,
  "alert-circle": <><circle cx="12" cy="12" r="9" /><path d="M12 7.5V13M12 16.4v.1" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.6v.1" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5.2l3.2 2" /></>,
  pause: <><rect x="7" y="5" width="3.5" height="14" rx="1" /><rect x="13.5" y="5" width="3.5" height="14" rx="1" /></>,

  plus: <path d="M12 5v14M5 12h14" />,
  eye: <><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" /><circle cx="12" cy="12" r="2.8" /></>,
  download: <><path d="M12 3v12" /><path d="M7.5 10.5 12 15l4.5-4.5" /><path d="M4 18v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2" /></>,
  upload: <><path d="M12 16V4" /><path d="M7.5 8.5 12 4l4.5 4.5" /><path d="M4 18v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2" /></>,
  trash: <><path d="M4 7h16" /><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" /><path d="M10 11v6M14 11v6" /></>,
  edit: <><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17Z" /><path d="M14 6.5l3.5 3.5" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
  refresh: <><path d="M20 12a8 8 0 1 1-2.6-5.9" /><path d="M20 4v4.5h-4.5" /></>,
  "chevron-down": <path d="M6 9.5 12 15.5 18 9.5" />,
  "chevron-right": <path d="M9.5 6 15.5 12 9.5 18" />,
  "arrow-right": <><path d="M4 12h15" /><path d="M13.5 6.5 20 12l-6.5 5.5" /></>,
  logout: <><path d="M15 4h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-3" /><path d="M10 8 6 12l4 4" /><path d="M6 12h9" /></>,
  key: <><circle cx="8" cy="12" r="4" /><path d="M12 12h9l-1.5 2M17 12v3" /></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8.5 10V7a3.5 3.5 0 0 1 7 0v3" /></>,

  "trend-up": <><path d="M3 17 9.5 10.5l3.5 3.5L21 6" /><path d="M15.5 6H21v5.5" /></>,
  "trend-down": <><path d="M3 7 9.5 13.5l3.5-3.5L21 18" /><path d="M15.5 18H21v-5.5" /></>,
  target: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="1" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="16" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  inbox: <><path d="M3.5 13 6 5h12l2.5 8v6a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1Z" /><path d="M3.5 13H9a3 3 0 0 0 6 0h5.5" /></>,
  megaphone: <><path d="M4 10v4a1 1 0 0 0 1 1h3l8 4V5L8 9H5a1 1 0 0 0-1 1Z" /><path d="M19 9.5a3.5 3.5 0 0 1 0 5" /></>,
  expand: <path d="M9 4H4v5M15 4h5v5M15 20h5v-5M9 20H4v-5" />,
  shrink: <path d="M4 9h5V4M20 9h-5V4M20 15h-5v5M4 15h5v5" />,

  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />,
};

export interface IconProps extends React.SVGProps<SVGSVGElement> {
  name: IconName;
  /** 圖示邊長（px），預設 16 */
  size?: number;
}

export function Icon({ name, size = 16, className = "", ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}

/**
 * 狀態圓點。用實心色塊表達狀態，
 * 比整張卡片閃爍更清楚，也不會造成警報疲勞。
 */
export function StatusDot({
  tone,
  pulse = false,
  className = "",
}: {
  tone: "ok" | "warn" | "danger" | "neutral" | "accent";
  /** 保留舊介面相容（依介面規範不做裝飾性閃爍） */
  pulse?: boolean;
  className?: string;
}) {
  void pulse;
  const colour = {
    ok: "bg-ok",
    warn: "bg-warn",
    danger: "bg-danger",
    neutral: "bg-ink-faint",
    accent: "bg-accent",
  }[tone];

  return (
    <span className={`relative inline-flex h-2 w-2 shrink-0 ${className}`}>
      <span className={`relative inline-flex h-2 w-2 rounded-full ${colour}`} />
    </span>
  );
}
