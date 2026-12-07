"use client";

import React, { useState } from "react";

export function ComplianceTooltip() {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <div className="relative inline-block text-left">
      <button
        type="button"
        aria-expanded={isVisible}
        onMouseEnter={() => setIsVisible(true)}
        onMouseLeave={() => setIsVisible(false)}
        onBlur={() => setIsVisible(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setIsVisible(false);
        }}
        onClick={() => setIsVisible((v) => !v)}
        className="inline-flex min-h-8 items-center gap-1 rounded-md border border-accent-line bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent transition hover:border-accent"
      >
        <span>法規最低需求</span>
      </button>

      {isVisible && (
        <div className="absolute left-0 top-9 z-50 w-80 max-w-[calc(100vw-3rem)] animate-fadeIn space-y-2.5 rounded-lg border border-line-strong bg-surface p-4 text-xs text-ink shadow-md">
          <div className="flex items-center justify-between border-b border-line pb-2 font-bold text-ink">
            <span>台灣《職業安全衛生管理辦法》說明</span>
            <span className="text-2xs font-medium text-ink-muted">第一／二類</span>
          </div>

          <div className="space-y-1.5 text-xs leading-relaxed text-ink-muted">
            <p>
              <strong className="font-semibold text-ink">第一類事業（高風險）：</strong>
              具顯著風險製造業與營造業，勞工人數達 100 人以上應設置專職職業安全衛生人員。
            </p>
            <p>
              <strong className="font-semibold text-ink">第二類事業（中風險）：</strong>
              勞工人數達 300 人以上應設置專職人員。
            </p>
            <p>
              <strong className="font-semibold text-ink">第三類事業（低風險）：</strong>
              其他行業，依人數設置職業安全衛生業務主管。
            </p>
          </div>

          <div className="rounded-md border border-danger-line bg-danger-soft px-2.5 py-2 text-2xs leading-relaxed text-danger">
            實際配置人數低於法定應配人數時，系統會標示為「不足」。
          </div>
        </div>
      )}
    </div>
  );
}
