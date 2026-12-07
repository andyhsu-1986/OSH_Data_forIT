/**
 * 列表 API 的共用分頁邏輯。
 *
 * 五支列表 API（安衛缺失、承攬商違規、教育訓練、職災通報、人力月報）
 * 原本都是一次把全部資料撈回來，資料累積到數千筆後清單會明顯變慢。
 *
 * 設計上刻意「不帶參數就回傳全部」，維持與舊呼叫端相容 ——
 * 若改成預設分頁，任何還沒改的畫面都會安靜地只剩前幾十筆，
 * 而且不會有任何錯誤訊息，這在職安系統上等於讓人漏看缺失。
 */

/** 未指定 limit 時的每頁筆數 */
export const DEFAULT_LIMIT = 50;

/** limit 上限，避免一次撈太多把伺服器拖垮 */
export const MAX_LIMIT = 200;

export interface PageParams {
  /** 第幾頁，從 1 開始 */
  page: number;
  /** 每頁筆數；null 代表不分頁、回傳全部 */
  limit: number | null;
  /** 直接給 Prisma 用；不分頁時為 undefined */
  skip: number | undefined;
  take: number | undefined;
}

export interface PageMeta {
  /** 符合條件的總筆數（不受分頁影響）*/
  total: number;
  page: number;
  limit: number | null;
  totalPages: number;
  /** 後面還有沒有資料，前端用這個決定要不要顯示「載入更多」*/
  hasMore: boolean;
}

/**
 * 解析 query string 的 `page` / `limit`。
 *
 * 兩個都沒帶 → 不分頁（回傳全部，維持舊行為）。
 * 只要帶了任一個 → 進入分頁模式，缺的那個用預設值補。
 *
 * 不合法的值（0、負數、文字、小數）一律當成沒帶，
 * 而不是丟出錯誤 —— 網址列被亂改時應該退回安全的預設，
 * 不該讓整個清單開不出來。
 */
export function parsePageParams(searchParams: URLSearchParams): PageParams {
  const rawPage = searchParams.get("page");
  const rawLimit = searchParams.get("limit");

  if (rawPage === null && rawLimit === null) {
    return { page: 1, limit: null, skip: undefined, take: undefined };
  }

  const page = toPositiveInt(rawPage) ?? 1;
  const limit = Math.min(toPositiveInt(rawLimit) ?? DEFAULT_LIMIT, MAX_LIMIT);

  return { page, limit, skip: (page - 1) * limit, take: limit };
}

/** 組出回給前端的分頁資訊 */
export function buildPageMeta(total: number, params: PageParams): PageMeta {
  if (params.limit === null) {
    return { total, page: 1, limit: null, totalPages: 1, hasMore: false };
  }
  const totalPages = Math.max(1, Math.ceil(total / params.limit));
  return {
    total,
    page: params.page,
    limit: params.limit,
    totalPages,
    hasMore: params.page < totalPages,
  };
}

/** 只接受正整數，其餘一律回傳 null 交給呼叫端用預設值 */
function toPositiveInt(raw: string | null): number | null {
  if (raw === null || raw.trim() === "") return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) return null;
  return n;
}
