import { NextResponse } from "next/server";

/**
 * 統一 API 500 錯誤回傳格式。
 * - 伺服器端：完整錯誤內容寫入 console.error（保留除錯能力）
 * - 前端：只回傳固定訊息，不洩漏內部資訊
 *
 * @param context  API route 名稱（用於 log 識別）
 * @param error    捕捉到的錯誤物件
 */
export function serverError(context: string, error: unknown): NextResponse {
  console.error(`[API:${context}]`, error);
  return NextResponse.json(
    { success: false, error: "系統暫時異常，請稍後再試；若持續發生請聯繫管理員", code: "INTERNAL_ERROR" },
    { status: 500 }
  );
}
