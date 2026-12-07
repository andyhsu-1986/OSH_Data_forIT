import { describe, it, expect } from "vitest";
import { inflateRawSync } from "node:zlib";
import { buildZipBuffer } from "@/lib/reports/zip";
import { inspectZipArchive } from "@/lib/weekly-report/zipGuard";

describe("buildZipBuffer（零依賴年度封存 ZIP 產生器）", () => {
  it("產出合法 PKZIP 結構、支援中文 UTF-8 檔名並可完整還原內容", () => {
    const text1 = "台泥職安年度封存測試".repeat(50);
    const text2 = "短內容";
    const zip = buildZipBuffer([
      { name: "00_封存檢核表_2026.txt", data: Buffer.from(text1, "utf8") },
      { name: "各廠明細/和平水泥廠.txt", data: Buffer.from(text2, "utf8") },
    ]);

    const info = inspectZipArchive(zip);
    expect(info.entries).toBe(2);
    expect(info.totalUncompressedBytes).toBe(
      Buffer.byteLength(text1, "utf8") + Buffer.byteLength(text2, "utf8")
    );

    // 驗證第一個 Local File Header 能正確解壓回原文
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    const method = view.getUint16(8, true);
    const compSize = view.getUint32(18, true);
    const nameLen = view.getUint16(26, true);
    const name = Buffer.from(zip.slice(30, 30 + nameLen)).toString("utf8");
    expect(name).toBe("00_封存檢核表_2026.txt");
    const payload = zip.slice(30 + nameLen, 30 + nameLen + compSize);
    const restored = method === 8 ? inflateRawSync(payload).toString("utf8") : Buffer.from(payload).toString("utf8");
    expect(restored).toBe(text1);
  });
});
