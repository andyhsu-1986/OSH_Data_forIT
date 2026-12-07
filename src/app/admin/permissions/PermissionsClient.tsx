"use client";

import { Icon, type IconName } from "@/components/ui/Icon";
import React, { Suspense, useState, useEffect, useCallback, useId } from "react";
import { ApiError, fetchApi, type ApiResponse } from "@/lib/fetchApi";
import { AppShell } from "@/components/layout/AppShell";
import { ALL_PLANTS, PLANT_GROUPS } from "@/lib/plants";
import { PASSWORD_MIN_LENGTH } from "@/lib/password";
import { useDialogA11y } from "@/hooks/useDialogA11y";

// ─── 型別 ────────────────────────────────────────────────────────
interface UserPermission {
  id: string;
  email: string;
  role: "總處管理員" | "廠區主管" | "填報員";
  plantId: string;
  isActive: boolean;
  passwordSetAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface UserFormData {
  email: string;
  role: RoleType;
  plantId: string;
  password: string;
  isActive: boolean;
}

type RoleType = "總處管理員" | "廠區主管" | "填報員";

// ─── 角色設定（顏色、圖示）────────────────────────────────────
const ROLE_CONFIG: Record<RoleType, { label: string; bg: string; text: string; border: string; icon: IconName }> = {
  "總處管理員": {
    label: "總處管理員",
    bg: "bg-accent-soft",
    text: "text-accent",
    border: "border-accent-line",
    icon: "building",
  },
  "廠區主管": {
    label: "廠區主管",
    bg: "bg-ok-soft",
    text: "text-ok",
    border: "border-ok-line",
    icon: "factory",
  },
  "填報員": {
    label: "填報員",
    bg: "bg-surface-raised",
    text: "text-ink-muted",
    border: "border-line-strong",
    icon: "edit",
  },
};

const ROLES: RoleType[] = ["總處管理員", "廠區主管", "填報員"];

/** 表頭與資料列共用同一組欄寬，否則標題會跟資料對不齊 */
const ROW_GRID = "md:grid-cols-[minmax(0,1fr)_8.5rem_6rem_8.5rem_5.5rem_7.5rem]";

/** 短日期格式（yyyy/MM/dd）。傳入 null 時回傳「—」。 */
function fmtShortDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
}

