import { parseDatePrefix, parseKeyword } from "@/lib/search";

/** 報表頁日期區間：含起始日、含結束日，固定以台北時間解讀。 */
export function buildDateRangeFilter(
  field: string,
  startRaw: string | null,
  endRaw: string | null
): Record<string, { gte?: Date; lt?: Date }> | Record<string, never> {
  const start = startRaw ? parseDatePrefix(startRaw) : null;
  const end = endRaw ? parseDatePrefix(endRaw) : null;
  if (!start && !end) return {};

  return {
    [field]: {
      ...(start ? { gte: start.gte } : {}),
      ...(end ? { lt: end.lt } : {}),
    },
  };
}

/** 第二組文字條件（例如人員／部門），與全域關鍵字以 AND 疊加。 */
export function buildContainsAnyFilter(
  raw: string | null,
  fields: readonly string[]
): { OR: Record<string, { contains: string; mode: "insensitive" }>[] } | Record<string, never> {
  const keyword = parseKeyword(raw);
  if (!keyword || fields.length === 0) return {};
  return {
    OR: fields.map((field) => ({
      [field]: { contains: keyword, mode: "insensitive" as const },
    })),
  };
}
