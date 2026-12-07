/**
 * 資料庫種子腳本
 *
 * 執行方式：npm run db:seed
 *
 * 這支腳本是「可重複執行」的（idempotent）——重複跑不會產生重複資料，
 * 只會把缺的補上。所以每次改完廠區清單或字典選項，直接再跑一次即可。
 *
 * 注意：本檔刻意使用 .js 而非 .ts，因為 Prisma 用純 Node 環境執行種子腳本，
 * 不經過 TypeScript 編譯。廠區名單共用 src/lib/plants.json，避免兩份清單走鐘。
 */

const crypto = require("crypto");
// 直接用 node 執行時 .env 不會自動載入，先補上（見 load-env.js）
require("./load-env").loadEnv();
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");
const plantsData = require("../src/lib/plants.json");
const { ensureIndexes } = require("./ensure-indexes");

const prisma = new PrismaClient();

// ─── 總處管理員（首次建置環境用，由環境變數指定）────────────────
// 不在程式碼寫死特定同仁信箱；未設定 SEED_ADMIN_EMAIL 時略過建立帳號，
// 只更新下拉字典與廠區清單。
const ADMIN_EMAIL = (process.env.SEED_ADMIN_EMAIL || "").toLowerCase().trim();
const ADMIN_PLANT_ID = "HQ"; // 總處：不屬於任何單一廠區

/**
 * 產生一組隨機初始密碼（12 碼，含英文字母與數字）。
 * 只在管理員帳號尚未設定密碼、且 .env 也沒指定 ADMIN_INITIAL_PASSWORD 時使用，
 * 產生後會印在畫面上，請立即登入並自行變更。
 */
function generateInitialPassword() {
  const charset = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  const bytes = crypto.randomBytes(12);
  for (let i = 0; i < 12; i++) out += charset[bytes[i] % charset.length];
  // 確保一定同時含有英文字母與數字（符合系統密碼規則）
  return out.slice(0, 10) + "a7";
}

// ─── 下拉選單字典 ───────────────────────────────────────────────
// category 必須與前端 useSystemDictionary(category) 傳入的字串完全一致，
// 否則查不到資料會靜默退回程式內建的備援清單。
const DICTIONARIES = {
  HAZARD_TYPE: [
    "墜落 / 滾落",
    "感電危害",
    "機械夾捲 / 切割",
    "化學品洩漏 / 暴露",
    "火災 / 爆炸",
    "侷限空間",
    "倒塌 / 崩塌",
    "交通事故",
    "物體飛落 / 打擊",
    "人員跌倒",
    "其他",
  ],
  HAZARD_LEVEL: [
    "高風險 (重大違規)",
    "中風險 (中度違規)",
    "低風險 (輕微違規)",
  ],
  TRAINING_TOPIC: [
    "一般安全衛生教育訓練",
    "新進員工職安講習",
    "堆高機安全操作",
    "化學品危害通識",
    "侷限空間作業",
    "高架作業防護",
    "承攬商職安宣導",
    "急救人員訓練",
    "消防與緊急應變演練",
    "其他",
  ],
  ACTION_TAKEN: [
    "口頭警告",
    "書面警告",
    "停工改善",
    "罰款",
    "終止承攬合約",
    "其他",
  ],
};

// 台灣區與大陸區各存一份，讓兩區日後可以各自增修選項而互不影響。
const REGIONS = ["台灣", "大陸"];