// ─── 角色 Badge 元件 ─────────────────────────────────────────────
function RoleBadge({ role }: { role: RoleType }) {
  const cfg = ROLE_CONFIG[role];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border ${cfg.bg} ${cfg.border} px-2.5 py-1 text-xs font-semibold ${cfg.text}`}
    >
      <Icon name={cfg.icon} size={13} />
      {cfg.label}
    </span>
  );
}

// ─── Modal 元件 ─────────────────────────────────────────────────
interface ModalProps {
  mode: "add" | "edit";
  initial?: Partial<UserPermission>;
  onSubmit: (data: UserFormData) => Promise<void>;
  onClose: () => void;
  isSubmitting: boolean;
  error: string;
}

function UserModal({ mode, initial, onSubmit, onClose, isSubmitting, error }: ModalProps) {
  const titleId = useId();
  const dialogRef = useDialogA11y(onClose, isSubmitting);
  const [form, setForm] = useState<UserFormData>({
    email:    initial?.email   ?? "",
    role:     (initial?.role   ?? "填報員") as RoleType,
    plantId:  initial?.plantId ?? "",
    password: "",
    isActive: initial?.isActive ?? true,
  });
  const [confirmPassword, setConfirmPassword] = useState("");
  const [localError, setLocalError] = useState("");

  const hasPassword = Boolean(initial?.passwordSetAt);
  const passwordMismatch = Boolean(form.password) && form.password !== confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError("");
    if (passwordMismatch) {
      setLocalError("兩次輸入的密碼不一致");
      return;
    }
    await onSubmit(form);
  };

  const inputCls =
    "min-h-11 w-full rounded-md border border-line-strong bg-surface-inset px-3.5 py-2 text-sm text-ink placeholder:text-ink-faint transition focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent disabled:opacity-50";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* 背景遮罩 */}
      <div
        className="absolute inset-0 bg-black/60"
        onClick={onClose}
        aria-hidden
      />

      {/* Modal 視窗。表單比螢幕高時中間捲動，避免上下被切掉 */}
      <div className="relative z-10 flex max-h-[90vh] w-full max-w-md animate-fadeIn flex-col">
        <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="flex max-h-full flex-col overflow-hidden rounded-lg border border-line-strong bg-surface shadow-lg">
          {/* 標題列 */}
          <div className="flex shrink-0 items-center justify-between border-b border-line bg-surface-inset px-6 py-4">
            <div className="flex items-center gap-2">
              <Icon name={mode === "add" ? "plus" : "edit"} size={18} className="text-accent" />
              <h3 id={titleId} className="text-base font-bold text-ink">
                {mode === "add" ? "新增使用者" : "編輯使用者權限"}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-ink-faint transition hover:bg-surface-raised hover:text-ink"
              aria-label="關閉"
            >
              <Icon name="close" size={18} />
            </button>
          </div>

          {/* 表單內容（可捲動） */}
          <form id="user-permission-form" onSubmit={handleSubmit} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6">
            {/* Email */}
            <div className="space-y-1.5">
              <label htmlFor="permission-email" className="block text-xs font-semibold text-ink-muted">
                公司信箱 <span className="text-danger">*</span>
              </label>
              <input
                id="permission-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                disabled={mode === "edit"}
                placeholder="請輸入公司信箱"
                className={inputCls}
                required
              />
              {mode === "edit" && (
                <p className="text-2xs text-ink-faint">信箱為登入身分，不可修改</p>
              )}
            </div>

            {/* 角色 */}
            <div className="space-y-1.5">
              <label htmlFor="permission-role" className="block text-xs font-semibold text-ink-muted">
                角色 <span className="text-danger">*</span>
              </label>
              <select
                id="permission-role"
                value={form.role}
                onChange={(e) => setForm((p) => ({ ...p, role: e.target.value as RoleType }))}
                className={inputCls}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              <div className={`rounded-md border px-3 py-2 text-xs leading-relaxed ${ROLE_CONFIG[form.role].border} ${ROLE_CONFIG[form.role].bg} ${ROLE_CONFIG[form.role].text}`}>
                {form.role === "總處管理員" && "可查閱所有廠區資料及管理使用者權限白名單"}
                {form.role === "廠區主管" && "唯讀：可查閱與匯出指定廠區資料，但不能新增、修改或結案"}
                {form.role === "填報員" && "可查閱並填報指定廠區資料，送出後紀錄即鎖定"}
              </div>
            </div>

            {/* 所屬廠區 */}
            <div className="space-y-1.5">
              <label htmlFor="permission-plant" className="block text-xs font-semibold text-ink-muted">
                所屬廠區 <span className="text-danger">*</span>
              </label>
              <select
                id="permission-plant"
                value={form.plantId}
                onChange={(e) => setForm((p) => ({ ...p, plantId: e.target.value }))}
                className={inputCls}
                required
              >
                <option value="">— 請選擇廠區 —</option>
                <option value="HQ">總處（可檢視全部 {ALL_PLANTS.length} 廠）</option>
                {PLANT_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.plants.map((plant) => (
                      <option key={plant} value={plant}>{plant}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <p className="text-2xs text-ink-faint">總處管理員請選「總處」；廠區主管／填報員請選其所屬廠區</p>
            </div>

            {/* 密碼 */}
            <div className="space-y-1.5 rounded-lg border border-line bg-surface-inset p-4">
              <label htmlFor="permission-password" className="block text-xs font-semibold text-ink-muted">
                {mode === "add" ? "初始密碼" : "重設密碼"}
                {mode === "add" && <span className="ml-1 text-ink-faint">（可稍後再設定）</span>}
              </label>

              {mode === "edit" && (
                <p className="text-2xs text-ink-faint">
                  目前狀態：
                  {hasPassword
                    ? <span className="font-semibold text-ok">已設定密碼</span>
                    : <span className="font-semibold text-warn">尚未設定密碼，此帳號目前無法登入</span>}
                  <br />留空表示不變更；填入新密碼即會覆蓋原密碼。
                </p>
              )}

              <input
                id="permission-password"
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => { setForm((p) => ({ ...p, password: e.target.value })); setLocalError(""); }}
                placeholder={mode === "add" ? "留空則帳號建立後無法登入" : "留空則不變更密碼"}
                className={inputCls}
              />

              {form.password && (
                <input
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => { setConfirmPassword(e.target.value); setLocalError(""); }}
                  placeholder="請再次輸入以確認"
                  className={`${inputCls} mt-2`}
                />
              )}

              {passwordMismatch && (
                <p className="text-2xs text-warn">兩次輸入的密碼不一致</p>
              )}

              <p className="text-2xs text-ink-faint">
                至少 {PASSWORD_MIN_LENGTH} 個字元，須同時包含英文字母與數字。
                請透過其他管道（如當面或電話）告知使用者，並提醒其登入後立即自行變更。
              </p>
            </div>

            {/* 啟用狀態（僅編輯時） */}
            {mode === "edit" && (
              <label className="flex cursor-pointer items-center gap-3 rounded-md border border-line bg-surface-inset px-4 py-3">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                  className="h-4 w-4 rounded accent-accent"
                />
                <div>
                  <p className="text-xs font-semibold text-ink">帳號啟用中</p>
                  <p className="text-2xs text-ink-faint">取消勾選即停用此帳號（無法登入），但保留其歷史填報紀錄</p>
                </div>
              </label>
            )}

            {/* 錯誤訊息 */}
            {(error || localError) && (
              <div role="alert" aria-live="polite" className="rounded-md border border-danger-line bg-danger-soft px-4 py-2.5 text-xs text-danger">
                {error || localError}
              </div>
            )}
          </form>

          {/* 固定底部按鈕 */}
          <div className="flex shrink-0 gap-3 border-t border-line bg-surface-inset px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 flex-1 rounded-md border border-line-strong bg-surface text-sm font-semibold text-ink-muted transition hover:bg-surface-raised hover:text-ink"
            >
              取消
            </button>
            <button
              type="submit"
              form="user-permission-form"
              disabled={isSubmitting}
              className="min-h-11 flex-1 rounded-md bg-accent text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover disabled:opacity-50"
            >
              {isSubmitting ? "儲存中…" : mode === "add" ? "新增" : "儲存變更"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── 登入狀態徽章 ───────────────────────────────────────────────
// 「能不能登入」手機與桌機都要看得到，所以抽出來共用
function LoginStatusBadge({ user }: { user: UserPermission }) {
  if (!user.isActive) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface-raised px-2 py-0.5 text-2xs font-semibold text-ink-muted">
        <Icon name="pause" size={11} />已停用
      </span>
    );
  }
  if (user.passwordSetAt) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-ok-line bg-ok-soft px-2 py-0.5 text-2xs font-semibold text-ok">
        <Icon name="check" size={11} />可登入
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-warn-line bg-warn-soft px-2 py-0.5 text-2xs font-semibold text-warn">
      <Icon name="key" size={11} />未設密碼
    </span>
  );
}

// ─── 確認刪除對話框 ──────────────────────────────────────────────
function ConfirmDialog({
  user,
  onConfirm,
  onCancel,
  isDeleting,
}: {
  user: UserPermission;
  onConfirm: () => void;
  onCancel: () => void;
  isDeleting: boolean;
}) {
  const titleId = useId();
  const dialogRef = useDialogA11y(onCancel, isDeleting);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onCancel} aria-hidden />
      <div ref={dialogRef} role="alertdialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="relative z-10 flex max-h-[90vh] w-full max-w-sm animate-fadeIn flex-col overflow-hidden rounded-lg border border-danger-line bg-surface shadow-lg">
        <div className="flex shrink-0 items-center gap-2 border-b border-danger-line bg-danger-soft px-6 py-4">
          <h3 id={titleId} className="text-base font-bold text-danger">確認撤銷存取</h3>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <p className="text-sm leading-relaxed text-ink-muted">
            確定要撤銷 <strong className="text-ink">{user.email}</strong> 的存取權限？
          </p>
          <div className="space-y-0.5 rounded-md border border-line bg-surface-inset px-4 py-2.5">
            <p className="text-xs text-ink-faint">角色</p>
            <RoleBadge role={user.role} />
          </div>
          <p className="text-xs text-warn">此操作立即生效，該使用者下次登入時將被拒絕存取</p>
        </div>
        <div className="flex shrink-0 gap-3 border-t border-line bg-surface-inset px-6 py-4">
          <button type="button" onClick={onCancel} className="min-h-11 flex-1 rounded-md border border-line-strong bg-surface text-sm font-semibold text-ink-muted transition hover:bg-surface-raised">
            取消
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isDeleting}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md border border-danger-line bg-danger-soft text-sm font-semibold text-danger transition hover:bg-danger hover:text-danger-fg disabled:opacity-50"
          >
            {isDeleting ? "撤銷中…" : <><Icon name="trash" size={15} />確認撤銷</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── 主頁面內容（需包在 Suspense 內因 AppShell 用 useSearchParams）──────────────
function AdminPermissionsContent() {
  const [users, setUsers] = useState<UserPermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");

  // 搜尋 / 篩選
  const [search, setSearch]           = useState("");
  const [roleFilter, setRoleFilter]   = useState<RoleType | "ALL">("ALL");

  // Modal 狀態
  const [modalMode, setModalMode]     = useState<"add" | "edit" | null>(null);
  const [editTarget, setEditTarget]   = useState<UserPermission | null>(null);
  const [modalError, setModalError]   = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 刪除確認
  const [deleteTarget, setDeleteTarget] = useState<UserPermission | null>(null);
  const [isDeleting, setIsDeleting]     = useState(false);

  // Toast
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);

  // ── 資料載入 ────────────────────────────────────────────────────
  const loadUsers = useCallback(async () => {
    setLoading(true);
    setFetchError("");
    try {
      const json = await fetchApi<ApiResponse<UserPermission[]>>("/api/user-permissions");
      if (json.success) {
        setUsers(json.data);
      } else {
        setFetchError(json.error ?? "載入失敗");
      }
    } catch (err) {
      setFetchError(err instanceof ApiError ? err.message : "無法連線至伺服器");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadUsers(); }, [loadUsers]);

  // ── Toast 顯示 ──────────────────────────────────────────────────
  const showToast = (msg: string, type: "success" | "error") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // ── 新增 / 編輯 提交 ────────────────────────────────────────────
  const handleSubmit = async (data: UserFormData) => {
    setIsSubmitting(true);
    setModalError("");
    try {
      const json = modalMode === "add"
        ? await fetchApi<ApiResponse>("/api/user-permissions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: data.email,
              role: data.role,
              plantId: data.plantId,
              // 留空代表先不設定密碼
              ...(data.password ? { password: data.password } : {}),
            }),
          })
        : await fetchApi<ApiResponse>(`/api/user-permissions/${editTarget!.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              role: data.role,
              plantId: data.plantId,
              isActive: data.isActive,
              ...(data.password ? { password: data.password } : {}),
            }),
          });
      if (!json.success) {
        setModalError(json.error ?? "操作失敗");
        return;
      }
      showToast(modalMode === "add" ? "使用者已新增" : "權限已更新", "success");
      setModalMode(null);
      setEditTarget(null);
      await loadUsers();
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : "網路錯誤，請稍後再試");
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── 刪除 ────────────────────────────────────────────────────────
  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const json = await fetchApi<ApiResponse>(`/api/user-permissions/${deleteTarget.id}`, { method: "DELETE" });
      if (!json.success) {
        showToast(json.error ?? "撤銷失敗", "error");
        return;
      }
      showToast(`已撤銷 ${deleteTarget.email} 的存取權限`, "success");
      setDeleteTarget(null);
      await loadUsers();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "網路錯誤，請稍後再試", "error");
    } finally {
      setIsDeleting(false);
    }
  };

  // ── 過濾 ────────────────────────────────────────────────────────
  const filtered = users.filter((u) => {
    const matchSearch = !search || u.email.toLowerCase().includes(search.toLowerCase()) || u.plantId.toLowerCase().includes(search.toLowerCase());
    const matchRole   = roleFilter === "ALL" || u.role === roleFilter;
    return matchSearch && matchRole;
  });

  const roleCounts: Record<string, number> = { ALL: users.length, ...Object.fromEntries(ROLES.map((r) => [r, users.filter((u) => u.role === r).length])) };

  return (
    <AppShell activeTab="dashboard">
      <div className="min-h-screen px-6 py-8">
        <div className="mx-auto max-w-6xl space-y-6">

          {/* ── 頁面標題 ── */}
          <div className="flex flex-col gap-4 border-b border-line pb-5 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-ink">使用者權限管理</h2>
              <p className="mt-1 text-xs text-ink-muted">管理可登入的公司信箱、角色與廠區權限。</p>
            </div>
            <button
              onClick={() => { setModalMode("add"); setEditTarget(null); setModalError(""); }}
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md bg-accent px-4 text-sm font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover"
            >
              <Icon name="plus" size={15} />新增使用者
            </button>
          </div>

          {/* ── 統計列 ── */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {([
              { key: "ALL",        label: "全部使用者", icon: "users" },
              { key: "總處管理員", label: "總處管理員", icon: "building" },
              { key: "廠區主管",   label: "廠區主管",   icon: "factory" },
              { key: "填報員",     label: "填報員",     icon: "edit" },
            ] as const).map(({ key, label, icon }) => {
              const active = roleFilter === key;
              return (
                <button
                  key={key}
                  onClick={() => setRoleFilter(key as typeof roleFilter)}
                  className={`rounded-lg border px-4 py-3 text-left shadow-sm transition ${
                    active
                      ? "border-accent bg-accent-soft ring-1 ring-accent"
                      : "border-line bg-surface hover:bg-surface-raised"
                  }`}
                >
                  <p className="flex items-center gap-1 text-xs font-medium text-ink-muted">
                    <Icon name={icon} size={12} />{label}
                  </p>
                  <p className={`mt-0.5 font-numeric text-2xl font-bold ${active ? "text-accent" : "text-ink"}`}>
                    {roleCounts[key] ?? 0}
                  </p>
                </button>
              );
            })}
          </div>

          {/* ── 搜尋列 ── */}
          <div className="flex flex-wrap gap-3">
            <div className="relative min-w-48 flex-1">
              <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜尋信箱或廠區名稱…"
                className="min-h-11 w-full rounded-md border border-line-strong bg-surface-inset py-2 pl-9 pr-4 text-sm text-ink transition placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>
            {search && (
              <button onClick={() => setSearch("")} className="min-h-11 rounded-md border border-line-strong bg-surface px-4 text-xs font-semibold text-ink-muted transition hover:bg-surface-raised hover:text-ink">
                清除
              </button>
            )}
          </div>

          {/* ── 錯誤訊息 ── */}
          {fetchError && (
            <div className="rounded-lg border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
              {fetchError}
            </div>
          )}

          {/* ── 使用者列表 ── */}
          <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
            {/* Table 標頭 */}
            <div className={`hidden gap-4 border-b border-line bg-surface-inset px-6 py-3 text-xs font-semibold text-ink-faint md:grid ${ROW_GRID}`}>
              <span>信箱</span>
              <span>角色</span>
              <span>廠區</span>
              <span>登入狀態</span>
              <span>建立時間</span>
              <span>操作</span>
            </div>

            {/* Loading Skeleton */}
            {loading && (
              <div className="divide-y divide-line">
                {[...Array(4)].map((_, i) => (
                  <div key={i} className="flex animate-pulse gap-4 px-6 py-4">
                    <div className="h-4 flex-1 rounded-full bg-surface-raised" />
                    <div className="h-4 w-24 rounded-full bg-surface-raised" />
                    <div className="h-4 w-16 rounded-full bg-surface-raised" />
                    <div className="h-4 w-24 rounded-full bg-surface-raised" />
                  </div>
                ))}
              </div>
            )}

            {/* 空狀態 */}
            {!loading && filtered.length === 0 && (
              <div className="space-y-2 px-6 py-16 text-center">
                <Icon name="users" size={30} className="mx-auto text-ink-faint" />
                <p className="text-sm font-semibold text-ink-muted">
                  {users.length === 0 ? "尚未設定任何使用者" : "找不到符合條件的使用者"}
                </p>
                {users.length === 0 && (
                  <p className="text-xs text-ink-faint">點選右上角「新增使用者」開始建立白名單</p>
                )}
              </div>
            )}

            {/* 使用者列 */}
            {!loading && filtered.length > 0 && (
              <div className="divide-y divide-line">
                {filtered.map((user) => {
                  const dt = new Date(user.createdAt);
                  const dateStr = `${dt.getFullYear()}/${String(dt.getMonth() + 1).padStart(2, "0")}/${String(dt.getDate()).padStart(2, "0")}`;
                  return (
                    <div
                      key={user.id}
                      className={`group grid grid-cols-1 items-center gap-3 px-4 py-4 transition hover:bg-surface-raised md:gap-4 md:px-6 ${ROW_GRID}`}
                    >
                      {/* 信箱 */}
                      <div className="flex items-center gap-2.5">
                        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${ROLE_CONFIG[user.role].bg} ${ROLE_CONFIG[user.role].border} ${ROLE_CONFIG[user.role].text}`}>
                          <Icon name={ROLE_CONFIG[user.role].icon} size={15} />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">{user.email}</p>
                          <p className="text-2xs text-ink-faint md:hidden">
                            {user.plantId === "HQ" ? "總處" : user.plantId} · 建立於 {dateStr}
                          </p>
                        </div>
                      </div>

                      {/* 手機：角色與登入狀態排成徽章，不再整欄隱藏 */}
                      <div className="flex flex-wrap items-center gap-2 md:hidden">
                        <RoleBadge role={user.role} />
                        <LoginStatusBadge user={user} />
                        <span className="text-2xs text-ink-faint">
                          {user.lastLoginAt ? `上次登入 ${fmtShortDate(user.lastLoginAt)}` : "從未登入"}
                        </span>
                      </div>

                      {/* 角色 */}
                      <div className="hidden md:block">
                        <RoleBadge role={user.role} />
                      </div>

                      {/* 廠區 */}
                      <div className="hidden md:block">
                        <span className="rounded-md border border-line-strong bg-surface-raised px-2.5 py-1 text-xs font-semibold text-ink-muted">
                          {user.plantId === "HQ" ? "總處" : user.plantId}
                        </span>
                      </div>

                      {/* 登入狀態：能不能登入，一眼看出來 */}
                      <div className="hidden flex-col items-start gap-1 md:flex">
                        <LoginStatusBadge user={user} />
                        <span className="text-2xs text-ink-faint">
                          {user.lastLoginAt
                            ? `上次登入 ${fmtShortDate(user.lastLoginAt)}`
                            : "從未登入"}
                        </span>
                      </div>

                      {/* 建立日期 */}
                      <div className="hidden text-xs text-ink-faint md:block">{dateStr}</div>

                      {/* 操作按鈕 */}
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => { setEditTarget(user); setModalMode("edit"); setModalError(""); }}
                          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md border border-line-strong bg-surface-raised px-3 text-xs font-semibold text-ink-muted transition hover:border-accent hover:bg-accent-soft hover:text-accent md:flex-none"
                        >
                          <Icon name="edit" size={13} />編輯
                        </button>
                        <button
                          onClick={() => setDeleteTarget(user)}
                          aria-label={`撤銷 ${user.email} 的存取權限`}
                          title="撤銷存取"
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-line bg-surface text-ink-faint transition hover:border-danger-line hover:bg-danger-soft hover:text-danger"
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* 底部統計 */}
            {!loading && users.length > 0 && (
              <div className="flex justify-between border-t border-line bg-surface-inset px-6 py-3 text-2xs text-ink-faint">
                <span>共 {users.length} 位使用者</span>
                {filtered.length !== users.length && (
                  <span>篩選後顯示 {filtered.length} 位</span>
                )}
              </div>
            )}
          </div>

          {/* ── 權限規則說明 ── */}
          <div className="space-y-1 rounded-lg border border-line bg-surface-inset px-5 py-4 text-xs leading-relaxed text-ink-muted">
            <p className="flex items-center gap-1.5 font-semibold text-ink">
              <Icon name="lock" size={13} />權限規則
            </p>
            <p>· 僅列入白名單且啟用中的公司信箱可登入系統。</p>
            <p>· 角色與廠區調整立即生效；停用或撤銷的帳號下次驗證時會自動登出。</p>
          </div>

        </div>
      </div>

      {/* ── Modal ── */}
      {modalMode && (
        <UserModal
          mode={modalMode}
          initial={editTarget ?? undefined}
          onSubmit={handleSubmit}
          onClose={() => { setModalMode(null); setEditTarget(null); setModalError(""); }}
          isSubmitting={isSubmitting}
          error={modalError}
        />
      )}

      {/* ── 刪除確認 ── */}
      {deleteTarget && (
        <ConfirmDialog
          user={deleteTarget}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
          isDeleting={isDeleting}
        />
      )}

      {/* ── Toast 通知 ── */}
      {toast && (
        <div
          className={`fixed bottom-6 left-4 right-4 z-50 flex animate-fadeIn items-center gap-2 rounded-lg border px-5 py-3 text-sm font-semibold shadow-lg transition-all sm:left-auto sm:right-6 ${
            toast.type === "success"
              ? "border-ok-line bg-ok-soft text-ok"
              : "border-danger-line bg-danger-soft text-danger"
          }`}
        >
          <Icon name={toast.type === "success" ? "check-circle" : "alert-circle"} size={16} />
          {toast.msg}
        </div>
      )}
    </AppShell>
  );
}

export default function AdminPermissionsPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-base">
        <div className="animate-pulse text-sm text-ink-faint">載入中…</div>
      </div>
    }>
      <AdminPermissionsContent />
    </Suspense>
  );
}
