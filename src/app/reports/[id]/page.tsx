import { redirect } from "next/navigation";

/**
 * 舊版單一週報詳情路由已停用（系統採即時表單與報表中心彙整，無獨立週報詳情頁）。
 * 保留重導向，避免舊書籤進入 404。
 */
export default function ReportDetailPage() {
  redirect("/reports");
}
