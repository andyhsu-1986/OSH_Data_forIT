/**
 * 整改層級（A／B／C／D）的判讀規則。
 *
 * 這裡只處理「純文字」——輸入是矯正措施（與選用之預防措施）的原始字串，不碰資料庫，
 * 所以每條規則都能單獨測試，也可隨時對全庫歷史資料重新計算。
 *
 * 分級定義沿用職安室 2026 年 7 月簡報「整改內核」的四級：
 *   A 表面結案 ── 宣導、提醒、張貼告示、教育訓練、清理、恢復原狀、或仍在計畫／請購尚未完工
 *   B 管理補強 ── 補強程序、增加點檢、補簽核、稽核、監督
 *   C 控制升級 ── 硬式隔離、防護裝置新增、作業票／氣體檢測管制、上鎖閉鎖、危害源隔離
 *   D 源頭治理 ── 消除危害、替代工法、製程改造、連鎖聯動、防呆、動線重整
 *
 * 「整改含金量」＝ (C + D) ÷ 總件數，是跨廠比較用的指標。
 *
 * 規則校準基準：實際拆解 2026 年全集團 7,338 筆（台灣 1,683 + 大陸 5,525）真實週報缺失，
 * 涵蓋繁簡雙寫法、分句未落地語態過濾、局部恢復前綴防誤殺與水泥廠高頻設備詞庫。
 */

/** 四個整改層級。排序有意義：D > C > B > A，一段話同時命中多級時取最高 */
export type ImprovementLevel = "A" | "B" | "C" | "D";

const LEVEL_RANK: Record<ImprovementLevel, number> = { A: 0, B: 1, C: 2, D: 3 };

export interface ImprovementClassification {
  level: ImprovementLevel;
  /**
   * 回覆是否寫得夠具體。
   *
   * **這個旗標不影響 level**（依職安室決定，寫不清楚的一律保守歸 A），
   * 但會單獨統計「回覆具體率」，並在高風險結案品質卡控時作為佐證依據。
   */
  specific: boolean;
  /** 命中的規則名稱，供人工覆核與除錯，null 代表沒有命中任何升級規則 */
  matched: string | null;
  /** 整段矯正措施皆偏向「建議／評估／預計／提報計畫／請購／安排中」等尚未落地語態 */
  plannedOnly: boolean;
}

/** 比對前的正規化：去空白、全形括號轉半形、簡繁雙寫法皆列進規則 */
function normalize(raw: string): string {
  return (raw ?? "")
    .replace(/\s+/g, "")
    .replace(/[（]/g, "(")
    .replace(/[）]/g, ")")
    .trim();
}

/**
 * ⚠️ 業務與情境名詞排除表。
 *
 * 這些詞含有分級關鍵字，但在水泥廠語境裡是「原料／既有設施／作業背景」名詞，不是改善動作：
 * - 「替代燃料／替代原料」是水泥窯原料名稱，不是「替代工法」。
 * - 「自動化倉庫／自動門」是既有設施名稱，不是新導入自動化控制。
 * - 「技改後／線路改造作業完工」是事發背景描述，不是為此缺失施作的工程改造。
 */
const CONTEXT_NOUNS =
  /替代燃料|替代原料|自動化倉庫|自动化仓库|自動門|自动门|(?:線路|线路)?改造(?:作業|作业|後|后|時|时)|技改(?:後|后|時|时|完成後|完成后)|(?:巡檢|巡检)(?:人員|人员|工|員|员)/g;

/**
 * ⚠️ 工程動作詞（用於要求「動作 ＋ 關鍵詞」同時成立的 D 級規則）。
 */
const ENGINEERING_ACTION =
  /安裝|安装|增設|增设|加裝|加装|加設|加设|導入|导入|實現|实现|改為|改为|新增|增加|設置|设置|建置|架設|架设|裝設|装设|配設|配设/;

/**
 * D 級規則。`requires` 存在時，必須與 `re` 同時成立才算命中。
 */
