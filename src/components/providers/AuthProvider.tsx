"use client";

import { SessionProvider } from "next-auth/react";
import React from "react";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // 每分鐘重新確認一次帳號狀態；管理員停用帳號後，既有登入不會再撐到 8 小時到期。
  return <SessionProvider refetchInterval={60} refetchOnWindowFocus>{children}</SessionProvider>;
}
