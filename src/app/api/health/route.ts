import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * GET /api/health
 *
 * 供 IT 監控系統／反向代理探測應用層與 PostgreSQL 連線是否健康。
 * - 不揭露資料庫連線字串、版本、資料筆數或內部錯誤堆疊。
 * - 透過 src/proxy.ts 明確放行（無須登入即可探測）。
 */
export async function GET() {
  const timestamp = new Date().toISOString();
  const headers = { "Cache-Control": "no-store" };

  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json(
      { status: "ok", database: "up", timestamp },
      { status: 200, headers }
    );
  } catch (error: unknown) {
    console.error("[health] database ping failed:", error);
    return NextResponse.json(
      { status: "error", database: "down", timestamp },
      { status: 503, headers }
    );
  }
}
