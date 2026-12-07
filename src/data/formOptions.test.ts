import { describe, expect, it } from "vitest";
import {
  ACTION_TAKEN_OPTIONS,
  DEFAULT_TRAINING_AUDIENCE,
  HAZARD_LEVEL_OPTIONS,
  HAZARD_TYPE_OPTIONS,
  TRAINING_AUDIENCE_OPTIONS,
  TRAINING_TOPIC_OPTIONS,
  getISOWeek,
  getIncidentFieldVisibility,
  resolveFormTab,
} from "./formOptions";
import { hazardInspectionSchema } from "@/lib/validations/hazard-inspection";
import { occupationalIncidentSchema } from "@/lib/validations/occupational-incident";
import { contractorViolationSchema } from "@/lib/validations/contractor-violation";

describe("TrainingForm audience options", () => {
  it("default audience exists in TRAINING_AUDIENCE_OPTIONS", () => {
    const values = TRAINING_AUDIENCE_OPTIONS.map((o) => o.value);
    expect(values).toContain(DEFAULT_TRAINING_AUDIENCE);
  });

  it("audience option values are unique and non-empty", () => {
    const values = TRAINING_AUDIENCE_OPTIONS.map((o) => o.value);
    expect(new Set(values).size).toBe(values.length);
    for (const o of TRAINING_AUDIENCE_OPTIONS) {
      expect(o.value.length).toBeGreaterThan(0);
      expect(o.label.length).toBeGreaterThan(0);
    }
  });
});

describe("getIncidentFieldVisibility", () => {
  it("hides both injuredPart and disabledDays for 虛驚", () => {
    expect(getIncidentFieldVisibility("虛驚")).toEqual({
      showInjuredPart: false,
      showDisabledDays: false,
    });
  });

  it("shows injuredPart but hides disabledDays for 輕傷", () => {
    expect(getIncidentFieldVisibility("輕傷")).toEqual({
      showInjuredPart: true,
      showDisabledDays: false,
    });
  });

  it("shows both injuredPart and disabledDays for 失能", () => {
    expect(getIncidentFieldVisibility("失能")).toEqual({
      showInjuredPart: true,
      showDisabledDays: true,
    });
  });

  it("shows injuredPart but hides disabledDays for 死亡", () => {
    expect(getIncidentFieldVisibility("死亡")).toEqual({
      showInjuredPart: true,
      showDisabledDays: false,
    });
  });
});

describe("resolveFormTab", () => {
  it("resolves valid tabs, normalizes legacy violation alias, and falls back to hazard", () => {
    expect(resolveFormTab("hazard")).toBe("hazard");
    expect(resolveFormTab("contractor")).toBe("contractor");
    expect(resolveFormTab("violation")).toBe("contractor");
    expect(resolveFormTab("training")).toBe("training");
    expect(resolveFormTab("incident")).toBe("incident");
    expect(resolveFormTab("personnel")).toBe("personnel");
    expect(resolveFormTab(null)).toBe("hazard");
    expect(resolveFormTab("unknown")).toBe("hazard");
  });
});

describe("form option invariants & ISO week", () => {
  it("keeps '其他' in extensible option lists and startsWith 高/中/低 in HAZARD_LEVEL_OPTIONS", () => {
    expect(HAZARD_TYPE_OPTIONS).toContain("其他");
    expect(TRAINING_TOPIC_OPTIONS).toContain("其他");
    expect(ACTION_TAKEN_OPTIONS).toContain("其他");
    expect(ACTION_TAKEN_OPTIONS).toContain("口頭警告");
    expect(TRAINING_TOPIC_OPTIONS).toContain("一般安全衛生教育訓練");
    for (const lvl of HAZARD_LEVEL_OPTIONS) {
      expect(/^[高中低]/.test(lvl)).toBe(true);
    }
  });

  it("computes ISO week across year boundaries", () => {
    expect(getISOWeek(new Date(2026, 0, 1))).toBe(1);
    expect(getISOWeek(new Date(2025, 11, 29))).toBe(1);
    expect(getISOWeek(new Date(2026, 11, 31))).toBe(53);
  });
});

describe("Zod 4 empty optional date handling", () => {
  it("accepts empty string optional dates on hazardInspectionSchema", () => {
    const parsed = hazardInspectionSchema.safeParse({
      plantId: "和平水泥廠",
      inspectionSource: "內部",
      inspectionDate: "2026-11-27",
      inspectorName: "陳專員",
      hazardDescription: "安全護欄鬆動",
      hazardType: "墜落 / 滾落",
      hazardLevel: "高風險 (重大違規)",
      responsibleDept: "維修課",
      responsiblePerson: "林課長",
      targetCompletionDate: "",
      actualCompletionDate: "",
      status: "待改善",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.targetCompletionDate).toBeNull();
      expect(parsed.data.actualCompletionDate).toBeNull();
    }
  });

  it("accepts empty string optional dates and enforces required agent on occupationalIncidentSchema", () => {
    const missingAgent = occupationalIncidentSchema.safeParse({
      plantId: "和平水泥廠",
      incidentLevel: "虛驚",
      incidentDate: "2026-11-27",
      department: "製造課",
      hazardCategory: "墜落 / 滾落",
      agent: "",
      description: "險些踩空",
      targetDate: "",
    });
    expect(missingAgent.success).toBe(false);

    const valid = occupationalIncidentSchema.safeParse({
      plantId: "和平水泥廠",
      incidentLevel: "虛驚",
      incidentDate: "2026-11-27",
      department: "製造課",
      hazardCategory: "墜落 / 滾落",
      agent: "施工架",
      description: "險些踩空",
      targetDate: "",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.targetDate).toBeNull();
      expect(valid.data.penaltyAmount).toBeNull();
      expect(valid.data.disabledDays).toBe(0);
    }

    const fatality = occupationalIncidentSchema.safeParse({
      plantId: "和平水泥廠",
      incidentLevel: "死亡",
      incidentDate: "2026-11-27",
      department: "製造課",
      hazardCategory: "墜落 / 滾落",
      agent: "施工架",
      description: "高處墜落死亡",
      disabledDays: 0,
    });
    expect(fatality.success).toBe(true);
    if (fatality.success) {
      expect(fatality.data.disabledDays).toBe(6000);
    }
  });

  it("accepts omitted or blank fineAmount for non-fine contractor violations and enforces > 0 when fined", () => {
    const warning = contractorViolationSchema.safeParse({
      plantId: "和平水泥廠",
      violationDate: "2026-11-27",
      contractorName: "大明營造",
      violationDetail: "未繫安全帶",
      actionTaken: "口頭警告",
    });
    expect(warning.success).toBe(true);
    if (warning.success) {
      expect(warning.data.fineAmount).toBeNull();
    }

    const finedMissingAmount = contractorViolationSchema.safeParse({
      plantId: "和平水泥廠",
      violationDate: "2026-11-27",
      contractorName: "大明營造",
      violationDetail: "未繫安全帶",
      actionTaken: "罰款處分",
      fineAmount: "",
    });
    expect(finedMissingAmount.success).toBe(false);

    const finedValid = contractorViolationSchema.safeParse({
      plantId: "和平水泥廠",
      violationDate: "2026-11-27",
      contractorName: "大明營造",
      violationDetail: "未繫安全帶",
      actionTaken: "罰款處分",
      fineAmount: "3000",
    });
    expect(finedValid.success).toBe(true);
    if (finedValid.success) {
      expect(finedValid.data.fineAmount).toBe(3000);
    }
  });
});
