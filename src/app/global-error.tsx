"use client";

import { useEffect } from "react";

/**
 * 根層級全域錯誤邊界（攔截連 root layout 都無法渲染的嚴重例外）。
 * 因發生此類錯誤時 Tailwind／ThemeProvider 可能尚未掛載，故使用自足樣式確保畫面可讀。
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[全域系統錯誤]", error);
  }, [error]);

  return (
    <html lang="zh-Hant">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "16px",
          backgroundColor: "#f4f3ef",
          color: "#181c20",
          fontFamily:
            "system-ui, -apple-system, 'Segoe UI', 'Microsoft JhengHei', 'Microsoft YaHei', 'PingFang TC', 'PingFang SC', sans-serif",
        }}
      >
        <main
          style={{
            width: "100%",
            maxWidth: "440px",
            backgroundColor: "#ffffff",
            border: "1px solid #e2e0d8",
            borderTop: "3px solid #b91c1c",
            borderRadius: "8px",
            padding: "28px",
            textAlign: "center",
            boxShadow: "0 1px 2px rgba(24, 28, 32, 0.05)",
          }}
        >
          <h1 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>
            系統發生未預期的異常
          </h1>
          <p
            style={{
              margin: "10px 0 0",
              fontSize: "14px",
              lineHeight: 1.6,
              color: "#4b5563",
            }}
          >
            系統畫面暫時無法載入，請先嘗試重新整理。若持續發生，請將下方識別碼提供給系統管理員排查。
          </p>
          {error.digest && (
            <p
              style={{
                margin: "10px 0 0",
                fontSize: "12px",
                fontFamily: "monospace",
                color: "#646c75",
              }}
            >
              錯誤識別碼：{error.digest}
            </p>
          )}
          <div
            style={{
              marginTop: "20px",
              display: "flex",
              justifyContent: "center",
              gap: "10px",
              flexWrap: "wrap",
            }}
          >
            <button
              type="button"
              onClick={reset}
              style={{
                minHeight: "44px",
                padding: "0 18px",
                borderRadius: "6px",
                border: "none",
                backgroundColor: "#0f6b7a",
                color: "#ffffff",
                fontSize: "14px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              重新載入
            </button>
            <a
              href="/dashboard"
              style={{
                minHeight: "44px",
                padding: "0 18px",
                borderRadius: "6px",
                border: "1px solid #cbc8bc",
                backgroundColor: "#ffffff",
                color: "#181c20",
                fontSize: "14px",
                fontWeight: 600,
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
              }}
            >
              返回首頁
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
