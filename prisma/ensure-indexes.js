/**
 * 補齊 Prisma schema DSL 無法直接宣告的 PostgreSQL 部分唯一索引（Partial Unique Index）。
 *
 * 目的：同廠區同月份只允許一筆「有效（未軟刪且未作廢）」的人力配置月報；
 * 當總處將誤植月報標記作廢（voidedAt != null）後，該廠即可重新補報該月份，
 * 不再因靜態 UNIQUE 約束永久鎖死。
 *
 * 執行方式：node prisma/ensure-indexes.js（npm run db:seed 亦會自動呼叫）
 */
require("./load-env").loadEnv();
const { PrismaClient } = require("@prisma/client");

async function ensureIndexes(externalPrisma) {
  const prisma = externalPrisma || new PrismaClient();
  try {
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "MonthlyHSEPersonnel_plantId_reportMonth_active_key"
      ON "MonthlyHSEPersonnel" ("plantId", "reportMonth")
      WHERE "deletedAt" IS NULL AND "voidedAt" IS NULL
    `);
    console.log("  ✓ 部分唯一索引：MonthlyHSEPersonnel (plantId, reportMonth) WHERE active");
  } finally {
    if (!externalPrisma) await prisma.$disconnect();
  }
}

if (require.main === module) {
  ensureIndexes().catch((e) => {
    console.error("建立部分唯一索引失敗：", e);
    process.exit(1);
  });
}

module.exports = { ensureIndexes };