async function seedAdmin() {
  if (!ADMIN_EMAIL) {
    console.log("  - 未設定 SEED_ADMIN_EMAIL，略過建立初始總處管理員（僅同步字典與廠區）");
    return;
  }

  const existing = await prisma.userPermission.findUnique({
    where: { email: ADMIN_EMAIL },
  });

  // 已經有密碼就完全不動（不覆寫角色、廠區或啟用狀態），
  // 避免重跑種子更新字典或廠區時，把已停用或調職的帳號靜默復活成總處管理員。
  if (existing && existing.passwordHash) {
    console.log(`  ✓ 總處管理員：${ADMIN_EMAIL}（帳號已存在且已設密碼，維持既有權限與狀態不變）`);
    return;
  }

  const fromEnv = process.env.ADMIN_INITIAL_PASSWORD;
  const initialPassword = fromEnv || generateInitialPassword();
  const passwordHash = await bcrypt.hash(initialPassword, 10);

  await prisma.userPermission.upsert({
    where: { email: ADMIN_EMAIL },
    update: {
      role: "總處管理員",
      plantId: ADMIN_PLANT_ID,
      isActive: true,
      passwordHash,
      passwordSetAt: new Date(),
      // 這是系統自動產生的初始密碼，登入後必須自行變更
      mustChangePassword: true,
    },
    create: {
      email: ADMIN_EMAIL,
      role: "總處管理員",
      plantId: ADMIN_PLANT_ID,
      passwordHash,
      passwordSetAt: new Date(),
      mustChangePassword: true,
    },
  });

  console.log(`  ✓ 總處管理員：${ADMIN_EMAIL}`);
  if (fromEnv) {
    console.log("    密碼：使用 .env 中的 ADMIN_INITIAL_PASSWORD");
  } else {
    console.log("");
    console.log("    ┌──────────────────────────────────────────────┐");
    console.log("    │  已產生初始密碼，請立即登入並自行變更密碼    │");
    console.log("    └──────────────────────────────────────────────┘");
    console.log(`    帳號：${ADMIN_EMAIL}`);
    console.log(`    密碼：${initialPassword}`);
    console.log("");
    console.log("    ⚠ 這組密碼只會顯示這一次，請先抄下來。");
    console.log("");
  }
}

async function seedDictionaries() {
  let created = 0;
  let skipped = 0;

  for (const region of REGIONS) {
    for (const [category, values] of Object.entries(DICTIONARIES)) {
      for (const value of values) {
        const existing = await prisma.systemDictionary.findFirst({
          where: { category, value, region, plantId: null },
        });
        if (existing) {
          skipped++;
          continue;
        }
        await prisma.systemDictionary.create({
          data: { category, value, region, plantId: null },
        });
        created++;
      }
    }
  }
  console.log(`  ✓ 下拉選單字典：新增 ${created} 筆，已存在 ${skipped} 筆`);
}

async function seedPlantDictionary() {
  // 廠區名單的真實來源是 src/lib/plants.json；這裡在資料庫留一份對照，
  // 讓報表與管理介面可以直接查詢「這個廠屬於哪一區」。
  const entries = [
    ...plantsData.taiwan.map((name) => ({ name, region: "台灣" })),
    ...plantsData.mainland.map((name) => ({ name, region: "大陸" })),
  ];

  let created = 0;
  let skipped = 0;

  for (const { name, region } of entries) {
    const existing = await prisma.systemDictionary.findFirst({
      where: { category: "PLANT", value: name },
    });
    if (existing) {
      // 區域可能被修正過，確保與 JSON 一致
      if (existing.region !== region) {
        await prisma.systemDictionary.update({
          where: { id: existing.id },
          data: { region },
        });
      }
      skipped++;
      continue;
    }
    await prisma.systemDictionary.create({
      data: { category: "PLANT", value: name, region, plantId: name },
    });
    created++;
  }

  console.log(
    `  ✓ 廠區清單：共 ${entries.length} 廠` +
      `（台灣 ${plantsData.taiwan.length} + 大陸 ${plantsData.mainland.length}）` +
      `，新增 ${created} 筆，已存在 ${skipped} 筆`
  );
}

async function main() {
  console.log("開始灌入種子資料…");
  await ensureIndexes(prisma);
  await seedAdmin();
  await seedDictionaries();
  await seedPlantDictionary();
  console.log("種子資料灌入完成。");
}

main()
  .catch((e) => {
    console.error("種子資料灌入失敗：", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
