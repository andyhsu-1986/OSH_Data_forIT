# 職業安全衛生資訊管理平台（OSH_Data）— 開發規範

> 這份是**開發與維護規範**：用語、業務規則、程式慣例、設計代幣與已知陷阱。  
> 部署、環境變數、資料庫建置與維運建議請參閱 `HANDOVER.md`。

## Quick Reference（最高風險規則）

- **用語規範：全站一律使用「職安」，禁止出現「工安」。** 依台灣《職業安全衛生法》術語。
- **不得出現宣導性文案**（例如「完全遵循台灣職安法」「系統服務在線 Live」等標語橫幅）。
- **送出即鎖定**：五大業務表單一經提交即不可修改（無簽核流程）。唯三例外：`/improvement-tracking` 更新改善進度／退回重改、`PATCH /api/monthly-hse-personnel/[id]` 僅針對工時留空月報一次性補登總工時（補完即鎖定並寫稽核日誌），以及總處限定於 `/reports` 將誤報紀錄「標記作廢」（保留原紀錄與稽核軌跡，自動排除於統計外）。
- **廠區清單以 `src/lib/plants.json`（透過 `src/lib/plants.ts` 匯出）為唯一真實來源**，共 43 個（台灣 29［水泥 3 + 預拌 26］+ 大陸 14）。不得於其他檔案寫死廠區代碼。
  - **增減廠區須改程式碼並重新部署**。減少廠區不影響歷史統計（看板 `ensurePlant()` 會保留）；**改名**則會靜默孤立歷史資料，必須同步 UPDATE 資料庫 6 張業務表與 `UserPermission`（SQL 見 `HANDOVER.md` 第 7.1 節）。
- **`.env` 含機密，永不提交。** 任何本機資料庫檔案均不得提交。
- **不得任意引入新相依套件**（Next.js 16 + React 19 + next-auth v4 相依樹已驗證穩定）。

## Overview

台泥集團 43 廠區職業安全衛生填報與統計平台：廠區填報員填報五大表單、簽認零通報並更新未結案缺失；廠區主管檢視匯出所屬廠資料並可將已結案缺失退回重改；總處管理員檢視跨廠區看板（支援台灣水泥／台灣預拌細切）、匯出報表與年度封存、作廢誤報紀錄、管理帳號白名單／系統字典與週報批次匯入。

## Tech Stack & Commands

- Next.js 16（16.4.6+，App Router）+ React 19 + TypeScript + Tailwind CSS v3 + Zod 4（4.6.7+）
- Prisma 5 ORM + PostgreSQL（含 `MonthlyHSEPersonnel` 部分唯一索引）
- NextAuth.js v4（`CredentialsProvider` + `UserPermission` 白名單）

常用指令：`npm run dev` / `npm run build` / `npm run verify` / `npm run typecheck` / `npm test` / `npm run lint` / `npm run db:deploy` / `npm run db:seed` / `npm run db:studio`

**⚠️ 三個套件鎖定不可升大版**：
- `vitest` 鎖定 **3.x**（4.x 依賴 Node 20.11.1 尚無之 `node:util` `styleText`）
- `eslint` 鎖定 **9.x**（`eslint-config-next@16` 內附外掛呼叫 ESLint 10 已移除 API）
- `next-auth` 維持 **v4**（勿改換 beta 之 Auth.js v5）

## Architecture

