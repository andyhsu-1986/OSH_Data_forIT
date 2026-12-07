import { describe, expect, it } from "vitest";
import {
  ALL_PLANTS,
  MAINLAND_PLANTS,
  TAIWAN_CEMENT_PLANTS,
  TAIWAN_PLANTS,
  TAIWAN_PREMIX_PLANTS,
  getPlantDivision,
} from "@/lib/plants";
import {
  getDashboardRegionLabel,
  parseDashboardRegion,
  resolveDashboardPlantScope,
} from "@/lib/dashboardScope";

describe("dashboardScope", () => {
  describe("台灣水泥與台灣預拌清單劃分", () => {
    it("台灣水泥精準為和平、蘇澳、花蓮 3 廠，其餘台灣 26 廠為台灣預拌", () => {
      expect(TAIWAN_CEMENT_PLANTS).toEqual(["和平水泥廠", "蘇澳水泥廠", "花蓮水泥廠"]);
      expect(TAIWAN_PREMIX_PLANTS).toHaveLength(26);
      expect(TAIWAN_CEMENT_PLANTS.length + TAIWAN_PREMIX_PLANTS.length).toBe(TAIWAN_PLANTS.length);
      expect(ALL_PLANTS).toHaveLength(43);
      expect(getPlantDivision("和平水泥廠")).toBe("台灣水泥");
      expect(getPlantDivision("台北水泥製品廠")).toBe("台灣預拌");
      expect(getPlantDivision("柳州廠")).toBe("大陸區");
    });
  });

  describe("parseDashboardRegion", () => {
    it("未傳參數時維持所有廠區", () => {
      expect(parseDashboardRegion(null)).toBe("ALL");
    });

    it("接受台灣區、台灣水泥、台灣預拌與大陸區", () => {
      expect(parseDashboardRegion("TW")).toBe("TW");
      expect(parseDashboardRegion("TW_CEMENT")).toBe("TW_CEMENT");
      expect(parseDashboardRegion("TW_PREMIX")).toBe("TW_PREMIX");
      expect(parseDashboardRegion("CN")).toBe("CN");
      expect(getDashboardRegionLabel("TW_CEMENT")).toBe("台灣水泥");
      expect(getDashboardRegionLabel("TW_PREMIX")).toBe("台灣預拌");
    });

    it("拒絕未知區域，避免查詢範圍含糊", () => {
      expect(parseDashboardRegion("UNKNOWN")).toBeUndefined();
    });
  });

  describe("resolveDashboardPlantScope", () => {
    it("總處選台灣區時，只查台灣 29 廠", () => {
      const scope = resolveDashboardPlantScope({}, "TW");

      expect(scope.scopedPlants).toEqual(TAIWAN_PLANTS);
      expect(scope.plantFilter).toEqual({ plantId: { in: TAIWAN_PLANTS } });
    });

    it("總處選台灣水泥時，只查和平、蘇澳、花蓮 3 廠", () => {
      const scope = resolveDashboardPlantScope({}, "TW_CEMENT");

      expect(scope.scopedPlants).toEqual(["和平水泥廠", "蘇澳水泥廠", "花蓮水泥廠"]);
      expect(scope.plantFilter).toEqual({
        plantId: { in: ["和平水泥廠", "蘇澳水泥廠", "花蓮水泥廠"] },
      });
    });

    it("總處選台灣預拌時，只查其餘台灣 26 廠", () => {
      const scope = resolveDashboardPlantScope({}, "TW_PREMIX");

      expect(scope.scopedPlants).toEqual(TAIWAN_PREMIX_PLANTS);
      expect(scope.scopedPlants).toHaveLength(26);
      expect(scope.scopedPlants).not.toContain("和平水泥廠");
      expect(scope.plantFilter).toEqual({ plantId: { in: TAIWAN_PREMIX_PLANTS } });
    });

    it("總處選大陸區時，只查大陸 14 廠（含柳州廠）", () => {
      const scope = resolveDashboardPlantScope({}, "CN");

      expect(scope.scopedPlants).toEqual(MAINLAND_PLANTS);
      expect(scope.scopedPlants).toContain("柳州廠");
      expect(scope.scopedPlants).toHaveLength(14);
      expect(scope.plantFilter).toEqual({ plantId: { in: MAINLAND_PLANTS } });
    });

    it("單一廠權限優先，區域參數不可擴大可見範圍", () => {
      const scope = resolveDashboardPlantScope({ plantId: "和平水泥廠" }, "TW_PREMIX");

      expect(scope.scopedPlants).toEqual(["和平水泥廠"]);
      expect(scope.plantFilter).toEqual({ plantId: "和平水泥廠" });
    });
  });
});
