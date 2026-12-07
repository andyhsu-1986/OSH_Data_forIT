import { NextResponse } from "next/server";

/**
 * /api/import —— 已停用（2026-08-20）
 *
 * 這是階段 A「週報批次匯入」做出來之前的舊 CSV/Excel 匯入工具，
 * 功能已由 `/api/import/weekly-report` 完整取代。
 *
 * **停用原因是資安，不是重構**。舊實作缺少四道防線：
 *   1. 只呼叫 requireAuth，沒有檢查 isHeadquarters —— 任何填報員都能呼叫
 *   2. 廠區代碼直接取自上傳檔案，從未經過 canAccessPlant() 或 plants.ts 比對
 *      —— 可以把偽造資料寫進其他 42 個廠
 *   3. 完全沒有 writeAuditLog() —— 灌進去的資料查不出是誰寫的
 *   4. 沒有 zod 驗證、沒有檔案大小與列數上限
 *
 * 而五大表單「送出即鎖定」，被污染的資料在系統內改不掉也刪不掉。
 *
 * 另外舊實作的人力月報分支使用 `prisma.upsert`，而 src/lib/prisma.ts 的
 * 稽核擴充**沒有攔截 upsert**，等於可以無痕覆寫 totalWorkManHours
 * ——那是 FR／SR 的分母。
 *
 * 原始實作保留在 git 歷史中（停用前的最後一版）。若日後真的需要通用匯入，
 * 請直接參考 `/api/import/weekly-report` 的寫法重做，不要把舊版還原回來。
 */
function goneResponse(): NextResponse {
  return NextResponse.json(
    {
      success: false,
      error: "此匯入功能已停用，請改用「週報批次匯入」（/admin/weekly-report-import）。",
    },
    { status: 410 }
  );
}

export async function POST(): Promise<NextResponse> {
  return goneResponse();
}

export async function GET(): Promise<NextResponse> {
  return goneResponse();
}