```
src/
  app/
    api/…/route.ts               各業務與管理 REST API（業務 /[id] PUT/DELETE 一律回 405）
    api/health/route.ts          公開健康檢查探針（實打 PostgreSQL SELECT 1）
    api/dashboard/summary        看板唯一資料來源
    dashboard/                   數據看板（概覽趨勢 / YoY / 人力合規）
    forms/                       五大表單通報中心（含零通報、隔離草稿、暫存佇列）
    improvement-tracking/        缺失改善追蹤（高風險卡控、退回重改、逾期篩選）
    reports/                     報表中心（五大模組明細、總處作廢、年度 43 廠 ZIP 封存）
    admin/permissions            帳號白名單管理（總處限定）
    admin/dictionaries           系統字典管理（總處限定）
    admin/weekly-report-import   週報 Excel 批次匯入（總處限定）
    admin/audit-log              稽核日誌（總處限定，唯讀）
  lib/
    plants.ts / plants.json      ★ 43 廠區唯一真實來源（含台灣水泥 3 廠／台灣預拌 26 廠劃分）
    yearOptions.ts               ★ 全站動態年度選單（2025 起跨年自動延伸）與台北 ISO 週年
    monthlyReportWindow.ts       ★ 人力月報預設上月、每月 25 日起開放當月與已結算催報視窗
    auth-helpers.ts              ★ requireAuth / buildPlantWhereFilter / canReopenHazard / writeAuditLog
    session-policy.ts            ★ Session 8 小時絕對效期、改密即時撤銷、IP 驗證與信箱遮罩
    fieldSuggestionsScope.ts     ★ 單廠高頻快選與承攬商建議嚴格切廠規則
    taipeiTime.ts                ★ 固定 UTC+8（台北時間）日期區間共用函式
    prisma.ts                    ★ Prisma 軟刪除過濾擴充
    fetchApi.ts                  前端統一 fetch 包裝
  components/forms/              五支表單元件、DraftQueuePanel、QuickChips
  components/dashboard/          看板元件（含 WeeklyComplianceMatrix、ContractorRiskPanel、PlantInsightsPanel）
  proxy.ts                       ★ 全站存取控制（Next.js 16 起自 middleware.ts 更名）
prisma/
  schema.prisma                  ★ 9 個 model（含 WeeklyReportConfirmation）
  ensure-indexes.js              ★ 建立 MonthlyHSEPersonnel 部分唯一索引
  seed.js                        基礎字典、廠區、初始管理員（讀 SEED_ADMIN_EMAIL）與索引初始化
  clear-demo-data.js             示範標記清理（預設 Dry Run，加 --yes 實際執行）
```

**核心高影響檔案**：`src/lib/plants.json`、`src/lib/auth-helpers.ts`、`src/lib/session-policy.ts`、`src/lib/prisma.ts`、`src/proxy.ts`、`prisma/schema.prisma`、`src/app/api/dashboard/summary/route.ts`。

## 業務規則

**五大表單**
1. 安衛檢查缺失 — 內部巡檢時隱藏「檢查機構/單位」，僅外部檢查顯示
2. 承攬商違規 — 處置含罰款才顯示金額；含「施工區域 (`workArea`)」與「限期改善日期 (`improvementDeadline`)」
3. 教育訓練 — 總人時數 = 參訓人數 × 時數（自動計算唯讀）；含「講師／單位 (`trainer`)」與「訓練地點 (`trainingLocation`)」
4. 職災與虛驚 — 選「虛驚」隱藏受傷部位與損失日數；選「失能」顯示損失日數；選「死亡」依法定自動計列 6,000 損失日數（納入 FR／SR）；含「發生時間 (`incidentTime`, `HH:mm`)」；**介面不放「預防與改善對策」**
5. 人力配置月報 — **介面不放「事業類別」**；預設申報上個月（當月於每月 25 日起開放，禁止未來月份）；若月報先送出時工時留空，可經 `PATCH /api/monthly-hse-personnel/[id]` 一次性補登總工時（補完即鎖定）；含台灣 8 項 + 大陸 5 項證照欄位；PostgreSQL 部分唯一索引允許誤報月份作廢後同月重報

**「其他」連動手填**：危害類型、訓練主題、處置措施選「其他」時下方顯示自訂輸入框。

**權限與隔離**：
- `UserPermission.role`：`總處管理員`／`廠區主管`／`填報員`。
- 業務寫入 API 必過 `requireRecordWriteAccess()`；退回重改過 `canReopenHazard()`；作廢與字典管理限總處。
- 廠區查詢隔離一律用 `buildPlantWhereFilter()`；單廠建議快選用 `resolveSinglePlantSuggestionScope()`；絕不信任前端傳入之 `plantId`。
- `mustChangePassword=true` 帳號由 `requireAuth()` 預設攔截回 `403 PASSWORD_CHANGE_REQUIRED`（僅放行密碼變更 API）。

**FR / SR 公式（納入死亡事故，全面採配對工時口徑）**
- FR = (失能件數 + 死亡件數) × 1,000,000 ÷ 總經歷工時
- SR = 總損失日數（含死亡法定 6,000 日/件）× 1,000,000 ÷ 總經歷工時
- 除「同期比較」對照前月與去年同期（含 YTD）外，全站統計皆嚴格對齊選定年度 `1/1～12/31`（台北時間 UTC+8）。

## Conventions

