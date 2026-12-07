import type { Config } from "tailwindcss";

/**
 * 顏色一律走 globals.css 定義的語意代幣，元件裡不再寫死色票。
 * 這樣同一份 markup 在「工作介面（淺色）」與「戰情室（深色）」
 * 兩種主題下都會自動套用正確的顏色。
 */
const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // 版面層次
        base: "var(--bg-base)",
        surface: {
          DEFAULT: "var(--bg-surface)",
          raised: "var(--bg-surface-2)",
          inset: "var(--bg-inset)",
        },
        line: {
          DEFAULT: "var(--line)",
          strong: "var(--line-strong)",
        },
        // 文字（ink = 墨色）
        ink: {
          DEFAULT: "var(--ink)",
          muted: "var(--ink-muted)",
          faint: "var(--ink-faint)",
        },
        // 強調色（全站唯一）
        accent: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-hover)",
          soft: "var(--accent-soft)",
          line: "var(--accent-line)",
          fg: "var(--on-accent)",
        },
        // 狀態色：只用於狀態，不可當裝飾
        ok: {
          DEFAULT: "var(--ok)",
          soft: "var(--ok-soft)",
          line: "var(--ok-line)",
        },
        warn: {
          DEFAULT: "var(--warn)",
          soft: "var(--warn-soft)",
          line: "var(--warn-line)",
        },
        danger: {
          DEFAULT: "var(--danger)",
          soft: "var(--danger-soft)",
          line: "var(--danger-line)",
          fg: "var(--on-danger)",
        },
      },
      boxShadow: {
        sm: "var(--shadow-sm)",
        md: "var(--shadow-md)",
        lg: "var(--shadow-lg)",
      },
      fontSize: {
        // 只補一個 11px 級距給徽章之類的極小標示。
        // 其餘沿用 Tailwind 標準級距（xs=12 / sm=14 / base=16 …）。
        //
        // 真正的問題不在級距本身，而在程式裡散落的 text-[9px] / [10px]，
        // 那在 24 吋螢幕上中文幾乎糊掉，而填報員年齡層偏高，
        // 可讀性比多塞一點資訊重要。那些已統一改用下列級距。
        "2xs": ["0.6875rem", { lineHeight: "1rem" }], // 11px
      },
    },
  },
  plugins: [],
};
export default config;
