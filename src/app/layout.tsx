import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/components/providers/AuthProvider";
import { ThemeProvider, THEME_INIT_SCRIPT } from "@/components/providers/ThemeProvider";
import { ALL_PLANTS } from "@/lib/plants";

export const metadata: Metadata = {
  title: "職業安全衛生資訊管理平台",
  description: `台泥集團 ${ALL_PLANTS.length} 個廠區的職業安全衛生填報與統計平台`,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-TW" suppressHydrationWarning>
      <head>
        {/*
          在畫面繪製之前先套用使用者選過的主題。
          若等到 React 載入才套用，會先閃一下預設色再跳成使用者的顏色。
        */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      {/*
        字型一律使用作業系統內建字型（見 globals.css 的 --font-sans）。
        先前是從 Google Fonts 下載，但本系統部署在公司內部伺服器，
        內網若不通外網，瀏覽器會一直等連線逾時，這段期間畫面是全白的。
      */}
      <body className="min-h-screen bg-base text-ink antialiased">
        <ThemeProvider>
          <AuthProvider>{children}</AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
