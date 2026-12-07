# OSH_Data 系統交接文件

> 對象：資訊部門（接手部署與維運）  
> 最後更新：2026-12-07

**這份是唯一的系統交接文件。** 修改程式碼前請另參閱 `CLAUDE.md`（開發規範、業務規則與已知陷阱）。

---

## 目錄

1. [系統定位與業務規則](#1-系統定位與業務規則)
2. [技術棧、架構與版本鎖定](#2-技術棧架構與版本鎖定)
3. [本機與開發環境啟動](#3-本機與開發環境啟動)
4. [環境變數](#4-環境變數)
5. [正式環境資料庫建置](#5-正式環境資料庫建置)
6. [登入、Session 與權限架構](#6-登入session-與權限架構)
7. [維護注意事項（必讀）](#7-維護注意事項必讀)
8. [正式環境部署與維運建議](#8-正式環境部署與維運建議)
9. [自動化測試清單](#9-自動化測試清單)
10. [相依套件與安全修補說明](#10-相依套件與安全修補說明)
11. [系統歸屬資訊](#11-系統歸屬資訊)

---

## 1. 系統定位與業務規則

台泥集團 **43 個廠區**（台灣 29［水泥 3 + 預拌 26］、大陸 14）的職業安全衛生填報與統計平台。

- **廠區填報員**：線上填報五大表單、簽認每週零通報、更新所屬廠未結案缺失的改善狀態與實際完成日期。
- **廠區主管**：檢視與匯出所屬廠資料（不可新增表單或直接結案缺失）；唯一寫入權限為將所屬廠已結案缺失「退回重改（`reopen`）」。
- **總處管理員**：檢視全 43 廠數據看板（支援台灣區細切水泥 3 廠／預拌 26 廠）、匯出報表與年度 43 廠一鍵 ZIP 封存、匯入歷史週報、標記誤報紀錄作廢、管理帳號白名單與系統字典、檢視稽核日誌。

正式環境建議於公司環境使用**全新 PostgreSQL 資料庫**建置（詳見第 5 節）。

### 核心業務規則

- **送出即鎖定**：五大業務表單提交後即鎖定（所有業務 `/[id]` 之 `PUT`/`DELETE` 一律回傳 `405`），無簽核流程。唯三例外：
  1. `/improvement-tracking`（`PUT /api/hazard-inspections/[id]/status`）：更新改善狀態／方式／實際完成日期（高風險結案具改善品質卡控），以及總處或所屬廠區主管「退回重改（`action: "reopen"`，必填原因）」。
  2. 人力配置月報補登工時（`PATCH /api/monthly-hse-personnel/[id]`）：月報預設申報上個月（當月 25 日起開放）；若原紀錄送出時總工時留空（`null`），允許一次性補登工作總工時（補完即鎖定並寫入稽核日誌）。
  3. `/reports`（`POST /api/records/void`）：僅限總處管理員將誤報紀錄標記作廢（`voidedAt`／`voidedBy`／`voidReason`）；原紀錄保留不刪，統計、FR/SR、逾期與預設清單自動排除。
- **廠區清單以 `src/lib/plants.json`（透過 `src/lib/plants.ts` 匯出）為唯一真實來源**（43 廠）。增減或改名前請務必先讀第 7.1 節。
- **用語規範**：全站一律使用「職安」，不使用「工安」。
- **缺資料顯示「—」，絕不可顯示為 0**：詳見第 7.5 節。

---

## 2. 技術棧、架構與版本鎖定

| 項目 | 版本／說明 |
|---|---|
| 框架 | Next.js 16（16.4.6+，App Router；`next.config.js` 已配置安全標頭與 `images.unoptimized: true`）+ React 19 + TypeScript |
| 驗證 | Zod 4（4.6.7+），全欄位皆含長度上限、有限數檢查與 43 廠白名單 |
| 樣式 | Tailwind CSS v3（語意 CSS 變數雙主題：淺色預設 / 深色） |
| ORM | Prisma 5（5.22） |
| 資料庫 | PostgreSQL（開發驗證於 16.15，含部分唯一索引 `prisma/ensure-indexes.js`） |
| 認證 | NextAuth.js v4 — `CredentialsProvider` + `UserPermission` 白名單 |
| 測試 | Vitest（**鎖定 3.x**） |
| Lint | ESLint（**鎖定 9.x**）+ `eslint.config.mjs` flat config |
| Node | 開發機 v20.11.1；`package.json` 指定 `engines: { node: ">=20.9.0" }`，**正式環境建議 Node 22 LTS** |

### ⚠️ 三個不可逕升大版的套件

| 套件 | 鎖定版本 | 原因 |
|---|---|---|
| **Vitest** | 3.x | 4.x 依賴 Node 20.11.1 尚未提供之 `node:util` `styleText` |
| **ESLint** | 9.x | `eslint-config-next@16` 內附外掛仍呼叫 ESLint 10 已移除之 `context.getFilename()` |
| **next-auth** | v4 | v4.24.15 正式支援 Next.js 16 + React 19；Auth.js v5 仍為 beta |

### 主要路由

```
/login                       登入
/dashboard                   數據看板（概覽趨勢 / YoY / 人力合規；含每週齊全度、跨廠承攬商風險、本廠洞察、缺報工時催報）
/forms                       五大表單填報（含每週零通報確認、本機隔離草稿、暫存待送清單、單廠常用快選）
/improvement-tracking        改善追蹤（高風險結案品質卡控、逾期／7 日內到期、總處與廠區主管退回重改、全庫搜尋與匯出）
/reports                     報表中心與匯出（五大模組完整明細、總處作廢、年度 43 廠一鍵 ZIP 封存）
/admin/permissions           帳號權限管理（總處限定）
/admin/dictionaries          系統字典管理：危害類型／等級／訓練主題／處置措施（總處限定）
/admin/weekly-report-import  週報 Excel 批次匯入（總處限定）
/admin/audit-log             稽核日誌（總處限定，唯讀）
/account/change-password     個人密碼變更
/api/health                  健康檢查探針（無須登入，實測 PostgreSQL `SELECT 1`，正常 200／異常 503）
/api/*                       其餘後端 API（皆受 `src/proxy.ts` 認證保護）
```

### 資料表（Prisma models，共 9 張）

`UserPermission`、`SystemDictionary`、`HazardInspection`、`ContractorViolation`、
`SafetyTrainingRecord`、`OccupationalIncident`、`MonthlyHSEPersonnel`、`WeeklyReportConfirmation`、`AuditLog`

- 五張業務表皆含 `deletedAt`（軟刪除）與 `voidedAt`／`voidedBy`／`voidReason`（總處作廢欄位），異動均由各 API 透過 `writeAuditLog()` 實名寫入 `AuditLog`。
- `MonthlyHSEPersonnel` 透過 `prisma/ensure-indexes.js` 建立 PostgreSQL 部分唯一索引（`WHERE "deletedAt" IS NULL AND "voidedAt" IS NULL`），確保誤報月份作廢後該廠可同月重報。
- `UserPermission` 無 `deletedAt`（刪除為硬刪除）；整份 schema 無外鍵（`@relation`），資料關聯以字串鍵維持。
- `AuditLog` 儲存變更前後 JSON，為成長最快的資料表，建議依貴部門規範規劃保留與歸檔週期（見第 8.7 節）。

---

## 3. 本機與開發環境啟動

```bash
npm install                   # postinstall 自動執行 prisma generate
cp .env.example .env          # 填入實際環境變數，見第 4 節
npx prisma db push            # 正式環境請改用 migration，見第 5.1 節
npm run db:seed               # 匯入字典、廠區名單、初始管理員與部分唯一索引
npm run dev                   # http://localhost:3000
```

常用指令：

```bash
npm run build                 # 正式建置（僅執行 next build，不連線也不變更資料庫）
npm run start                 # 啟動正式版
npm run verify                # 完整驗證：依序執行 lint、typecheck、test、build
npm run test                  # Vitest 單元測試（28 檔 / 397 項）
npm run typecheck             # TypeScript 型別檢查
npm run lint                  # ESLint（Next.js 16 起 build 不再順帶跑 lint）
npm run db:deploy             # 正式環境套用 Prisma migrations（prisma migrate deploy）
npm run db:seed               # 匯入基礎資料與確保索引（可重複執行，不覆寫既有帳號狀態）
npm run db:clear-demo         # 試跑統計測試標記筆數（實際刪除需加 -- --yes）
npm run db:studio             # 開啟 Prisma Studio
```

> `npm run build` 已完全與資料庫分離；Next.js 16 起 `dev` 與 `build` 使用各自輸出目錄，兩者可並行不衝突。

---

## 4. 環境變數

`.env` 不在版本控制內（已列入 `.gitignore`）。請依 `.env.example` 建立，**所有機密值皆須由貴部門於各環境獨立產生**。

| 變數 | 必要 | 用途與注意事項 |
|---|---|---|
| `DATABASE_URL` | ✅ | PostgreSQL 連線字串 |
| `NEXTAUTH_URL` | ✅ | 系統對外網址（例：`https://osh.example.com.tw`，**結尾不加斜線**） |
| `NEXTAUTH_SECRET` | ✅ | Session 簽章加密金鑰（`openssl rand -base64 32`）；正式環境啟動時強制檢查不可為空 |
| `SEED_ADMIN_EMAIL` | 選用 | `npm run db:seed` 首次建立初始總處管理員時使用之信箱。未設定時略過建立；帳號已有密碼時直接跳過，不覆寫既有角色或停用狀態 |
| `ADMIN_INITIAL_PASSWORD` | 選用 | 首次建立初始管理員之密碼（留空則自動產生亂數印於終端）。登入變更密碼後請立即清空此值 |
| `ENABLE_DEV_BYPASS` | ✅ | 開發旁路開關，**正式環境必須為 `false`（或不設定）** |
| `CWA_API_KEY` | 選用 | 中央氣象署開放資料授權碼，供台灣區熱危害預報使用；未設定時僅熱危害面板隱藏，不影響其他功能 |
| `AZURE_AD_*` / `GOOGLE_CLIENT_*` | 未啟用 | 預留 SSO 變數，程式碼目前尚未引用（見第 6.5 節） |

> `ENABLE_DEV_BYPASS` 採三重防呆，須同時滿足 `NODE_ENV=development`、`ENABLE_DEV_BYPASS=true` 與 `dev_mode` Cookie 才會生效；正式建置（`NODE_ENV=production`）絕不會啟用。

---

## 5. 正式環境資料庫建置

### 5.1 建立初始 Migration 與部分唯一索引

專案內 `prisma/migrations/` 尚未建立（開發期採 `prisma db push`）。於全新正式 PostgreSQL 建置當下，請執行：

```bash
npx prisma migrate dev --name init     # 建立初始 migration 基準
node prisma/ensure-indexes.js          # 建立 MonthlyHSEPersonnel 部分唯一索引（db:seed 亦會自動呼叫）
```

> **重要**：因 Prisma Schema 語法尚未原生支援 PostgreSQL Partial Unique Index（`WHERE "deletedAt" IS NULL AND "voidedAt" IS NULL`），首次建置後請務必執行 `node prisma/ensure-indexes.js`（或 `npm run db:seed`），亦可將該條 `CREATE UNIQUE INDEX IF NOT EXISTS` 直接併入初始 migration SQL。

後續日常部署流程獨立執行：

```bash
npm run db:deploy                      # prisma migrate deploy
```

### 5.2 初始化基礎資料（`npm run db:seed`）

1. 設定環境變數 `SEED_ADMIN_EMAIL`（正式總處管理員信箱）與選用 `ADMIN_INITIAL_PASSWORD`。
2. 執行 `npm run db:seed`（`node prisma/seed.js`），將依冪等原則寫入：
   - 初始總處管理員（帳號若已設定密碼則直接略過，絕不覆寫其 `role`、`plantId` 或 `isActive` 停用狀態）
   - 系統下拉字典（台灣／大陸區）與廠區清單
   - `MonthlyHSEPersonnel` 部分唯一索引（`prisma/ensure-indexes.js`）
3. 初始管理員首次登入強制變更密碼後，請自環境變數移除 `ADMIN_INITIAL_PASSWORD`。

> `node` 執行腳本不會自動載入 `.env`，因此 `prisma/seed.js`、`prisma/ensure-indexes.js`、`prisma/clear-demo-data.js` 開頭皆呼叫 `prisma/load-env.js`（不覆蓋系統既有環境變數）。新增任何直接由 `node` 執行的 prisma 腳本時請保留此作法。

### 5.3 建議建立第二位總處管理員

系統無寄信模組與自助重設密碼功能（密碼由總處管理員於後台代重設並強制首次改密）。程式碼會防止刪除自己或降權／移除最後一位啟用中的總處管理員；建議正式環境至少建立**兩位總處管理員**，避免單一帳號鎖死時需直接操作資料庫復原。

### 5.4 測試標記清理工具

`npm run db:clear-demo` 僅清理測試標記（`ZZUI`／`ZZTEST`／`ZZXLSX` 與 `@example.invalid` 帳號）。**預設為試跑模式（Dry Run）**，只列印預計清除筆數不刪資料；確認後改執行 `npm run db:clear-demo -- --yes` 實際清除。

---

## 6. 登入、Session 與權限架構

### 6.1 認證與 Session 安全機制

- **密碼政策**：至少 8 碼含英數、上限 72 UTF-8 bytes（對齊 bcrypt 截斷邊界），bcrypt 雜湊（cost = 10）；查無帳號時仍執行常數時間假雜湊比對以緩解帳號列舉計時差異。
- **白名單授權**：登入者必須存在於 `UserPermission` 且 `isActive = true`。
- **8 小時絕對效期與即時撤銷**（`src/lib/session-policy.ts`、`src/lib/auth.ts`、`src/proxy.ts`）：
  - JWT 以 `loginAt` 記錄初次登入時間，滿 8 小時即強制失效（不受前端定期續期延長）。
  - 使用者變更密碼或管理員重設密碼後（`passwordSetAt > loginAt`），既有 Session 立即失效。
  - 帳號停用或刪除時，後端立即回拒（DB 查詢失敗採 Fail-Closed），前端自動登出並清除本機表單草稿／待送佇列／常用建議快取。
  - `mustChangePassword = true` 帳號除密碼變更頁與 `/api/account/change-password` 外，所有 API 一律由 `requireAuth()` 攔截回傳 `403 PASSWORD_CHANGE_REQUIRED`。
- **認證與異動稽核**：登入成功（`Auth.loginSuccess`）、登入失敗（`Auth.loginFailed`）及所有業務／管理異動皆寫入 `AuditLog`；伺服器 `console.*` 日誌經 `maskEmailForLog()` 遮罩信箱避免明文個資進 log。

### 6.2 三級角色權限對照

| 角色 | 可見範圍 | 表單填報／零通報 | 缺失改善更新 | 已結案退回重改 | 誤報作廢／字典／帳號／匯入／稽核 |
|---|---|---|---|---|---|
| **總處管理員** | 全 43 廠 | ✅ | ✅ | ✅ | ✅ |
| **填報員** | 僅所屬廠 | ✅ | ✅（未結案） | ❌ | ❌ |
| **廠區主管** | 僅所屬廠 | ❌ | ❌ | ✅（僅所屬廠） | ❌ |

所有權限與廠區隔離皆於後端強制執行（`requireRecordWriteAccess()`、`canReopenHazard()`、`buildPlantWhereFilter()`、`canAccessPlant()`、`resolveSinglePlantSuggestionScope()`），絕不信任前端傳入之 `plantId` 或 `submittedBy`。

### 6.3 登入速率限制（應用程式層未實作）

應用程式層**未實作** IP 節流或連續失敗自動鎖定（僅將 `Auth.loginFailed` 寫入 `AuditLog` 供追蹤）。請於既有 WAF 或反向代理（Nginx／Cloudflare／F5 等）對 `/api/auth/*` 設定速率限制（例如同一 IP 或帳號連續 5 次失敗鎖定 15 分鐘）。

### 6.4 廠區隔離與 `"HQ"` 標記

總處帳號的 `plantId` 為 `"HQ"`，僅代表「不屬單一廠區」，不可直接拿來查詢業務資料表；查詢一律透過 `buildPlantWhereFilter()`（或單廠建議使用 `resolveSinglePlantSuggestionScope()`）。

### 6.5 公司 SSO（Azure AD / Microsoft 365）銜接說明

`.env.example` 預留 `AZURE_AD_*` 變數，目前程式碼尚未啟用。`next-auth` v4 已內建 `next-auth/providers/azure-ad`，無須新增相依套件。開工前請先確認：
1. **使用者比對欄位**：確認 Microsoft 回傳之 `email` 與 `upn` 是否一致，避免與 `UserPermission.email` 白名單脫節。
2. **授權來源**：維持 `UserPermission` 白名單或改接 AD 群組（後者需重構授權層）。
3. **轉換策略**：帳密登入與 SSO 至少並行 2 週驗證無誤後，再關閉帳密入口。

---

## 7. 維護注意事項（必讀）

### 7.1 ⚠️ 廠區增減與改名

廠區唯一來源為 `src/lib/plants.json`（由 `src/lib/plants.ts` 讀入並編譯至前端），增減皆須改碼並重新部署：

| 操作 | 步驟與影響 |
|---|---|
| **新增** | 修改 `plants.json` → 執行 `npm run db:seed` → 重新部署。 |
| **減少** | 歷史資料不會遺失（看板 `ensurePlant()` 會保留統計），僅自下拉選單隱藏。 |
| **改名** | ⚠️ 各表 `plantId` 存中文廠名字串且無外鍵，**僅改 `plants.json` 會靜默孤立歷史資料**。 |

若必須改名，請於同一維護視窗更新全部 6 張業務表與 `UserPermission`：

```sql
UPDATE "HazardInspection"          SET "plantId" = '新廠名' WHERE "plantId" = '舊廠名';
UPDATE "ContractorViolation"       SET "plantId" = '新廠名' WHERE "plantId" = '舊廠名';
UPDATE "SafetyTrainingRecord"      SET "plantId" = '新廠名' WHERE "plantId" = '舊廠名';
UPDATE "OccupationalIncident"      SET "plantId" = '新廠名' WHERE "plantId" = '舊廠名';
UPDATE "MonthlyHSEPersonnel"       SET "plantId" = '新廠名' WHERE "plantId" = '舊廠名';
UPDATE "WeeklyReportConfirmation"  SET "plantId" = '新廠名' WHERE "plantId" = '舊廠名';
UPDATE "UserPermission"            SET "plantId" = '新廠名' WHERE "plantId" = '舊廠名';
```

### 7.2 Prisma 軟刪除擴充與稽核慣例

`src/lib/prisma.ts` 針對 `findUnique`／`findMany`／`findFirst`／`count`／`update`／`updateMany`／`delete`／`deleteMany` 套用軟刪除保護，但 **`groupBy`、`aggregate`、`upsert` 與 `$queryRaw` 不受攔截**——使用時須自行帶上 `deletedAt: null, voidedAt: null`。所有寫入操作一律於 API 路由明確呼叫 `writeAuditLog()`（記錄真實 `authCtx.email` 與驗證後來源 IP）。

### 7.3 輸入驗證、上傳防爆與匯出安全

- **輸入上限**：7 支 Zod schema（`src/lib/validations/`）均已設定 `.max()`、`.finite()` 與 43 廠白名單；五大表單同步設 `maxLength`。
- **週報上傳防護**：`/api/import/weekly-report` 限制檔案上限 5 MB，解析前先過 `src/lib/weekly-report/zipGuard.ts`（防 ZIP Bomb 條目數／展開大小／壓縮比異常），並以 PostgreSQL `pg_advisory_xact_lock` 防併發重複匯入。
- **匯出安全**：報表與改善追蹤 Excel 匯出皆上限 20,000 列，透過 `sanitizeSpreadsheetText()` 中和開頭 `= + - @ \t \r` 試算表公式注入；列印彈窗一律套用 `escapeHtml()`、CSP `<meta>` 與 `win.opener = null`。
- **高頻常用值嚴格切廠**：`/api/forms/field-suggestions` 與 `/api/contractor-violations/suggestions` 透過 `resolveSinglePlantSuggestionScope()` 強制依單一廠區切開，總處未選廠時回空陣列、不跨 43 廠共用。

### 7.4 列表 API 分頁規則

五支列表 API 支援 `page` / `limit`；**不帶參數時回傳全部**，請勿改成預設分頁，以免報表匯出或統計漏筆。分頁畫面統計一律由資料庫計算，匯出與列印一律重新查詢完整資料。

### 7.5 缺資料顯示「—」，絕不可顯示為 0

- **FR** = (失能件數 + 死亡件數) × 1,000,000 ÷ 總經歷工時
- **SR** = 總損失日數（含死亡事故法定 6,000 日/件）× 1,000,000 ÷ 總經歷工時
- 總處／區域看板（含逐月趨勢與同期比較）全面採「配對工時計算」（僅納入有申報工時之廠區並顯示覆蓋率與 `暫估` 徽章）；無工時紀錄時 `rate()` 回傳 `null` 顯示「—」。除同期比較外，全站統計皆嚴格對齊選定年度 `1/1～12/31`。

### 7.6 熱危害功能依賴外部 API（台灣區）

`src/lib/heat/cwa.ts` 串接中央氣象署 `opendata.cwa.gov.tw`（M-A0085-001，授權碼由 `Authorization` Header 傳遞，伺服器快取 1 小時並具單飛請求鎖）。若部署於受限內網，請為該網域開通白名單或由可連外中繼主機同步；連不到時逾時 15 秒後自動隱藏面板，不影響其他功能。縣市名稱須經 `normaliseAdmin()` 轉「臺」，警示等級原樣轉達氣象署、不得自行推導；大陸 14 廠不顯示。

### 7.7 舊 `/api/import` 已停用

`src/app/api/import/route.ts` 永久回傳 `410 Gone`，由 `/api/import/weekly-report` 取代，請勿還原舊實作。

### 7.8 台北時間（UTC+8）與搜尋／匯出一致性

系統所有日期區間計算一律固定採用台北時間 UTC+8（`src/lib/taipeiTime.ts`、`src/lib/search.ts`、`src/lib/report-filters.ts`），以同時相容線上表單（`T00:00:00Z`）與歷史週報匯入（`T16:00:00Z`）兩種日期存法，不受伺服器主機時區影響。改善追蹤日期搜尋僅比對 `inspectionDate`（不比對完成日）；匯出檔標題廠區一律由後端隔離結果推導。

---

## 8. 正式環境部署與維運建議

| 編號 | 項目 | 建議作法 |
|---|---|---|
| **8.1** | 資料庫備份與還原 | PostgreSQL 9 張表，建議 RPO 1 天、保留至少 1 年（配合法規申報），**上線前實際演練還原一次**。職安室另可於 `/reports` 透過「年度 43 廠一鍵 ZIP 封存」自存備份，但不可取代資料庫備份。 |
| **8.2** | 健康檢查與錯誤頁 | 監控系統請探測 **`GET /api/health`**（實打 DB `SELECT 1`，正常 200／異常 503，已於 `proxy.ts` 放行）。系統已具備 `error.tsx`、`global-error.tsx`、`not-found.tsx`，不對外揭露堆疊資訊。 |
| **8.3** | HTTP 安全標頭 | `next.config.js` 已內建 CSP、HSTS、`X-Frame-Options: DENY`、`X-Content-Type-Options: nosniff`、`Referrer-Policy`、`Permissions-Policy`、`poweredByHeader: false`；若公司反向代理層另有統一標頭規範請確認勿重複衝突。 |
| **8.4** | WAF 速率限制 | 針對 `/api/auth/*` 於反向代理／WAF 層加上登入節流與鎖定規則（見第 6.3 節）。 |
| **8.5** | CI 品質把關 | 專案內附 `.github/workflows/quality.yml` 執行 `npm ci && npm run verify`；內網若採 GitLab CI／Jenkins 請沿用同一指令。 |
| **8.6** | 資料庫角色權限 | 正式環境建議配置**無 `"AuditLog"` DELETE 權限**的應用程式資料庫帳號，防止連線外洩時遭竄改稽核軌跡。 |
| **8.7** | 日誌與 `AuditLog` 保留 | 應用程式 stdout 日誌（信箱已遮罩）請依貴部門集中日誌規範收集，並訂定 `AuditLog` 年度歸檔／清理政策。 |
| **8.8** | Node 版本 | 正式環境建議直接使用 **Node 22 LTS**。 |

---

## 9. 自動化測試清單

執行 `npm test`（或隨 `npm run verify` 一起執行），共 **28 支測試檔 / 397 項測試**：

| 測試檔 | 涵蓋範圍 |
|---|---|
| `src/data/formOptions.test.ts` | 表單選項、分頁對應、職災欄位顯示規則與驗證預設值 |
| `src/hooks/useFormDraft.test.ts` | 本機表單草稿帳號／廠區隔離、基準值髒檢查與登出清除 |
| `src/lib/auth-helpers.test.ts` | 廠區隔離 `buildPlantWhereFilter()`、寫入權限與 `canReopenHazard()` |
| `src/lib/contractorKey.test.ts` | 承攬商名稱正規化與比對鍵（含台灣與大陸常見組織後綴） |
| `src/lib/contractorRules.test.ts` | 兩岸承攬商罰款幣別（NT$／RMB）與繁簡處置措施判定規則 |
| `src/lib/dashboardAnalytics.test.ts` | 配對工時 FR／SR、跨廠承攬商風險歸戶與每週齊全度矩陣 |
| `src/lib/dashboardScope.test.ts` | 看板區域解析（全區／台灣區／台灣水泥／台灣預拌／大陸區）與廠區篩選範圍 |
| `src/lib/fieldSuggestionsScope.test.ts` | 表單高頻常用值與承攬商提示嚴格依單一廠區切開 |
| `src/lib/hazardStatusPolicy.test.ts` | 缺失狀態機、高風險結案品質卡控與退回重改驗證 |
| `src/lib/heat/heatIndex.test.ts` | 職安署附表二熱指數與分級（保留備用） |
| `src/lib/heat/summary.test.ts` | 氣象署熱危害逐日彙整與廠區所在地對照 |
| `src/lib/improvementLevel.test.ts` | 缺失改善分級（源頭治理／控制升級與反例測試） |
| `src/lib/metrics.test.ts` | FR／SR 共用算式 `rate()`（含死亡計入 FR 及法定 6,000 日，缺資料回 `null` 非 `0`） |
| `src/lib/monthlyHoursCheck.test.ts` | 人力月報工時 ±50% 異常預警與 ISO 跨週日期檢核 |
| `src/lib/monthlyReportWindow.test.ts` | 人力配置月報預設上月、每月 25 日開放當月、未來月份阻擋與已結算催報視窗 |
| `src/lib/pagination.test.ts` | 列表 API 分頁參數解析與 `meta` 組裝 |
| `src/lib/password.test.ts` | 密碼 72-byte 上限、強度、Session 8h 絕對效期與改密失效政策 |
| `src/lib/proxyMatcher.test.ts` | `src/proxy.ts` 路由保護規則（僅放行 `/api/auth/*` 與 `/api/health`） |
| `src/lib/report-filters.test.ts` | 報表台北午夜日期區間與跨欄位人員搜尋 |
| `src/lib/reports/excelExport.test.ts` | Excel 匯出（含 5 新欄位）、缺值留白與試算表公式注入中和 |
| `src/lib/reports/zip.test.ts` | 零相依 PKZIP 壓縮封存器（CRC32、UTF-8 檔名與多檔封裝） |
| `src/lib/search.test.ts` | 改善追蹤關鍵字／日期前綴比對與兩種日期存法相容 |
| `src/lib/taipeiTime.test.ts` | 台北時間（UTC+8）當日、年月與 ISO 週次邊界 |
| `src/lib/weekly-report/layout.test.ts` | 週報分頁對應、標題列偵測、合併儲存格與資料列挑選 |
| `src/lib/weekly-report/mapping.test.ts` | 週報欄位對應、罰款擷取、正整數與正工時驗證 |
| `src/lib/weekly-report/normalize.test.ts` | 週報簡繁體與用詞正規化 |
| `src/lib/weekly-report/zipGuard.test.ts` | 週報 `.xlsx` 上傳前 ZIP Bomb（條目數／展開大小／壓縮比）檢核 |
| `src/lib/yearOptions.test.ts` | 全站動態年度選單（2025 起跨年自動延伸）與台北時間跨年 ISO 週年計算 |

> `src/app/api/**` 端對端 HTTP 整合測試尚未建立，建議於正式 CI 導入後逐步補強。

---

## 10. 相依套件與安全修補說明

- `npm audit --omit=dev` 目前為 **0 critical、0 high**（Next.js 16.4.6、Zod 4.6.7）。
- 唯一殘留 2 筆同源中度告警來自 `exceljs` 內夾帶之 `uuid`（自訂 `buf` 邊界檢查）。執行 `npm audit fix --force` 會將 `exceljs` 降版至 `3.4.0` 並破壞報表匯出，且本系統無外部可控 `buf` 傳入路徑，建議維持現狀待上游更新。
- 版本鎖定原則請參閱第 2 節（Vitest 3.x、ESLint 9.x、next-auth v4）。

---

## 11. 系統歸屬資訊

| 項目 | 內容 |
|---|---|
| 業務需求與原始開發 | 台泥集團總處職安室（2025–2026） |
| 系統定位 | 依職安法規與廠區實務需求建置之職安管理與週報平台 |

> 業務規則（表單欄位、危害分級、高風險結案卡控、FR／SR 算式、職災不走週報批次匯入、用語規範）均出自職安實務與法規依據；後續如需調整，請先與總處職安室確認。
