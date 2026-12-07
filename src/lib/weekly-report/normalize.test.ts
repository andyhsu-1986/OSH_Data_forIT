import { describe, it, expect } from "vitest";
import { normalizeHazardLevel, normalizeHazardCategory, collectUnknown } from "@/lib/weekly-report/normalize";
import { HAZARD_LEVEL_OPTIONS } from "@/data/formOptions";

const [HIGH, MEDIUM, LOW] = HAZARD_LEVEL_OPTIONS;
const val = (r: ReturnType<typeof normalizeHazardLevel>) => (r.status === "ok" ? r.value : r.status);

/** 測試值全部取自 45 份真實週報，不是虛構的 */
describe("normalizeHazardLevel（危害等級）", () => {
  it("簡繁兩種寫法對到同一個值", () => {
    expect(val(normalizeHazardLevel("低风险"))).toBe(LOW);
    expect(val(normalizeHazardLevel("低風險"))).toBe(LOW);
    expect(val(normalizeHazardLevel("中风险"))).toBe(MEDIUM);
    expect(val(normalizeHazardLevel("中風險"))).toBe(MEDIUM);
    expect(val(normalizeHazardLevel("高风险"))).toBe(HIGH);
    expect(val(normalizeHazardLevel("高風險"))).toBe(HIGH);
  });

  it("口語寫法照使用者確認的對應", () => {
    // 「一般」在 45 份檔案裡出現 1422 次，是量最大的非標準寫法
    expect(val(normalizeHazardLevel("一般"))).toBe(LOW);
    expect(val(normalizeHazardLevel("一般隐患"))).toBe(LOW);
    expect(val(normalizeHazardLevel("一般风险"))).toBe(LOW);
    expect(val(normalizeHazardLevel("輕微"))).toBe(LOW);
    expect(val(normalizeHazardLevel("輕度風險"))).toBe(LOW);
    expect(val(normalizeHazardLevel("顯著風險"))).toBe(HIGH);
    expect(val(normalizeHazardLevel("较大隐患"))).toBe(HIGH);
  });

  it("原始檔案的兩筆錯字對到低風險", () => {
    // 「地風險」「底风险」各出現一次，經確認是「低風險」誤植
    expect(val(normalizeHazardLevel("地風險"))).toBe(LOW);
    expect(val(normalizeHazardLevel("底风险"))).toBe(LOW);
  });

  /**
   * 對應到的必須是完整字串，不是單字的「高」。
   * 匯入的值要跟線上表單寫入的值一模一樣，否則資料庫會出現兩套等級寫法，
   * 那就是我們原本要消滅的汙染。
   */
  it("對應到系統選項的完整字串", () => {
    const r = normalizeHazardLevel("低风险");
    expect(r.status).toBe("ok");
    expect(HAZARD_LEVEL_OPTIONS).toContain(r.status === "ok" ? r.value : "");
    expect(val(normalizeHazardLevel("低风险"))).not.toBe("低");
  });

  it("「/」代表填報者未分類，不可自行判定成低風險", () => {
    // 替對方做風險判斷比留白危險
    expect(normalizeHazardLevel("/").status).toBe("unclassified");
    expect(normalizeHazardLevel("").status).toBe("unclassified");
    expect(normalizeHazardLevel("  ").status).toBe("unclassified");
  });

  it("沒看過的寫法回傳 unknown 並保留原文，不猜", () => {
    const r = normalizeHazardLevel("特高風險");
    expect(r).toEqual({ status: "unknown", raw: "特高風險" });
  });

  it("前後空白不影響比對", () => {
    expect(val(normalizeHazardLevel("  低風險  "))).toBe(LOW);
  });
});

describe("normalizeHazardCategory（危害類別）", () => {
  it("機械類的四種寫法收斂成一個", () => {
    for (const raw of ["机械伤害", "机械伤害（卷夹）", "被夾", "捲夾"]) {
      expect(val(normalizeHazardCategory(raw))).toBe("機械夾捲 / 切割");
    }
  });

  it("全形括號與半形括號都對得上", () => {
    expect(val(normalizeHazardCategory("物体打击（夹伤）"))).toBe("物體飛落 / 打擊");
    expect(val(normalizeHazardCategory("物体打击(夹伤)"))).toBe("物體飛落 / 打擊");
  });

  it("墜落與跌倒是不同類別，不可混為一談", () => {
    expect(val(normalizeHazardCategory("墜落"))).toBe("墜落 / 滾落");
    expect(val(normalizeHazardCategory("跌落"))).toBe("墜落 / 滾落");
    expect(val(normalizeHazardCategory("跌倒"))).toBe("人員跌倒");
  });

  it("交通事故與車輛側翻同一類", () => {
    expect(val(normalizeHazardCategory("交通事故"))).toBe("交通事故");
    expect(val(normalizeHazardCategory("车辆侧翻"))).toBe("交通事故");
  });

  /** 這幾個填的是傷勢不是致害原因，對不到任何一種原因類別 */
  it("傷勢描述歸為其他", () => {
    for (const raw of ["擦伤", "划伤", "扭傷"]) {
      expect(val(normalizeHazardCategory(raw))).toBe("其他");
    }
  });

  it("等級的寫法不會被誤認成類別", () => {
    // 對照表填錯時最容易發生的事，這道防線要在
    expect(normalizeHazardCategory("高").status).toBe("unknown");
    expect(normalizeHazardCategory("低").status).toBe("unknown");
  });
});

describe("collectUnknown", () => {
  it("收集所有未知寫法供預覽頁列出，並去除重複", () => {
    const results = [
      normalizeHazardLevel("低风险"),
      normalizeHazardLevel("超高風險"),
      normalizeHazardLevel("超高風險"),
      normalizeHazardLevel("莫名其妙"),
    ];
    expect(collectUnknown(results)).toEqual(["莫名其妙", "超高風險"]);
  });

  it("沒有未知值時回傳空陣列", () => {
    expect(collectUnknown([normalizeHazardLevel("低风险")])).toEqual([]);
  });
});