const D_RULES: { name: string; re: RegExp; requires?: RegExp }[] = [
  { name: "連鎖/聯鎖裝置", re: /連鎖|连锁|聯鎖|联锁|互鎖|互锁/, requires: ENGINEERING_ACTION },
  { name: "防呆", re: /防呆|防錯|防错|防誤操作|防误操作/ },
  { name: "本質安全", re: /本質安全|本质安全|根本解決|根本解决|根治/ },
  {
    name: "自動化/遠端化",
    re: /自動(滅火|控制|噴淋|停機|偵測|感應)|自动(灭火|控制|喷淋|停机|侦测|感应)|遠程|远程|遠端|远端|機械化|机械化|聯動|联动/,
    requires: ENGINEERING_ACTION,
  },
  {
    name: "替代工法/製程改造",
    re: /替代(工法|製程|工艺|工藝|方式)|工藝改造|工艺改造|製程改造|技改|改造|工法變更|工法变更/,
  },
  {
    name: "動線重整",
    re: /(動線|动线)(重整|重新規劃|重新规划|調整|调整|變更|变更)|(重新規劃|重新规划|調整|调整|變更|变更)(動線|动线)|人車分流|人车分流|路線變更|路线变更/,
  },
  // 「設計審核」是程序把關（B），只有實際變更設計才是 D
  { name: "設計變更", re: /設計變更|设计变更|重新設計|重新设计|設計圖變更|设计图变更/ },
];

/**
 * C 級實體防護：必須「新增類動作 ＋ 防護裝置對象」同時在同一個短子句成立，
 * 且該短子句不得含恢復原狀前綴（修復／重新安裝／回裝／恢復歸 A）。
 */
const ADD_ACTION =
  /增設|增设|加裝|加装|加設|加设|安裝|安装|新增|增加|設置|设置|架設|架设|裝設|装设|劃定|划定|拉設|拉设|實施|实施|配設|配设|補上|补上|補設|补设/;

/**
 * ⚠️ 局部恢復類前綴：排除「重新規劃／重新設計」，避免把真正的重新規劃設置誤殺成恢復原狀。
 */
const LOCAL_RESTORE_PREFIX = /重新(?!規劃|规划|設計|设计)|恢復|恢复|復原|复原|重置|回裝|回装|歸位|归位/;

/**
 * 實體防護／安全裝置對象詞（精準排除「防滑舌片」維修件、「限位標示／防撞標示」純告示牌）。
 */
const GUARD_OBJECT =
  /護欄|护栏|欄杆|栏杆|圍欄|围栏|圍籬|围篱|防護罩|防护罩|防護網|防护网|護網|护网|防墜網|防坠网|安全網|安全网|護蓋|护盖|蓋板|盖板|護套|护套|防護門|防护门|防護棚|防护棚|防護架|防护架|防溢堤|圍堰|围堰|防傾倒|防倾倒|防回火|阻火器|卸壓閥|卸压阀|防爆膜|防塵裝置|防尘装置|安全光柵|安全光栅|拉繩開關|拉绳开关|拉繩鎖扣|拉绳锁扣|聲光報警|声光报警|報警器|报警器|聲光提醒|声光提醒|防撞(條|条|柱|護欄|护栏|泡棉|護條|护条|裝置|装置|緩衝|缓冲|桿|杆|墩)|限位(開關|开关|桿|杆|信號|信号|器)|防滑(措施|條|条|墊|垫|板|踏板)|止滑(條|条|墊|垫|板)/;

const C_RULES: { name: string; re: RegExp }[] = [
  { name: "危害源隔離", re: /隔離|隔离|阻隔|人車隔離|人车隔离|物理隔離|物理隔离/ },
  { name: "上鎖/掛牌管制", re: /上鎖|上锁|掛牌|挂牌|閉鎖|闭锁|鎖定管理|锁定管理|停電掛牌|停电挂牌/ },
  { name: "孔洞封堵", re: /封堵|封閉|封闭|封孔|滿焊|满焊|補實|补实/ },
  { name: "警戒區劃設", re: /警戒(區|区|線|线|帶|带)|禁止進入區|禁止进入区|管制區|管制区/ },
  {
    name: "作業管制",
    re: /限制進出|限制进出|人臉管制|人脸管制|分級管制|分级管制|作業許可|作业许可|辦理作業票|办理作业票|危險作業票|危险作业票|動火票|动火票|動火管制|动火管制|氣體檢測|气体检测|氣體偵測|气体侦测/,
  },
  { name: "電氣安全防護", re: /接地|漏電斷路|漏电断路|急停|緊急停止|紧急停止|絕緣護套|绝缘护套|雙重絕緣|双重绝缘/ },
  { name: "墜落防護設施", re: /防墜器|防坠器|生命線|生命线|安全母索|背負式安全帶|背负式安全带/ },
];

