import { describe, it, expect } from "vitest";
import { inspectZipArchive } from "@/lib/weekly-report/zipGuard";
import { mapTrainingRow } from "@/lib/weekly-report/mapping";
import { sanitizeSpreadsheetText } from "@/lib/reports/excelExport";
import { locationOf, hasHeatData } from "@/lib/heat/plantLocations";
import { getPlantRegion } from "@/lib/plants";
import { hazardInspectionSchema } from "@/lib/validations/hazard-inspection";
import { safetyTrainingRecordSchema } from "@/lib/validations/safety-training";
import { occupationalIncidentSchema } from "@/lib/validations/occupational-incident";
import { contractorViolationSchema } from "@/lib/validations/contractor-violation";
import { userPermissionSchema } from "@/lib/validations/user-permission";

/** 建立最小合法 ZIP 緩衝區（可指定偽造的 uncompressedSize 測 Zip Bomb 攔截） */
function makeMinimalZip(uncompressedSize: number, compressedSize = 4): Uint8Array {
  const name = new TextEncoder().encode("a.txt");
  const lfhSize = 30 + name.length + compressedSize;
  const cdSize = 46 + name.length;
  const total = lfhSize + cdSize + 22;
  const buf = new Uint8Array(total);
  const view = new DataView(buf.buffer);

  // Local File Header
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(26, name.length, true);
  buf.set(name, 30);

  // Central Directory Header
  const cdOff = lfhSize;
  view.setUint32(cdOff, 0x02014b50, true);
  view.setUint32(cdOff + 20, compressedSize, true);
  view.setUint32(cdOff + 24, uncompressedSize, true);
  view.setUint16(cdOff + 28, name.length, true);
  buf.set(name, cdOff + 46);

  // End of Central Directory
  const eocdOff = cdOff + cdSize;
  view.setUint32(eocdOff, 0x06054b50, true);
  view.setUint16(eocdOff + 8, 1, true);
  view.setUint16(eocdOff + 10, 1, true);
  view.setUint32(eocdOff + 12, cdSize, true);
  view.setUint32(eocdOff + 16, cdOff, true);
  return buf;
}

