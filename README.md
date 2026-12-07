# OSH_Data — 職業安全衛生資訊管理平台

台泥集團 43 個廠區（台灣 29［水泥 3 + 預拌 26］、大陸 14）的職業安全衛生填報與統計平台。廠區填報員線上填報五大職安業務表單並更新未結案缺失改善進度；廠區主管檢視與匯出所屬廠資料（並可將已結案缺失退回重改）；總處管理員檢視跨廠區數據看板、匯出報表與年度封存、管理帳號權限與系統字典。

> **狀態**：功能開發與資安硬化完成，交由資訊部門進行正式環境部署與維運。  
> **接手請先閱讀 [HANDOVER.md](HANDOVER.md)。**

---

## 主要功能

- **五大業務表單填報**（`/forms`）— 安衛檢查缺失、承攬商違規、教育訓練、職災與虛驚、人力配置月報；支援每週零通報確認、本機帳號／廠區隔離草稿、暫存待送清單與單廠常用值快選
- **跨廠區數據看板**（`/dashboard`）— 43 廠區 KPI 與趨勢（支援台灣水泥／台灣預拌細切）、每週申報齊全度矩陣、跨廠承攬商風險排行、本廠洞察、月度與 YTD 同期比較、人力合規與已結算月份工時缺報提醒
- **改善追蹤**（`/improvement-tracking`）— 缺失改善狀態與時效管理，含年度篩選、高風險結案品質卡控、總處／廠區主管退回重改、已逾期／7 日內到期篩選、後端全庫關鍵字／日期搜尋與 Excel 匯出
- **報表中心與封存**（`/reports`）— 五大模組年度與條件查詢、完整明細檢視、總處誤報作廢（保留原紀錄與稽核軌跡）、Excel／列印匯出與年度 43 廠一鍵 ZIP 封存
- **系統管理（總處限定）** — 帳號白名單權限（`/admin/permissions`）、系統下拉字典啟停管理（`/admin/dictionaries`）、週報 Excel 批次匯入（`/admin/weekly-report-import`）、唯讀稽核日誌（`/admin/audit-log`）
- **熱危害預報** — 串接中央氣象署開放資料（台灣 29 廠區）
- **健康檢查探針** — `GET /api/health`（實打 PostgreSQL 連線測試，供監控系統使用）

## 技術棧

Next.js 16（16.4.6+，App Router）· React 19 · TypeScript · Tailwind CSS v3 · Zod 4（4.6.7+）· Prisma 5 · PostgreSQL · NextAuth.js v4 · Vitest 3

> **版本鎖定**：Vitest 鎖 3.x、ESLint 鎖 9.x、next-auth 維持 v4。原因見 [HANDOVER.md](HANDOVER.md) 第 2 節。

## 快速開始

```bash
npm install
cp .env.example .env            # 填入實際值（含 SEED_ADMIN_EMAIL），見 HANDOVER.md 第 4 節
npx prisma db push              # 正式環境請改用 migration，見 HANDOVER.md 第 5 節
npm run db:seed                 # 匯入系統字典、廠區名單、初始管理員與部分唯一索引
npm run dev                     # http://localhost:3000
```

需要 Node.js 20.9 以上（開發驗證使用 20.11.1；**正式環境建議使用 Node 22 LTS**）。

## 常用指令

| 指令 | 說明 |
|---|---|
| `npm run dev` | 開發模式 |
| `npm run build` | 正式建置（僅執行 `next build`，不連線亦不變更資料庫） |
| `npm run verify` | 完整驗證：依序執行 `lint`、`typecheck`、`test` 與 `build` |
| `npm run test` | 執行 Vitest 單元測試（28 檔 / 397 項） |
| `npm run typecheck` | TypeScript 型別檢查 |
| `npm run lint` | ESLint 靜態檢查 |
| `npm run db:deploy` | 正式環境套用 Prisma migrations（`prisma migrate deploy`） |
| `npm run db:seed` | 匯入基礎字典、初始管理員（讀 `SEED_ADMIN_EMAIL`）與部分唯一索引 |
| `npm run db:clear-demo` | 試跑統計測試標記筆數（加 `-- --yes` 才實際清除） |
| `npm run db:studio` | 開啟 Prisma Studio 檢視資料庫內容 |

## 文件

- **[HANDOVER.md](HANDOVER.md)** — **交接主文件**：環境變數、資料庫建置與索引、認證授權、維護注意事項、正式環境部署建議與測試清單。
- **[CLAUDE.md](CLAUDE.md)** — **開發規範與業務規則**：修改程式碼前必讀（用語規範、設計代幣、已知陷阱與外部資料格式）。

## 核心設計原則

- **送出即鎖定**：業務表單提交後不可任意修改或刪除，系統無草稿審核簽核流程。例外為 `/improvement-tracking` 更新改善進度／退回重改、`PATCH /api/monthly-hse-personnel/[id]` 一次性補登空白總工時，以及總處於 `/reports` 將誤報紀錄標記作廢（保留原紀錄與稽核軌跡）。
- **廠區清單**以 `src/lib/plants.json`（由 `src/lib/plants.ts` 匯出）為唯一真實來源。增減或改名前請先閱讀 HANDOVER.md 第 7.1 節。
- **用語規範**：全站統一使用「職安」（依《職業安全衛生法》術語）。

---

由台泥集團總處職安室開發。系統的業務規則與法規依據出自職安實務需求，調整業務邏輯前建議先與職安室確認。
