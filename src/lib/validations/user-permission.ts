import { z } from "zod";
import { USER_ROLES } from "@/lib/auth-helpers";
import { permissionPlantIdSchema } from "./common";

export { USER_ROLES };

const roleSchema = z.enum(USER_ROLES, {
  message: "角色必須為「總處管理員」、「廠區主管」或「填報員」",
});

export const userPermissionSchema = z
  .object({
    email: z
      .string()
      .trim()
      .max(200, "信箱長度超過上限")
      .email("請提供有效的公司信箱")
      .transform((v) => v.toLowerCase()),
    role: roleSchema,
    plantId: permissionPlantIdSchema,
    // 建立帳號時可一併設定初始密碼；不填則帳號建立後無法登入，
    // 需總處管理員之後在權限管理頁按「設定密碼」。
    password: z.string().max(200).optional(),
  })
  .refine(
    (d) => (d.role === "總處管理員" ? d.plantId === "HQ" : d.plantId !== "HQ"),
    {
      message: "總處管理員請選「總處（HQ）」，廠區主管與填報員請選單一所屬廠區",
      path: ["plantId"],
    }
  );

export const userPermissionUpdateSchema = z
  .object({
    role: roleSchema.optional(),
    plantId: permissionPlantIdSchema.optional(),
    isActive: z.boolean().optional(),
    // 有填就是重設密碼
    password: z.string().max(200).optional(),
  })
  .refine(
    (d) =>
      d.role !== undefined ||
      d.plantId !== undefined ||
      d.isActive !== undefined ||
      d.password !== undefined,
    { message: "至少需要更新一個欄位" }
  );

/**
 * 回傳給前端的欄位白名單。
 * ⚠️ 絕對不可包含 passwordHash —— 密碼雜湊值永遠不離開伺服器。
 */
export const USER_PERMISSION_PUBLIC_SELECT = {
  id: true,
  email: true,
  role: true,
  plantId: true,
  isActive: true,
  passwordSetAt: true,
  mustChangePassword: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type UserPermissionInput = z.infer<typeof userPermissionSchema>;
export type UserPermissionUpdateInput = z.infer<typeof userPermissionUpdateSchema>;
