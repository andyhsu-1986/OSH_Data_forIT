import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypeScript from "eslint-config-next/typescript";

/**
 * ESLint 設定（Flat Config）。
 *
 * Next.js 16 移除了 `next lint` 指令，`next build` 也不再順帶跑 lint，
 * 改為直接呼叫 ESLint CLI（見 package.json 的 lint script）。
 * 設定格式同時從舊的 .eslintrc 換成這份 flat config。
 */
const config = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "node_portable/**",
      "postgres_portable/**",
      "prisma/migrations/**",
      "next-env.d.ts",
      // 一次性的救援／轉檔腳本，不屬於專案原始碼（見 .gitignore）
      "restore.js",
      "reset_pwd.js",
      "switch_to_sqlite.py",
      "update_*.py",
    ],
  },
  ...nextCoreWebVitals,
  ...nextTypeScript,
  {
    // prisma/ 底下是給 Node 直接執行的 CommonJS 腳本（seed、清除示範資料），
    // 不是 Next.js 打包的原始碼，require() 是正確寫法。
    files: ["prisma/**/*.js"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    // React 的「把外部非同步狀態同步進 state」屬於此規則的已知誤報範圍。
    // 本專案有兩個必須這樣寫的情境，都記錄在 CLAUDE.md：
    //   1. session 比畫面晚一步載入，廠別欄位要等 session 到達後才補上，
    //      否則首次 render 會把空廠別送出。
    //   2. KPI 進場動畫需要「動畫沒跑就直接顯示正確值」的保險。
    // 這些是刻意的設計，不可依規則建議移除，故降為警告以免遮蔽真正的錯誤。
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "react-hooks/set-state-in-effect": "warn",
    },
  },
];

export default config;
