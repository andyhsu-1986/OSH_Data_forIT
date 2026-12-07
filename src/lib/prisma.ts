import { PrismaClient } from "@prisma/client";

const basePrisma = new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
});

/**
 * Prisma 擴充內是用字串動態取用 model（basePrisma[model]），集中成 helper 取代散落各處的 `as any`。
 */
type ModelDelegate = Record<
  string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 回傳型別需隨呼叫端變動，此處是全檔唯一的 any
  (args: unknown) => Promise<any>
>;

const delegateFor = (model: string): ModelDelegate =>
  (basePrisma as unknown as Record<string, ModelDelegate>)[model];

type AuditableRecord = { id?: string; submittedBy?: string };

/** 沒有 deletedAt 欄位的系統／管理表（不套用軟刪除過濾） */
const NON_SOFT_DELETE_MODELS = new Set([
  "AuditLog",
  "SystemDictionary",
  "UserPermission",
  "WeeklyReportConfirmation",
]);

function isSoftDeleteModel(model: string | undefined): model is string {
  return Boolean(model && !NON_SOFT_DELETE_MODELS.has(model));
}

/**
 * Prisma 全域軟刪除擴充：
 * - 自動為五大業務表的查詢（findUnique / findFirst / findMany / count）附加 `deletedAt: null`
 * - 將 `delete` / `deleteMany` 改為軟刪除（填入 `deletedAt`）並寫入稽核紀錄
 * - `update` / `updateMany` 同步限制只能異動未軟刪除的紀錄（`deletedAt: null`）
 *
 * 注意：業務 API 的 CREATE / UPDATE 稽核統一由各路由呼叫 `writeAuditLog()`，
 * 確保 `performedBy` 與 `ipAddress` 精準記錄實際操作者（authCtx.email），
 * 不再於此處重複寫第二筆日誌，也避免 `before.submittedBy` 把結案人誤記為原填報人。
 *
 * ⚠️ `upsert`、`groupBy`、`aggregate` 不在攔截範圍內，呼叫時須自行加上 `deletedAt: null`。
 */
const prismaClientSingleton = () => {
  return basePrisma.$extends({
    query: {
      $allModels: {
        async findUnique({ model, args, query }) {
          if (isSoftDeleteModel(model)) {
            return delegateFor(model).findFirst({
              ...args,
              where: { ...args.where, deletedAt: null },
            });
          }
          return query(args);
        },
        async findUniqueOrThrow({ model, args, query }) {
          if (isSoftDeleteModel(model)) {
            return delegateFor(model).findFirstOrThrow({
              ...args,
              where: { ...args.where, deletedAt: null },
            });
          }
          return query(args);
        },
        async findMany({ model, args, query }) {
          if (isSoftDeleteModel(model)) {
            args.where = { ...args.where, deletedAt: null };
          }
          return query(args);
        },
        async findFirst({ model, args, query }) {
          if (isSoftDeleteModel(model)) {
            args.where = { ...args.where, deletedAt: null };
          }
          return query(args);
        },
        async count({ model, args, query }) {
          if (isSoftDeleteModel(model)) {
            args.where = { ...args.where, deletedAt: null };
          }
          return query(args);
        },
        async update({ model, args, query }) {
          if (isSoftDeleteModel(model)) {
            const exists = await delegateFor(model).findFirst({
              where: { ...args.where, deletedAt: null },
              select: { id: true },
            });
            if (!exists) {
              throw new Error("Record to update does not exist.");
            }
          }
          return query(args);
        },
        async updateMany({ model, args, query }) {
          if (isSoftDeleteModel(model)) {
            args.where = { ...args.where, deletedAt: null };
          }
          return query(args);
        },
        async deleteMany({ model, args, query }) {
          if (isSoftDeleteModel(model)) {
            args.where = { ...args.where, deletedAt: null };
            return delegateFor(model).updateMany({
              ...args,
              data: { deletedAt: new Date() },
            });
          }
          return query(args);
        },
        async delete({ model, args, query }) {
          if (isSoftDeleteModel(model)) {
            const before = (await delegateFor(model).findFirst({
              where: { ...args.where, deletedAt: null },
            })) as AuditableRecord | null;
            if (!before) throw new Error("Record to delete does not exist.");

            const result = (await delegateFor(model).update({
              where: args.where,
              data: { deletedAt: new Date() },
            })) as AuditableRecord;

            try {
              await basePrisma.auditLog.create({
                data: {
                  action: "DELETE",
                  entity: model,
                  entityId: result.id || "unknown",
                  performedBy: before.submittedBy || "System",
                  before: JSON.stringify(before),
                },
              });
            } catch (e) {
              console.error("[AuditLog Error]", e);
            }
            return result;
          }
          return query(args);
        },
      },
    },
  });
};

type PrismaClientSingleton = ReturnType<typeof prismaClientSingleton>;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClientSingleton | undefined;
};

export const prisma = globalForPrisma.prisma ?? prismaClientSingleton();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