/**
 * B 管理補強 ── 制度、程序、查核頻率的強化（不含單純教育宣導）。
 */
const B_RULES: { name: string; re: RegExp }[] = [
  { name: "程序/辦法修訂", re: /規範|规范|制度|程序|管理辦法|管理办法|作業標準|作业标准|SOP|修訂|修订|完善|訂定|订定|制定/ },
  { name: "點檢/巡檢強化", re: /點檢|点检|巡檢|巡检|檢查表|检查表|排查表|自主檢查|自主检查/ },
  { name: "稽核/考核", re: /稽核|考核|督導|督导|監督|监督|列入考核|納入考核|纳入考核/ },
  { name: "簽核/審批", re: /簽核|签核|審批|审批|會簽|会签|核准流程/ },
  { name: "應變預案/演練", re: /應急預案|应急预案|緊急應變|紧急应变|演練|演练|預案|预案/ },
  { name: "台帳/紀錄管理", re: /台帳|台账|建檔|建档|記錄表|记录表|列管/ },
];

/**
 * ⚠️ 未落地／規劃／建議／請購語態偵測（分句判斷）。
 *
 * 實測多起「建议对平台重新设计」「提报8月计划请购加装」「安排皮带护网设置」等尚未完工的描述，
 * 若不先過濾，會直接灌水成 C/D 級並繞過高風險結案卡控。
 * 採分句判定：若同一段另有「暫時應對措施：出入口已上鎖」等已落實句子，仍會正常計入該已落實子句。
 */
const PLANNED_LEAD =
  /^(建議|建议|擬|拟|預計|预计|計畫|计划|計劃|評估|评估|考慮|考虑|待|尚未|還未|还未|暫未|暂未|準備|准备|研討|研讨|後續|后续|安排(?!人員已|人员已))/;

const PLANNED_BODY =
  /(擬於|拟于|預計於|预计于|預計\d|预计\d|計畫申報|计划申报|提報.{0,8}(計畫|计划|請購|请购)|提报.{0,8}(计划|请购)|請購.{0,8}(後|后|回來|回来|中|使用|更換|更换|安裝|安装|配設|配设)|请购.{0,8}(后|回来|中|使用|更换|安装|配设)|待.{0,12}(完成後|完成后|施工|安裝|安装|發包|发包|請購|请购|採購|采购|改善|整改|處理|处理|維修|维修)|安排中|申請中|申请中|尚待|尚未安裝|尚未安装|尚未完成|暫未完成|暂未完成|未完成前)/;

const NON_COMPLETION_YI = /已提報|已提报|已提出|已申請|已申请|已反映|已反應|已通知|已安排/g;

const COMPLETED_OVERRIDE =
  /(已完成|已安裝完成|已安装完成|已落實|已落实|已實施|已实施|已啟用|已启用|已投用|已於\d|已于\d|已修正|已增設|已增设|已加裝|已加装|已上鎖|已上锁|現場已|现场已)/;

function isPlannedClause(clause: string): boolean {
  if (!clause) return false;
  const stripped = clause.replace(NON_COMPLETION_YI, "");
  if (PLANNED_BODY.test(clause) && !COMPLETED_OVERRIDE.test(stripped)) return true;
  if (PLANNED_LEAD.test(clause) && !COMPLETED_OVERRIDE.test(stripped)) return true;
  return false;
}

/**
 * 預防措施（preventiveAction）多數為例行宣導／規範要求（「定期每日巡查」「需設置…」），
 * 併計時必須排除此類規範性語句，僅採認具體已施作的 C/D 級實體控制。
 */
const NORMATIVE_PREVENTIVE =
  /(需|應|应|要|須|须|不可|不得|嚴禁|严禁|禁止|避免|注意|提醒|宣導|宣导|巡查|巡檢|巡检|監督|监督|考核|按照|依據|依据|強化|强化|驗收項|验收项|如有|再次|今後|今后|爾後|尔后|往後|往后|後續|后续|作業前|作业前|作業後|作业后|使用完|每次|定期|每日|每周|每週|每月|確認|确认|保持)/;

