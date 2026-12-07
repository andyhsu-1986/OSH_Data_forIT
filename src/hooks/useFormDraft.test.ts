import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  buildDraftStorageKey,
  isFormDataDirty,
  clearAllLocalFormDrafts,
} from "./useFormDraft";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("buildDraftStorageKey", () => {
  it("builds a scoped storage key per user, plant, and formKey", () => {
    expect(buildDraftStorageKey("hazard", "alice@company.com", "桃園廠")).toBe(
      "osh-draft:alice@company.com:桃園廠:hazard"
    );
  });

  it("normalizes user email casing, trims whitespace, and sanitizes colons", () => {
    expect(buildDraftStorageKey(" training ", "  Alice@Company.COM ", " 台北:一廠 ")).toBe(
      "osh-draft:alice@company.com:台北_一廠:training"
    );
  });

  it("falls back safely when userScope or plantScope are missing or blank", () => {
    expect(buildDraftStorageKey("hazard")).toBe("osh-draft:anon:all:hazard");
    expect(buildDraftStorageKey("hazard", null, "")).toBe("osh-draft:anon:all:hazard");
    expect(buildDraftStorageKey("hazard", "   ", undefined)).toBe("osh-draft:anon:all:hazard");
  });

  it("produces distinct keys for different users on the same shared factory PC", () => {
    const keyA = buildDraftStorageKey("hazard", "userA@company.com", "桃園廠");
    const keyB = buildDraftStorageKey("hazard", "userB@company.com", "桃園廠");
    expect(keyA).not.toBe(keyB);
  });

  it("produces distinct keys for the same HQ user across different plants", () => {
    const keyA = buildDraftStorageKey("hazard", "hq@company.com", "桃園廠");
    const keyB = buildDraftStorageKey("hazard", "hq@company.com", "昆山廠");
    expect(keyA).not.toBe(keyB);
  });
});

describe("isFormDataDirty", () => {
  const baseline = {
    plantId: "",
    inspectionSource: "內部",
    inspectionDate: "2026-11-30",
    inspectorName: "",
    hazardDescription: "",
    status: "待改善",
  };

  it("returns false when current matches baseline defaults", () => {
    expect(isFormDataDirty({ ...baseline }, baseline)).toBe(false);
  });

  it("returns false when only ignored keys (e.g. auto-filled plantId) change", () => {
    const withPlant = { ...baseline, plantId: "桃園廠" };
    expect(isFormDataDirty(withPlant, baseline, ["plantId"])).toBe(false);
  });

  it("returns true when an unignored key changes", () => {
    const edited = { ...baseline, plantId: "桃園廠", inspectorName: "王小明" };
    expect(isFormDataDirty(edited, baseline, ["plantId"])).toBe(true);
  });

  it("ignores leading/trailing whitespace-only differences", () => {
    const whitespaceOnly = { ...baseline, inspectorName: "   " };
    expect(isFormDataDirty(whitespaceOnly, baseline)).toBe(false);
  });

  it("treats null, undefined, and empty string as equivalent blank values", () => {
    const base = { totalWorkManHours: undefined as number | undefined, note: "" };
    const curr = { totalWorkManHours: null as unknown as number | undefined, note: "  " };
    expect(isFormDataDirty(curr, base)).toBe(false);
  });

  it("detects numeric field changes against baseline", () => {
    const base = { requiredCount: 1, actualCount: 1, totalWorkManHours: undefined as number | undefined };
    expect(isFormDataDirty({ ...base, actualCount: 2 }, base)).toBe(true);
    expect(isFormDataDirty({ ...base, totalWorkManHours: 15000 }, base)).toBe(true);
  });
});

describe("clearAllLocalFormDrafts", () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    const mockStorage = createMemoryStorage();
    mockStorage.setItem("osh-draft:a@co.com:桃園廠:hazard", '{"data":{}}');
    mockStorage.setItem("osh-draft:b@co.com:昆山廠:training", '{"data":{}}');
    mockStorage.setItem("osh-draft:legacy", '{"data":{}}');
    mockStorage.setItem("osh-theme", "light");
    mockStorage.setItem("other-app-key", "keep");
    Object.defineProperty(globalThis, "window", {
      value: { localStorage: mockStorage },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, "window", {
        value: originalWindow,
        configurable: true,
        writable: true,
      });
    }
  });

  it("removes all osh-draft:* keys while preserving unrelated localStorage keys", () => {
    clearAllLocalFormDrafts();
    const ls = globalThis.window.localStorage;
    expect(ls.getItem("osh-draft:a@co.com:桃園廠:hazard")).toBeNull();
    expect(ls.getItem("osh-draft:b@co.com:昆山廠:training")).toBeNull();
    expect(ls.getItem("osh-draft:legacy")).toBeNull();
    expect(ls.getItem("osh-theme")).toBe("light");
    expect(ls.getItem("other-app-key")).toBe("keep");
  });

  it("does not throw when window is unavailable", () => {
    delete (globalThis as { window?: unknown }).window;
    expect(() => clearAllLocalFormDrafts()).not.toThrow();
  });
});
