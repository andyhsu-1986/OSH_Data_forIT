import type { DefaultSession, DefaultUser } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id?: string;
      email?: string | null;
      name?: string | null;
      image?: string | null;
      role?: string | null;
      plantId?: string | null;
      mustChangePassword?: boolean;
    } & DefaultSession["user"];
  }

  interface User extends DefaultUser {
    role?: string | null;
    plantId?: string | null;
    mustChangePassword?: boolean;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    role?: string | null;
    plantId?: string | null;
    mustChangePassword?: boolean;
    /** 首次登入的毫秒時間戳（不隨 60 秒輪詢更新，用來鎖定 8 小時絕對上限與密碼變更撤銷） */
    loginAt?: number;
  }
}