/**
 * 「回覆不具體」判斷：涵蓋空泛動賓語與常見表面推託語（如「已派員改善完畢」「現場立即改善」「告知負責人要求改善」）。
 */
const VAGUE_EXACT =
  /^(已)?(派員|派员|現場|现场|當下|当下|立即|及時|及时|盡快|尽快|儘快|持續|持续|定期|加強|加强|進行|进行|安排|要求|通知|告知|責成|责成|督促|提醒|重新|儘速|尽速|環境|环境){0,4}(廠商|厂商|人員|人员|該單位|该单位|單位|单位|負責人|负责人|監工|监工|機修|机修|相關人員|相关人员)?(協助|协助|進行|进行|立即|盡快|尽快|重新|已|要求|督促|提醒|並|并|及)?(更換新?|更换新?|更新|汰換|汰换|修復|修复|維修|维修|處理|处理|改善|整改|清理|清除|整理|整頓|整顿|恢復|恢复|固定|檢查|检查|改正|矯正|矫正|宣導|宣导|教育|培訓|培训|批評教育|批评教育|落實|落实|張貼|张贴|完成|完畢|完毕|知悉|留意|注意){1,4}[。.]*$/;

const VAGUE_PASSOFF =
  /^(發現當下|发现当下)?(已)?(立即)?(反應|反映|通知|告知|要求|督促|提醒|宣導|宣导|請|请).{0,16}(協助|协助|要求|督促|立即|盡快|尽快)?(改善|整改|處理|处理|修正|落實|落实|完成|完畢|完毕|留意|注意|知悉|該廠商|该厂商)[。.]*$/;

/**
 * 具體對象詞庫（含台灣與大陸水泥廠高頻設備、工具與現場危害物，刻意不含空泛的「現場／廠商／人員」）。
 */
const CONCRETE_OBJECT =
  /設備|设备|機台|机台|開關|开关|閥|阀|管路|線路|线路|電纜|电缆|軸承|轴承|皮帶|皮带|馬達|马达|欄杆|栏杆|護欄|护栏|防護|防护|蓋板|盖板|坑蓋|坑盖|標示|标识|標誌|标志|警示|告示|滅火器|灭火器|燈|灯|梯|平台|通道|孔洞|樓梯|楼梯|吊|索|鋼|钢|車|车|門|门|窗|管|槽|倉|仓|塔|窯|窑|雜物|杂物|積料|积料|積灰|积灰|浮石|粉塵|粉尘|油污|廢棄物|废弃物|積水|积水|淤泥|配電|配电|電箱|电箱|腳手架|脚手架|鷹架|鹰架|施工架|踏板|踏網|踏网|收塵|收尘|集塵|集尘|氣瓶|气瓶|鋼瓶|钢瓶|焊機|焊机|電焊|电焊|安全帶|安全带|安全帽|壓力表|压力表|消火栓|消防栓|消防|水帶|水带|噴淋|喷淋|砂輪|砂轮|溜槽|溜管|斗提|提升機|提升机|破碎|包裝|包装|空壓|空压|變壓器|变压器|水泵|風機|风机|滾輪|滚轮|齒輪|齿轮|鏈條|链条|拉繩|拉绳|限位|報警|报警|電池|电池|棧板|栈板|油桶|舌片|鋼筋|钢筋|彩瓦|鐵絲|铁丝|鎖頭|锁头|木板|角錐|角锥/;

function isSpecific(text: string): boolean {
  if (text.length < 4) return false;
  if (VAGUE_EXACT.test(text)) return false;
  if (!CONCRETE_OBJECT.test(text) && VAGUE_PASSOFF.test(text)) return false;
  return text.length >= 20 || CONCRETE_OBJECT.test(text);
}

interface ClauseScoringResult {
  level: ImprovementLevel;
  matched: string | null;
  plannedOnly: boolean;
}

