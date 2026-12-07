import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  // 手動對應 `@/` 別名，跟 tsconfig.json 的 paths 一致。
  // 這樣就不必為了路徑解析再多裝一個套件。
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
