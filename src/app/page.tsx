import { redirect } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

/**
 * 首頁只做轉址：已登入 → 數據看板；未登入 → 登入頁。
 *
 * 這是內部系統，不需要對外的宣傳首頁；先前的首頁上有一組
 * 「開發模式」按鈕，會直接塞 Cookie 繞過登入，已一併移除。
 */
export default async function Home() {
  const session = await getServerSession(authOptions);
  redirect(session?.user?.email ? "/dashboard" : "/login");
}
