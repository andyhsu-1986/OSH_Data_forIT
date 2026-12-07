/**
 * 台灣廠區 → 所在鄉鎮市區，用來對應中央氣象署的熱傷害預報。
 *
 * 只有台灣區的 29 個廠有。大陸區 14 廠不在氣象署涵蓋範圍，
 * 查不到時一律回傳 null，畫面直接不顯示熱危害區塊 ——
 * 不可退而顯示別的地點的天氣。
 */

export interface PlantLocation {
  county: string;
  town: string;
}

/**
 * 縣市名稱以氣象署 API 的寫法為準（用「臺」不是「台」）。
 * 比對時一律先用 normaliseAdmin() 正規化，避免這個字害整個廠對不到。
 */
export const PLANT_LOCATIONS: Record<string, PlantLocation> = {
  "和平水泥廠":     { county: "花蓮縣", town: "秀林鄉" },
  "蘇澳水泥廠":     { county: "宜蘭縣", town: "蘇澳鎮" },
  "花蓮水泥廠":     { county: "花蓮縣", town: "花蓮市" },
  "台北水泥製品廠": { county: "臺北市", town: "南港區" },
  "土城分廠":       { county: "新北市", town: "土城區" },
  "龜山分廠":       { county: "桃園市", town: "龜山區" },
  "桃園分廠":       { county: "桃園市", town: "桃園區" },
  "桃園二廠":       { county: "桃園市", town: "蘆竹區" },
  "中壢分廠":       { county: "桃園市", town: "中壢區" },
  "中壢二廠":       { county: "桃園市", town: "平鎮區" },
  "八德分廠":       { county: "桃園市", town: "八德區" },
  "花蓮分廠":       { county: "花蓮縣", town: "吉安鄉" },
  "宜蘭分廠":       { county: "宜蘭縣", town: "冬山鄉" },
  "新竹分廠":       { county: "新竹縣", town: "竹東鎮" },
  "台中水泥製品廠": { county: "臺中市", town: "西屯區" },
  "大肚分廠":       { county: "臺中市", town: "大肚區" },
  "草屯分廠":       { county: "南投縣", town: "草屯鎮" },
  "神岡分廠":       { county: "臺中市", town: "神岡區" },
  "台中發貨站":     { county: "臺中市", town: "梧棲區" },
  "烏日分廠":       { county: "臺中市", town: "烏日區" },
  "高雄水泥製品廠": { county: "高雄市", town: "鼓山區" },
  "楠梓分廠":       { county: "高雄市", town: "楠梓區" },
  "小港分廠":       { county: "高雄市", town: "小港區" },
  "路竹分廠":       { county: "高雄市", town: "路竹區" },
  "嘉義分廠":       { county: "嘉義縣", town: "水上鄉" },
  "台南分廠":       { county: "臺南市", town: "永康區" },
  "安平分廠":       { county: "臺南市", town: "南區" },
  "善化分廠":       { county: "臺南市", town: "善化區" },
  "高雄發貨站":     { county: "高雄市", town: "小港區" },
};

/**
 * 行政區名稱正規化。
 *
 * 氣象署用「臺北市」，公司內部與 plants.json 多寫「台北市」。
 * 這一個字的差異會讓整個廠對不到資料，而且不會有任何錯誤訊息 ——
 * 只會安靜地不顯示，所以一律先過這裡。
 */
export function normaliseAdmin(name: string): string {
  return name.replace(/\s+/g, "").replace(/台/g, "臺");
}

/** 查廠區所在地；非台灣區或未設定者回傳 null（使用 Object.hasOwn 避免原型屬性查找異常） */
export function locationOf(plantId: string): PlantLocation | null {
  return Object.hasOwn(PLANT_LOCATIONS, plantId) ? PLANT_LOCATIONS[plantId] : null;
}

/** 這個廠有沒有熱危害資訊可看 */
export function hasHeatData(plantId: string): boolean {
  return Object.hasOwn(PLANT_LOCATIONS, plantId);
}
