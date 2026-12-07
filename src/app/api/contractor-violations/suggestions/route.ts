import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth-helpers";
import { resolveSinglePlantSuggestionScope } from "@/lib/fieldSuggestionsScope";
import { serverError } from "@/lib/api-error";
import { contractorKey } from "@/lib/contractorKey";
import { SEVERE_CONTRACTOR_ACTIONS } from "@/lib/contractorRules";

/**
 * GET /api/contractor-violations/suggestions?plantId=...
 *
 * 回傳「單一廠區」曾使用過的承攬商名稱，供填報時自動提示（各廠切開不共用）；
 * 同時標示該承攬商是否曾有「停工改善」或「終止承攬合約」重大處分紀錄（不洩露他廠細節）。
 *
 * 注意：groupBy 不受 prisma.ts 軟刪除擴充攔截，必須明確帶上 `deletedAt: null, voidedAt: null`。
 */
export async function GET(req: NextRequest) {
  const authCtx = await requireAuth(req);
  if (authCtx instanceof NextResponse) return authCtx;

  try {
    const targetPlant = resolveSinglePlantSuggestionScope(
      authCtx,
      req.nextUrl.searchParams.get("plantId")
    );

    if (!targetPlant) {
      return NextResponse.json({ success: true, data: [] });
    }

    const [grouped, severeRows] = await Promise.all([
      prisma.contractorViolation.groupBy({
        by: ["contractorName"],
        where: { plantId: targetPlant, deletedAt: null, voidedAt: null },
        _count: { contractorName: true },
        orderBy: { _count: { contractorName: "desc" } },
        take: 300,
      }),
      // 只撈有重大處分（停工／終止合約，相容繁簡寫法）的承攬商正規化鍵，供填報時預警而不洩露他廠資料
      prisma.contractorViolation.findMany({
        where: {
          voidedAt: null,
          actionTaken: { in: [...SEVERE_CONTRACTOR_ACTIONS] },
        },
        select: { contractorName: true },
      }),
    ]);

    const severeKeys = new Set<string>();
    for (const r of severeRows) {
      const k = contractorKey(r.contractorName ?? "");
      if (k) severeKeys.add(k);
    }

    // 寫法不同但其實同一家的，合併成一筆並保留最常用的那個寫法
    const merged = new Map<string, { name: string; count: number; hasSevereHistory: boolean }>();
    for (const row of grouped) {
      const name = (row.contractorName ?? "").trim();
      if (!name) continue;
      const key = contractorKey(name) || name;
      const hit = merged.get(key);
      if (hit) {
        hit.count += row._count.contractorName;
        if (row._count.contractorName > hit.count / 2) {
          hit.name = hit.name.length >= name.length ? hit.name : name;
        }
      } else {
        merged.set(key, {
          name,
          count: row._count.contractorName,
          hasSevereHistory: severeKeys.has(key),
        });
      }
    }

    const suggestions = [...merged.values()]
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-Hant"))
      .slice(0, 200);

    return NextResponse.json({ success: true, data: suggestions });
  } catch (error: unknown) {
    return serverError("contractor-violations/suggestions/GET", error);
  }
}
