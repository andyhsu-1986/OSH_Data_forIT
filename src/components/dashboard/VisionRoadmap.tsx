"use client";

import React from "react";
import { Icon, type IconName } from "@/components/ui/Icon";

/**
 * AI 影像辨識的規劃說明分頁。
 *
 * **這一頁刻意不放任何示警資料，連示意用的假資料也不放。**
 * 畫面上若出現「和平廠 3號門 14:32 未配戴安全帽」，看的人會以為系統已在運作；
 * 事後發現是假的，整套系統的可信度都會被連累。
 * 這裡只說明「將接什麼、怎麼接、為什麼這樣接」，狀態一律標示為尚未接通。
 */

/** 預定導入的廠區。其餘 41 廠不在此範圍 */
const PILOT_PLANTS = ["和平水泥廠", "蘇澳水泥廠"];

const DETECTIONS: { icon: IconName; title: string; desc: string }[] = [
  { icon: "alert-triangle", title: "警示區域闖入", desc: "人員進入劃定的危險區域或未開放區域" },
  { icon: "hardhat",        title: "個人防護具", desc: "安全帽、背心等防護具的配戴狀況" },
  { icon: "siren",          title: "煙霧與火災", desc: "初期煙霧與明火的辨識" },
];

const PIPELINE: { step: string; title: string; desc: string }[] = [
  { step: "1", title: "攝影機辨識", desc: "現場設備即時判讀，產生帶有時間、地點、信心分數的事件" },
  { step: "2", title: "事件暫存",   desc: "存入獨立的事件表並設保存期限，不與填報紀錄混用" },
  { step: "3", title: "人工確認",   desc: "由職安人員檢視後判定屬實與否" },
  { step: "4", title: "轉為正式紀錄", desc: "確認屬實者才寫入安衛檢查缺失，並註記來源為影像辨識" },
];

export function VisionRoadmap() {
  return (
    <div className="animate-fadeIn space-y-6">

      {/* 狀態：一進來就要看得出還沒接通 */}
      <section className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-ink">
              <Icon name="eye" size={18} className="text-accent" />
              AI 影像辨識
            </h3>
            <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-ink-muted">
              預定於 {PILOT_PLANTS.join("、")} 導入影像辨識設備，將辨識結果接入本系統，
              與既有的填報資料整合檢視。
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-line-strong bg-surface-inset px-3 py-1 text-2xs font-bold text-ink-muted">
            <Icon name="clock" size={12} />尚未接通
          </span>
        </div>
      </section>

      {/* 辨識項目 */}
      <section>
        <p className="mb-2 text-2xs font-bold uppercase tracking-wider text-ink-faint">預定辨識項目</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {DETECTIONS.map((d) => (
            <div key={d.title} className="rounded-2xl border border-line bg-surface px-4 py-4">
              <Icon name={d.icon} size={20} className="text-ink-faint" />
              <p className="mt-2 text-sm font-bold text-ink">{d.title}</p>
              <p className="mt-1 text-2xs leading-relaxed text-ink-muted">{d.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 資料流程 —— 這一段是重點，展示的是「想清楚了」而不是「畫面很炫」 */}
      <section>
        <p className="mb-2 text-2xs font-bold uppercase tracking-wider text-ink-faint">資料流程</p>
        <ol className="overflow-hidden rounded-2xl border border-line bg-surface">
          {PIPELINE.map((p, i) => (
            <li key={p.step} className={`flex gap-3 px-5 py-4 ${i > 0 ? "border-t border-line" : ""}`}>
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-2xs font-black text-accent">
                {p.step}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-ink">{p.title}</p>
                <p className="mt-0.5 text-2xs leading-relaxed text-ink-muted">{p.desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* 設計原則 —— 為什麼中間一定要有人 */}
      <section className="rounded-2xl border border-warn-line bg-warn-soft px-5 py-4">
        <p className="flex items-center gap-1.5 text-xs font-bold text-warn">
          <Icon name="info" size={13} />為什麼中間必須有人工確認
        </p>
        <p className="mt-1.5 text-2xs leading-relaxed text-warn">
          影像辨識存在誤判（逆光、遮蔽、姿勢等因素）。本系統的填報紀錄一經送出即鎖定、
          無法刪除，若讓辨識結果直接寫入，誤判會成為永久的違規紀錄，
          長期累積將使缺失統計失去參考價值。因此辨識結果一律先進入待確認事件，
          由職安人員判定後才成為正式紀錄。
        </p>
      </section>

      {/* 待確認事項 —— 誠實列出還沒定案的部分 */}
      <section className="rounded-2xl border border-line bg-surface-inset px-5 py-4">
        <p className="text-2xs font-bold text-ink-muted">介接前待與設備廠商確認</p>
        <ul className="mt-1.5 space-y-1 text-2xs leading-relaxed text-ink-faint">
          <li>· 事件推送方式（主動推送或定時查詢）與資料格式</li>
          <li>· 每筆事件是否附信心分數，供設定顯示門檻</li>
          <li>· 持續狀態的事件如何去除重複（同一人滯留是否重複觸發）</li>
          <li>· 影像的保存期限與連結方式（本系統不另行保存影像）</li>
        </ul>
      </section>
    </div>
  );
}