function scoreClauses(clauses: string[]): ClauseScoringResult {
  let bestLevel: ImprovementLevel = "A";
  let bestMatched: string | null = null;
  let plannedCount = 0;
  let evaluatedCount = 0;

  for (const rawClause of clauses) {
    const clause = rawClause.replace(CONTEXT_NOUNS, "");
    if (!clause) continue;
    evaluatedCount++;

    if (isPlannedClause(clause)) {
      plannedCount++;
      continue;
    }

    let cLevel: ImprovementLevel = "A";
    let cMatched: string | null = null;

    for (const rule of D_RULES) {
      if (!rule.re.test(clause)) continue;
      if (rule.requires && !rule.requires.test(clause)) continue;
      cLevel = "D";
      cMatched = rule.name;
      break;
    }

    // 實體防護設施採短子句切分（逗號／頓號／並／并），避免前後不同動作跨段誤湊
    if (cLevel === "A") {
      const subClauses = clause.split(/[，,、]+|並|并/).filter(Boolean);
      for (const sub of subClauses) {
        if (isPlannedClause(sub)) continue;
        if (ADD_ACTION.test(sub) && GUARD_OBJECT.test(sub) && !LOCAL_RESTORE_PREFIX.test(sub)) {
          cLevel = "C";
          cMatched = "新增防護設施";
          break;
        }
      }
    }

    if (cLevel === "A") {
      for (const rule of C_RULES) {
        if (rule.re.test(clause)) {
          cLevel = "C";
          cMatched = rule.name;
          break;
        }
      }
    }

    if (cLevel === "A") {
      for (const rule of B_RULES) {
        if (rule.re.test(clause)) {
          cLevel = "B";
          cMatched = rule.name;
          break;
        }
      }
    }

    if (LEVEL_RANK[cLevel] > LEVEL_RANK[bestLevel]) {
      bestLevel = cLevel;
      bestMatched = cMatched;
    }
  }

  return {
    level: bestLevel,
    matched: bestMatched,
    plannedOnly: evaluatedCount > 0 && plannedCount === evaluatedCount,
  };
}

/**
 * 判讀一筆缺失改善的整改層級。
 *
 * - 主體判讀 `raw`（矯正措施），同時支援選用之 `preventiveAction`（預防措施）：
 *   僅當矯正措施本身非「純規劃未完工」且判為 A/B 時，檢視預防措施中**非規範性、非計畫性**
 *   之已落實 C/D 工程控制，避免認真區分止血與治本的廠區被冤枉判低，同時防範例行巡查灌水。
 */
export function classifyImprovementLevel(
  raw: string,
  preventiveAction?: string | null
): ImprovementClassification {
  const full = normalize(raw);
  const fullClean = full.replace(CONTEXT_NOUNS, "");
  const specific = isSpecific(fullClean);

  if (!fullClean) {
    return { level: "A", specific: false, matched: null, plannedOnly: false };
  }

  const clauses = full.split(/[。；;\n]+/).filter(Boolean);
  const primary = scoreClauses(clauses);

  const prevNorm = normalize(preventiveAction ?? "");
  if (
    prevNorm &&
    prevNorm !== full &&
    !primary.plannedOnly &&
    (primary.level === "A" || primary.level === "B")
  ) {
    const prevClauses = prevNorm
      .split(/[。；;\n]+/)
      .filter((c) => c && !NORMATIVE_PREVENTIVE.test(c) && !isPlannedClause(c));

    if (prevClauses.length > 0) {
      const prevScore = scoreClauses(prevClauses);
      if (prevScore.level === "C" || prevScore.level === "D") {
        return {
          level: prevScore.level,
          specific,
          matched: `預防措施：${prevScore.matched}`,
          plannedOnly: false,
        };
      }
    }
  }

  return {
    level: primary.level,
    specific,
    matched: primary.matched,
    plannedOnly: primary.plannedOnly,
  };
}

/**
 * 整改含金量 ＝ (C + D) ÷ 總件數，回傳 0–100 的百分比。
 * 沒有資料時回 null，不可回 0。
 */
export function goldRatio(levels: ImprovementLevel[]): number | null {
  if (levels.length === 0) return null;
  const high = levels.filter((l) => l === "C" || l === "D").length;
  return Math.round((high / levels.length) * 1000) / 10;
}

/** 象限圖最低樣本數（低於此件數僅淡化顯示，不參與標竿排名） */
export const QUADRANT_MIN_SAMPLE = 50;

/** 回覆具體率，沒資料時回 null */
export function specificRatio(items: { specific: boolean }[]): number | null {
  if (items.length === 0) return null;
  const n = items.filter((i) => i.specific).length;
  return Math.round((n / items.length) * 1000) / 10;
}