- API 統一回傳 `{ success: boolean, data?, error? }`；錯誤統一走 `serverError()`（不外洩 Prisma 訊息）
- 所有寫入／作廢／退回／登入成敗操作皆須透過 `writeAuditLog()` 寫入 `AuditLog`
- 列印與匯出 HTML 動態文字一律 `escapeHtml()`，並加上 CSP `<meta>` 與 `win.opener = null`
- Excel 匯出文字過 `sanitizeSpreadsheetText()` 防公式注入
- Commit message 採用英文 Conventional Commits（`type(scope): description`）

## Known Gotchas

- `schema.prisma` 的資料庫連線一律用 `env("DATABASE_URL")`；`npm run build` 不可碰資料庫。
- 每次修改後必須執行 `npm run verify`（含 `next build`），不可只跑 `typecheck`。
- `prisma.ts` 軟刪除擴充不攔截 `groupBy` / `aggregate` / `upsert` / `$queryRaw`，查詢時須手動帶 `deletedAt: null, voidedAt: null`。
- `requireAuth()` 僅用於 API Route；Server Component 頁面請使用 `getAuthContext()` + `redirect()`。
- 動態路由 `params` 為非同步（`Promise<{ id: string }>`），使用前須 `await`。
- 總處帳號 `plantId === "HQ"` 非真實廠名，不可直接作為業務表查詢條件。
- 列表 API 不帶 `page`/`limit` 須維持回傳全部；分頁頁面統計數字須由資料庫算，匯出／列印須重撈完整資料。
- 缺資料一律回 `null` 並顯示「—」，絕不可顯示為 `0`。
- 日期區間計算一律固定採用台北時間（UTC+8，`src/lib/taipeiTime.ts`、`search.ts`），同時相容表單（`T00:00:00Z`）與歷史週報（`T16:00:00Z`）兩種存法。
- 改善追蹤日期關鍵字搜尋只比對 `inspectionDate`，不可加入預計／實際完成日。
- 報表頁廠別選擇器沿用網址 `?plant=`（與 `AppShell` 同步），不可另建頁面本地狀態。
- 新增直接以 `node` 執行的 `prisma/*.js` 腳本時，開頭須 `require("./load-env").loadEnv()`。
- ESLint 保留的 `react-hooks/set-state-in-effect` warnings 為刻意保留（session 非同步補廠別與既有載入模式），維持 0 errors。

## 介面設計規範

- 顏色一律使用 `globals.css` 語意代幣（`bg-base`、`bg-surface`、`bg-surface-raised`、`bg-surface-inset`、`border-line`、`text-ink`、`accent`、`ok`/`warn`/`danger` 及 `-soft`/`-line` 變體），禁止寫死色票。
- **透明度不可疊在 CSS 變數代幣上**（如 `bg-accent/20` 在 Tailwind v3 不會產生任何 CSS），請改用 `-soft` 變體。
- 僅用深青為主強調色；紅／琥珀／綠僅用於狀態訊號，不用漸層或裝飾性閃爍。
- 圖示一律使用 `<Icon name="…" />`，禁止用表情符號；最小字級 `text-2xs`（11px）；可互動觸控目標最小 `min-h-11`（44px）。
- 表格於 `md` 以下改卡片式；對話框一律 `max-h-[90vh]`＋中間捲動（標頭與操作列 `shrink-0`）。
- 負向指標（失能件數、損失日數）為 0 時用 `text-ink`，大於 0 用 `text-danger`，不可用綠色。

## 週報 Excel 批次匯入與熱危害規則

- **週報批次匯入**（`src/lib/weekly-report/`）：
  - 採「單檔上傳 → 手動選廠（不做自動猜廠）→ 選年度 → 預覽 → 單一交易匯入」，含 5 MB 上限、`zipGuard.ts` ZIP Bomb 防護與 `pg_advisory_xact_lock` 防並發重複匯入。
  - **職災與虛驚不走週報批次匯入**，一律人工線上填報（週報缺失能日數與傷勢分級，匯入會使 FR/SR 失真）。
  - 範本列（`ex1`/`ex2`）、合併儲存格、公式物件、簡繁用詞正規化皆由純函式模組處理並具單元測試。
- **熱危害預報**（`src/lib/heat/`）：
  - 串接氣象署 M-A0085-001（授權碼走 `Authorization` Header，1 小時快取 + 單飛鎖）。
  - 警示等級原樣轉達氣象署不可自行推導；縣市名先經 `normaliseAdmin()` 轉「臺」；大陸 14 廠不顯示。
