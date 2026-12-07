import { describe, it, expect } from "vitest";
import {
  classifyImprovementLevel,
  goldRatio,
  specificRatio,
  type ImprovementLevel,
} from "./improvementLevel";

/**
 * 測試字串**全部取自 2026 年各廠週報的真實矯正措施原文**，
 * 不自行編造 —— 自己想的句子會剛好符合自己寫的規則，測不出東西。
 */

const level = (s: string): ImprovementLevel => classifyImprovementLevel(s).level;

describe("D 源頭治理", () => {
  it("連鎖裝置", () => {
    expect(
      level("更换AI摄像头，增加温度监测及报警，与消防炮连锁，实现自动灭火功能")
    ).toBe("D");
  });

  it("工程自動化取代人到現場", () => {
    expect(level("在上料仓上方安装自动灭火系统")).toBe("D");
    expect(level("梳理替代燃料区域消控设备信号传输，连入中控实现远程手动功能。")).toBe("D");
  });

  it("製程改造", () => {
    expect(level("热盘炉改造的同时，同步考虑安装下料管道防回火装置")).toBe("D");
  });
});

describe("⚠️「替代燃料」是業務名詞，不是替代工法", () => {
  it("含替代燃料的位置描述不可判為 D", () => {
    const s = "按杭州要求替代燃料防回火管理要求，将沙漏移至替代燃料下料溜管上。";
    expect(level(s)).not.toBe("D");
  });

  it("真正的替代工法仍然是 D", () => {
    expect(level("改以替代工法施作，避免人員進入侷限空間")).toBe("D");
  });

  it("場景名詞「技改後／線路改造作業」不可誤判為 D", () => {
    expect(level("现场技改后停用电缆线及时拆卸回收")).toBe("A");
    expect(level("所有电气箱检修、线路改造作业完工增加防护配件复位验收项")).not.toBe("D");
  });
});

describe("⚠️ 關鍵詞當位置名詞用時不算改善", () => {
  it("「作業動線」是地點，不是動線重整", () => {
    expect(level("將物料移至牆邊不妨礙動線")).toBe("A");
    expect(level("已加強宣導，現場先將犬隻帶離作業動線")).toBe("A");
    expect(level("伸縮梯已移除，並保持機械設備操作動線暢通。")).toBe("A");
  });

  it("要求維持現狀不算新增自動化", () => {
    expect(level("要求灭火系统处于自动控制状态")).not.toBe("D");
    expect(level("对公司所有设备的启动声光报警连锁情况进行梳理，延时应不少于30s")).not.toBe("D");
  });

  it("設計審核是程序把關，不是設計變更", () => {
    expect(level("爾後如類似此案將請廠商事先提供設計圖審核通過使得進行")).not.toBe("D");
  });
});

describe("C 控制升級", () => {
  it("新增防護設施（新增類動作 ＋ 防護對象）", () => {
    expect(level("1F~4F鋼構南北兩側樓梯增設欄杆，並將封阻移除，現場作業人員已可以使用")).toBe("C");
    expect(level("電扇外網加裝細網（防護網罩）完全包覆，確認手指無法伸入")).toBe("C");
    expect(level("骨材輸送帶尾輪加裝活動式護圍欄桿。")).toBe("C");
  });

  it("危害源隔離", () => {
    expect(level("在上料区域设置人车隔离措施")).toBe("C");
  });

  it("上鎖管制", () => {
    expect(level("上锁管理")).toBe("C");
  });

  it("孔洞封堵", () => {
    expect(level("逐一对各处孔洞进行封堵及楼板进行满焊")).toBe("C");
  });

  it("警戒區劃設", () => {
    expect(
      level("划定库顶下方警戒区域，作业人员必须佩戴安全带、安全帽、防滑鞋")
    ).toBe("C");
  });

  it("大陸高頻作業管制（作業票／氣體檢測）與電箱閉鎖", () => {
    expect(level("立即停止作业，并要求办理作业票及气体检测合格后方可作业。")).toBe("C");
    expect(level("4号磨电气箱及时闭锁")).toBe("C");
  });

  it("水泥廠高頻實體防護裝置（防墜網／防回火／防溢堤／聲光報警／限位／防傾倒／防撞條）", () => {
    expect(level("加装声光报警器")).toBe("C");
    expect(level("立即裝設防回火裝置")).toBe("C");
    expect(level("内架部分每层设置防坠网")).toBe("C");
    expect(level("扶正气瓶，加装防倾倒支架固定")).toBe("C");
    expect(level("中控增加收尘器卸料口气动闸板阀开关限位信号")).toBe("C");
    expect(level("設置警示標示、設置防撞條")).toBe("C");
    expect(level("增加防滑措施")).toBe("C");
  });

  it("局部恢復前綴不誤殺同段其他新增防護子句", () => {
    expect(level("重新移動電器開關，重新規劃設置防溢堤，滅火器移回掛勾處")).toBe("C");
  });

  it("高頻裝置的維修／更換／純標示與跨段誤湊不可灌水成 C", () => {
    expect(level("检查恢复声光报警器")).toBe("A");
    expect(level("查明原因，修复报警器")).toBe("A");
    expect(level("更换拉绳线")).toBe("A");
    expect(level("更換防滑舌片")).toBe("A");
    expect(level("设置限位标识")).toBe("A");
    expect(level("已增設防撞指示標示，提醒作業及巡檢人員注意通行高度。")).toBe("A");
    expect(level("經告知後，將蓋板蓋上並補上局限空間警語")).toBe("A");
  });
});

