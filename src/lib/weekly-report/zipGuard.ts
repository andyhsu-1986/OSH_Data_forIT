/**
 * 輕量零依賴 ZIP 結構預檢（防禦 Zip Bomb／解壓縮記憶體耗盡）。
 *
 * `.xlsx` 本質上是 ZIP 壓縮檔。ExcelJS 在 `wb.xlsx.load(buffer)` 階段會把所有 XML
 * 項目解壓縮到記憶體字串中，若不先檢查未壓縮總大小與項目數量，幾 MB 的高壓縮比檔案
 * 就可能展開成數百 MB 導致 Node.js OOM。
 *
 * 本函式直接讀取 ZIP Central Directory 標頭（不依賴任何外部套件），
 * 驗證壓縮結構、項目總數與未壓縮總位元組數均在安全上限內。
 */

export const MAX_XLSX_ENTRIES = 200;
export const MAX_XLSX_UNCOMPRESSED_BYTES = 30 * 1024 * 1024; // 30 MB
export const MAX_XLSX_COMPRESSION_RATIO = 120;

const EOCD_SIG = 0x06054b50;
const CDH_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

export interface ZipInspection {
  entries: number;
  totalUncompressedBytes: number;
  totalCompressedBytes: number;
}

export function inspectZipArchive(input: ArrayBuffer | Uint8Array): ZipInspection {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (bytes.byteLength < 22 || view.getUint32(0, true) !== LFH_SIG) {
    throw new Error("檔案不是有效的 .xlsx（ZIP）格式");
  }

  // 從檔案尾端往回搜尋 End of Central Directory Record（最長 comment 為 65535 bytes）
  const minOffset = Math.max(0, bytes.byteLength - 22 - 65535);
  let eocdOffset = -1;
  for (let offset = bytes.byteLength - 22; offset >= minOffset; offset--) {
    if (view.getUint32(offset, true) === EOCD_SIG) {
      const commentLen = view.getUint16(offset + 20, true);
      if (offset + 22 + commentLen === bytes.byteLength) {
        eocdOffset = offset;
        break;
      }
    }
  }

  if (eocdOffset < 0) {
    throw new Error("無法讀取 .xlsx 壓縮目錄，檔案可能已損毀");
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (totalEntries === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) {
    throw new Error("不支援 ZIP64 超大型試算表檔案");
  }
  if (totalEntries > MAX_XLSX_ENTRIES) {
    throw new Error(`檔案內部項目數（${totalEntries}）超過安全上限（${MAX_XLSX_ENTRIES}）`);
  }
  if (cdOffset + cdSize > eocdOffset) {
    throw new Error("壓縮目錄區段異常，已拒絕載入");
  }

  let cursor = cdOffset;
  let totalUncompressed = 0;
  let totalCompressed = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > cdOffset + cdSize || view.getUint32(cursor, true) !== CDH_SIG) {
      throw new Error("壓縮目錄項目格式異常，已拒絕載入");
    }

    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);

    if (uncompressedSize === 0xffffffff || compressedSize === 0xffffffff) {
      throw new Error("不支援 ZIP64 超大型工作表項目");
    }

    totalUncompressed += uncompressedSize;
    totalCompressed += compressedSize;

    if (totalUncompressed > MAX_XLSX_UNCOMPRESSED_BYTES) {
      throw new Error("檔案解壓縮後超過安全大小上限（30 MB），已拒絕載入");
    }

    cursor += 46 + nameLen + extraLen + commentLen;
  }

  if (
    totalCompressed > 0 &&
    totalUncompressed > 5 * 1024 * 1024 &&
    totalUncompressed / totalCompressed > MAX_XLSX_COMPRESSION_RATIO
  ) {
    throw new Error("檔案壓縮比異常偏高，已拒絕載入");
  }

  return {
    entries: totalEntries,
    totalUncompressedBytes: totalUncompressed,
    totalCompressedBytes: totalCompressed,
  };
}
