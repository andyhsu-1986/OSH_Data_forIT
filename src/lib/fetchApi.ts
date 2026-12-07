/**
 * 前端統一的 API 呼叫工具。
 *
 * 直接用 fetch(...).then(r => r.json()) 的問題是：伺服器不一定回 JSON。
 * 例如 500 錯誤頁、反向代理的錯誤頁、Session 逾期被導向登入頁，
 * 回來的都是一整頁 HTML，這時 r.json() 會直接丟出解析錯誤，
 * 使用者只會看到一片空白或壞掉的畫面，不知道發生什麼事。
 *
 * fetchApi 會判斷回應型態，並把各種失敗轉成看得懂的中文訊息。
 */

/**
 * 後端統一的回應格式（見 CLAUDE.md：API 一律回 `{ success, data?, error? }`）。
 *
 * 寫成可辨識聯集（discriminated union），所以先判斷過 `success` 之後，
 * TypeScript 就知道 `data` 必定存在，呼叫端不需要額外的非空斷言：
 *
 *   const res = await fetchApi<ApiResponse<Row[]>>(url);
 *   if (res.success) { res.data.map(...) }   // 此處 data 已窄化為 Row[]
 *
 * 只看 `success` / `error` 的呼叫端可省略泛型，此時 `data` 為 `unknown`。
 */
export type ApiResponse<T = unknown> =
  | { success: true; data: T; error?: string }
  | { success: false; data?: undefined; error?: string };

/** 五大表單送出成功後，API 回傳的新建紀錄。 */
export type CreatedRecord = { id: string; createdAt: string };

export class ApiError extends Error {
  public status: number;
  public code?: string;
  public details?: unknown;

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** 是否為「需要重新登入」的錯誤 */
  get isUnauthenticated(): boolean {
    return this.status === 401 || this.code === "UNAUTHENTICATED";
  }
}

/** 依 HTTP 狀態碼給出對使用者有意義的說明 */
function messageForStatus(status: number): string {
  if (status === 401) return "登入狀態已逾期，請重新登入後再試";
  if (status === 403) return "您的帳號沒有執行此操作的權限";
  if (status === 404) return "找不到指定的資料，可能已被移除";
  if (status === 405) return "此紀錄已鎖定，不允許修改";
  if (status === 409) return "資料衝突，請重新整理後再試";
  if (status === 413) return "上傳內容過大，請縮小檔案後再試";
  if (status >= 500)  return "伺服器發生錯誤，請稍後再試；若持續發生請聯繫系統管理員";
  if (status >= 400)  return "送出的資料有誤，請檢查後再試";
  return "請求失敗，請稍後再試";
}

export async function fetchApi<T = unknown>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(input, init);
  } catch {
    // 網路斷線、伺服器沒開、被防火牆擋掉都會走到這裡
    throw new ApiError("無法連線至伺服器，請確認網路連線或伺服器是否正常運作", 0);
  }

  const contentType = response.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");

  let data: unknown = null;
  if (isJson) {
    try {
      data = await response.json();
    } catch {
      throw new ApiError("伺服器回應格式異常，請稍後再試", response.status);
    }
  } else {
    // 非 JSON 通常代表拿到錯誤頁或登入頁，內容對使用者沒有意義，不要顯示原文
    await response.text().catch(() => "");
  }

  if (!response.ok) {
    const body = data as { error?: string; code?: string; details?: unknown } | null;
    throw new ApiError(
      body?.error || messageForStatus(response.status),
      response.status,
      body?.code,
      body?.details
    );
  }

  if (!isJson) {
    throw new ApiError("伺服器回應格式異常，請稍後再試", response.status);
  }

  return data as T;
}