describe("⚠️ 尚未落地的規劃／建議／請購語態不計為已完成之 C/D", () => {
  it("整段僅為建議、評估、計畫、請購或安排中時保守歸 A 並標記 plannedOnly", () => {
    const cases = [
      "建议对平台进行重新设计，避免人员作业时意外跌落风险。",
      "評估以替代工法施作，避免人員進入侷限空間",
      "电气已提报8月计划，请购检修电源箱加装使用",
      "安排皮帶護網設置",
      "建议加装生命线，确保人员在作业过程中系挂安全带",
      "待阶梯炉技改完成后，完善替代燃料下料口防回火设备与消防水连锁",
    ];
    for (const s of cases) {
      const r = classifyImprovementLevel(s);
      expect(r.level).toBe("A");
      expect(r.plannedOnly).toBe(true);
    }
  });

  it("部分規劃＋部分已落實時，依實際落實子句判級且不標 plannedOnly", () => {
    const r = classifyImprovementLevel(
      "預計安排現場維修人員處理，安裝欄杆圈圍。 暫時應對措施: 出入口上鎖，並於門外張貼禁止入內。"
    );
    expect(r.level).toBe("C");
    expect(r.plannedOnly).toBe(false);
  });
});

describe("預防措施（preventiveAction）嚴格併計規則", () => {
  it("預防措施含具體已實施之 C/D 工程控制時可合理反映層級", () => {
    const r1 = classifyImprovementLevel("派員清理並檢附每月檢點表", "設置防塵裝置");
    expect(r1.level).toBe("C");
    expect(r1.matched).toContain("預防措施");

    const r2 = classifyImprovementLevel("禁止人員進入", "增設防護網，防止人員進入及接觸");
    expect(r2.level).toBe("C");

    const r3 = classifyImprovementLevel("减少石灰石喷水量，漏料清理", "板喂机下料口改造，漏料及时清理");
    expect(r3.level).toBe("D");
  });

  it("例行巡查、宣導規範或待後續計畫之預防措施絕不灌水", () => {
    expect(classifyImprovementLevel("清理积料", "定期每日巡查").level).toBe("A");
    expect(classifyImprovementLevel("裝置臨時性標語", "待後續製作永久性告示牌安裝").level).toBe("A");
    expect(
      classifyImprovementLevel("請承攬商立即改善", "高處動火作業，需移除下方可燃物或設置防火毯").level
    ).toBe("A");
    // 矯正措施本身僅為建議時，不由預防措施越級
    const r = classifyImprovementLevel("建议增设楼梯", "增设踏步或改造平台高度");
    expect(r.level).toBe("A");
    expect(r.plannedOnly).toBe(true);
  });
});

describe("⚠️「汰換」是零件維護，不是源頭治理", () => {
  it("汰換磨損零件歸 A", () => {
    // 高雄廠 27 筆裡有 8 筆是這種寫法，誤判成 D 會讓該廠含金量從個位數暴增到 37%
    expect(level("已重新汰換軸承及齒輪")).toBe("A");
    expect(level("已重新汰換滾輪")).toBe("A");
    expect(level("已更新汰換流量計")).toBe("A");
    expect(level("已汰換處理")).toBe("A");
  });
});