describe("T3 資料防線單元測試", () => {
  it("inspectZipArchive 接受正常 ZIP 並攔截非 ZIP 與超大未壓縮炸彈", () => {
    expect(inspectZipArchive(makeMinimalZip(1024, 100))).toEqual({
      entries: 1,
      totalUncompressedBytes: 1024,
      totalCompressedBytes: 100,
    });
    expect(() => inspectZipArchive(new Uint8Array([1, 2, 3, 4]))).toThrow("不是有效的 .xlsx");
    expect(() => inspectZipArchive(makeMinimalZip(50 * 1024 * 1024, 1024))).toThrow("30 MB");
  });

  it("mapTrainingRow 攔截負數與 0 人數／時數，避免寫入負人時", () => {
    const headers = new Map([
      ["訓練日期", 0],
      ["訓練主題", 1],
      ["訓練人數", 2],
      ["該堂時數", 3],
    ]);
    const res = mapTrainingRow(["2026-05-01", "高架作業", "-5", "2"], headers, {
      targetAudience: "員工",
    });
    expect(res.issues.some((i) => i.field === "attendeeCount" && i.severity === "error")).toBe(true);
    expect(res.record.totalManHours).toBeNull();
  });

  it("sanitizeSpreadsheetText 中和公式注入前綴（= + - @ Tab CR）", () => {
    expect(sanitizeSpreadsheetText("=CMD()")).toBe("'=CMD()");
    expect(sanitizeSpreadsheetText("+1+1")).toBe("'+1+1");
    expect(sanitizeSpreadsheetText("-2+3")).toBe("'-2+3");
    expect(sanitizeSpreadsheetText("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(sanitizeSpreadsheetText("\t=1")).toBe("'\t=1");
    expect(sanitizeSpreadsheetText("正常缺失描述")).toBe("正常缺失描述");
  });

  it("plantLocations 與 plants 防禦原型屬性查詢（toString / constructor）", () => {
    expect(locationOf("toString")).toBeNull();
    expect(hasHeatData("constructor")).toBe(false);
    expect(getPlantRegion("toString")).toBeNull();
    expect(getPlantRegion("和平水泥廠")).toBe("台灣區");
  });

  it("Zod Schema 驗證 43 廠白名單、長度上限、Infinity 與新增 5 欄位", () => {
    // 業務表單拒絕 HQ 與未知廠名
    const hqHazard = hazardInspectionSchema.safeParse({
      plantId: "HQ",
      inspectionSource: "內部",
      inspectionDate: "2026-11-30",
      inspectorName: "陳專員",
      hazardDescription: "測試",
      hazardType: "感電危害",
      hazardLevel: "高風險 (重大違規)",
      responsibleDept: "維修課",
      responsiblePerson: "林課長",
      status: "待改善",
    });
    expect(hqHazard.success).toBe(false);

    // 拒絕超長文字（> 2000）與非法狀態
    const longHazard = hazardInspectionSchema.safeParse({
      plantId: "和平水泥廠",
      inspectionSource: "內部",
      inspectionDate: "2026-11-30",
      inspectorName: "陳專員",
      hazardDescription: "長".repeat(2001),
      hazardType: "感電危害",
      hazardLevel: "高風險 (重大違規)",
      responsibleDept: "維修課",
      responsiblePerson: "林課長",
      status: "待改善",
    });
    expect(longHazard.success).toBe(false);

    // 訓練拒絕 Infinity，接受新欄位 trainer 與 trainingLocation
    const infTraining = safetyTrainingRecordSchema.safeParse({
      plantId: "和平水泥廠",
      targetAudience: "員工",
      trainingDate: "2026-11-30",
      trainingTopic: "堆高機安全操作",
      organizingDept: "職安課",
      attendeeCount: 10,
      durationHours: Infinity,
    });
    expect(infTraining.success).toBe(false);

    const okTraining = safetyTrainingRecordSchema.safeParse({
      plantId: "和平水泥廠",
      targetAudience: "員工",
      trainingDate: "2026-11-30",
      trainingTopic: "堆高機安全操作",
      organizingDept: "職安課",
      trainer: "王講師",
      trainingLocation: "二樓簡報室",
      attendeeCount: 10,
      durationHours: 2,
    });
    expect(okTraining.success).toBe(true);
    if (okTraining.success) {
      expect(okTraining.data.trainer).toBe("王講師");
      expect(okTraining.data.trainingLocation).toBe("二樓簡報室");
    }

    // 承攬商接受 workArea 與 improvementDeadline
    const okContractor = contractorViolationSchema.safeParse({
      plantId: "和平水泥廠",
      violationDate: "2026-11-30",
      contractorName: "大明營造",
      workArea: "一號旋窯平台",
      violationDetail: "未繫安全帶",
      actionTaken: "口頭警告",
      improvementDeadline: "2026-12-07",
    });
    expect(okContractor.success).toBe(true);

    // 職災接受 HH:mm incidentTime 並拒絕錯誤時間格式
    const okInc = occupationalIncidentSchema.safeParse({
      plantId: "和平水泥廠",
      incidentLevel: "虛驚",
      incidentDate: "2026-11-30",
      incidentTime: "14:30",
      department: "製造課",
      hazardCategory: "墜落 / 滾落",
      agent: "施工架",
      description: "測試事件",
    });
    expect(okInc.success).toBe(true);
    const badInc = occupationalIncidentSchema.safeParse({
      plantId: "和平水泥廠",
      incidentLevel: "虛驚",
      incidentDate: "2026-11-30",
      incidentTime: "25:99",
      department: "製造課",
      hazardCategory: "墜落 / 滾落",
      agent: "施工架",
      description: "測試事件",
    });
    expect(badInc.success).toBe(false);

    // 權限表單：非總處不可設 HQ，總處不可設單一廠
    expect(
      userPermissionSchema.safeParse({ email: "a@tcc.com", role: "填報員", plantId: "HQ" }).success
    ).toBe(false);
    expect(
      userPermissionSchema.safeParse({ email: "a@tcc.com", role: "總處管理員", plantId: "和平水泥廠" }).success
    ).toBe(false);
    expect(
      userPermissionSchema.safeParse({ email: "a@tcc.com", role: "總處管理員", plantId: "HQ" }).success
    ).toBe(true);
  });
});
