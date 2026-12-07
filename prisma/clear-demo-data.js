/**
 * 清除示範／測試資料（預設為試跑模式，避免誤刪）
 *
 * 檢視預計清除筆數（不刪資料）：npm run db:clear-demo
 * 實際執行清除：              npm run db:clear-demo -- --yes
 *
 * 這支腳本只針對「開發期間為了驗證畫面而塞入的假資料」，
 * 用固定標記辨識，不會動到任何真實填報紀錄：
 *   - inspectorName / organizingDept / submittedBy 等欄位為 ZZUI、ZZTEST、ZZXLSX
 *   - 描述文字以上述標記開頭
 *   - 信箱網域為 @example.invalid 的臨時帳號
 *
 * ⚠️ 正式上線前務必執行一次，確認資料庫沒有殘留假資料。
 */

// 直接用 node 執行時 .env 不會自動載入，先補上（見 load-env.js）
require("./load-env").loadEnv();
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const TAGS = ["ZZUI", "ZZTEST", "ZZXLSX"];
const CONFIRMED = process.argv.includes("--yes") || process.argv.includes("--confirm");

const TARGETS = [
  {
    label: "安衛檢查缺失",
    model: () => prisma.hazardInspection,
    where: { OR: TAGS.map((t) => ({ inspectorName: t })) },
  },
  {
    label: "職災與虛驚",
    model: () => prisma.occupationalIncident,
    where: { OR: TAGS.map((t) => ({ description: { startsWith: t } })) },
  },
  {
    label: "承攬商違規",
    model: () => prisma.contractorViolation,
    where: { OR: TAGS.map((t) => ({ contractorName: { startsWith: t } })) },
  },
  {
    label: "教育訓練",
    model: () => prisma.safetyTrainingRecord,
    where: { OR: TAGS.map((t) => ({ submittedBy: t })) },
  },
  {
    label: "人力配置月報",
    model: () => prisma.monthlyHSEPersonnel,
    where: { OR: TAGS.map((t) => ({ submittedBy: t })) },
  },
  {
    label: "臨時測試帳號",
    model: () => prisma.userPermission,
    where: { email: { endsWith: "@example.invalid" } },
  },
];

async function main() {
  if (!CONFIRMED) {
    console.log("【試跑模式（Dry Run）】正在統計符合示範標記的資料筆數，尚未刪除任何紀錄…");
    let total = 0;
    for (const t of TARGETS) {
      const count = await t.model().count({ where: t.where });
      total += count;
      console.log(`  預計刪除 ${t.label}：${count} 筆`);
    }
    if (total === 0) {
      console.log("\n目前資料庫中沒有任何示範／測試標記紀錄。");
    } else {
      console.log(`\n共計 ${total} 筆示範資料。確認無誤後請執行以下指令實際清除：`);
      console.log("  npm run db:clear-demo -- --yes");
    }
    return;
  }

  console.log("已帶入確認旗標，正在清除示範資料…");
  const result = {};
  for (const t of TARGETS) {
    result[t.label] = (await t.model().deleteMany({ where: t.where })).count;
  }

  console.log("已刪除：");
  for (const [k, v] of Object.entries(result)) console.log(`  ${k}：${v} 筆`);

  console.log("\n目前資料庫剩餘：");
  const remaining = {
    帳號: await prisma.userPermission.count(),
    安衛檢查缺失: await prisma.hazardInspection.count(),
    職災與虛驚: await prisma.occupationalIncident.count(),
    承攬商違規: await prisma.contractorViolation.count(),
    教育訓練: await prisma.safetyTrainingRecord.count(),
    人力配置月報: await prisma.monthlyHSEPersonnel.count(),
  };
  for (const [k, v] of Object.entries(remaining)) console.log(`  ${k}：${v} 筆`);
}

main()
  .catch((e) => {
    console.error("清除失敗：", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