describe("⚠️ 同樣是護欄，動作決定層級", () => {
  it("恢復原狀不算控制升級（依職安室決定歸 A）", () => {
    expect(level("拆除旧标识；纠正防护栏")).toBe("A");
    expect(level("对围栏底座进行加固")).toBe("A");
    expect(level("恢复盖板")).toBe("A");
    expect(level("恢复防护网")).toBe("A");
  });

  it("新增才算控制升級", () => {
    expect(level("增加防护网")).toBe("C");
    expect(level("增設欄杆")).toBe("C");
  });
});

describe("B 管理補強", () => {
  it("程序與紀錄表修訂", () => {
    expect(
      level("修订完善消火栓箱检查记录表，补充「水带接头密封」「水量／供水压力」等检查项")
    ).toBe("B");
  });

  it("列入考核", () => {
    expect(
      level("针对公司列管的隐患整改项目，逾期未完成的应纳入部门履职考核")
    ).toBe("B");
  });

  it("應急預案與演練", () => {
    expect(level("制定特种设备应急演练计划，并按照计划组织人员开展演练。")).toBe("B");
  });
});

describe("A 表面結案", () => {
  it("清理類", () => {
    expect(level("清理积料")).toBe("A");
    expect(level("及时清理")).toBe("A");
    expect(level("清理现场杂物")).toBe("A");
  });

  it("恢復原狀類", () => {
    expect(level("焊接恢复")).toBe("A");
    expect(level("重新固定")).toBe("A");
    expect(level("立即修复")).toBe("A");
  });

  it("宣導與教育訓練", () => {
    expect(level("批评教育立即改正")).toBe("A");
    expect(level("已對廠商加強宣導，廠商已知悉，後續請監工加強留意")).toBe("A");
  });

  it("更換耗材與標示", () => {
    expect(level("更换灭火器")).toBe("A");
    expect(level("更换损坏标识牌")).toBe("A");
  });
});

describe("一段話同時命中多級時取最高層級", () => {
  it("宣導 ＋ 增設護欄 → C", () => {
    expect(level("加強宣導並增設防護欄杆")).toBe("C");
  });

  it("清理 ＋ 連鎖 → D", () => {
    expect(level("积料清理，清扫器调整更换，下料口技改。")).toBe("D");
  });
});

describe("回覆是否具體（不影響分級，單獨統計）", () => {
  it("空泛回覆與表面推託語標為不具體", () => {
    for (const s of [
      "定期检查整改及时处理",
      "进行更换",
      "立即改善",
      "修复",
      "进行清理。",
      "已派員改善完畢",
      "現場立即改善",
      "已加強宣導",
      "告知該單位負責人要求改善",
      "已宣导及要求该厂商",
      "安排維修修復",
      "環境整理整頓",
      "發現當下已立即反應，安排廠商協助改善",
    ]) {
      expect(classifyImprovementLevel(s).specific).toBe(false);
    }
  });

  it("寫出具體設備對象就算具體（含水泥廠高頻設備與大陸簡體用詞）", () => {
    for (const s of [
      "更换灭火器",
      "清理现场杂物",
      "切换水泵更换压力表",
      "調整砂輪與保護裝置間隙",
      "派員移除施工架上物料",
      "更換防滑舌片",
      "石粉磨(久允)立即要求勾掛安全帶",
      "現場人員將坑蓋立即恢復",
      "告知該單位負責人要求車輛檢驗",
    ]) {
      expect(classifyImprovementLevel(s).specific).toBe(true);
    }
  });

  it("空字串不具體且歸 A", () => {
    const r = classifyImprovementLevel("");
    expect(r.level).toBe("A");
    expect(r.specific).toBe(false);
    expect(r.matched).toBeNull();
  });
});

describe("含金量與具體率", () => {
  it("(C+D) ÷ 總件數", () => {
    expect(goldRatio(["A", "A", "C", "D"])).toBe(50);
    expect(goldRatio(["A", "A", "A", "B"])).toBe(0);
  });

  it("沒有資料時回 null，不可回 0", () => {
    expect(goldRatio([])).toBeNull();
    expect(specificRatio([])).toBeNull();
  });

  it("具體率", () => {
    expect(specificRatio([{ specific: true }, { specific: false }])).toBe(50);
  });
});
