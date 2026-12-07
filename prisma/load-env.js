/**
 * 讓 `node prisma/xxx.js` 也讀得到 .env。
 *
 * 為什麼需要這個：`prisma db seed` / `prisma migrate` 是 Prisma CLI 執行的，
 * CLI 會自己先載入 .env；但 `node prisma/seed.js`、`node prisma/clear-demo-data.js`
 * 是直接用 node 跑，**node 不會讀 .env**，於是 `env("DATABASE_URL")` 會是空的，
 * 執行時只會看到一句「Environment variable not found: DATABASE_URL」。
 *
 * 交接文件與 package.json 的 build script 都有直接用 node 執行 seed 的寫法，
 * 所以這裡補上一個沒有相依套件的最小載入器（不引入 dotenv）。
 *
 * **已存在的環境變數一律不覆蓋**：正式環境（Render、公司伺服器、CI）的值
 * 是由平台注入的，那才是對的來源；.env 只是本機開發用的補充。
 */
const fs = require("fs");
const path = require("path");

function loadEnv(fileName = ".env") {
  const envPath = path.resolve(__dirname, "..", fileName);
  // 沒有 .env 是正常情況（正式環境靠平台注入），不要當成錯誤
  if (!fs.existsSync(envPath)) return;

  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) continue;

    const eq = line.indexOf("=");
    if (eq === -1) continue;

    const key = line.slice(0, eq).trim();
    if (key === "" || process.env[key] !== undefined) continue;

    // 去掉包住值的成對引號；值本身內部的引號保留
    let value = line.slice(eq + 1).trim();
    if (value.length >= 2 && (value.startsWith('"') || value.startsWith("'")) && value.endsWith(value[0])) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

module.exports = { loadEnv };
