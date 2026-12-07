"use client";

import { Icon } from "@/components/ui/Icon";
import React, { useState, useMemo } from "react";
import { fetchApi, type ApiResponse, type CreatedRecord } from "@/lib/fetchApi";
import Link from "next/link";
import { useSystemDictionary } from "@/hooks/useSystemDictionary";
import { HAZARD_TYPE_OPTIONS, getIncidentFieldVisibility } from "@/data/formOptions";
import { PlantField } from "@/components/forms/PlantField";
import { getLocalISODate } from "@/lib/date-utils";
import { getPlantDictRegion } from "@/lib/plants";
import { useFormDraft } from "@/hooks/useFormDraft";
import { useFieldSuggestions } from "@/hooks/useFieldSuggestions";
import { DraftBanner } from "@/components/forms/DraftBanner";
import { PreviewModal } from "@/components/forms/PreviewModal";
import { FormField as Field } from "@/components/forms/FormField";
import { QuickChips } from "@/components/forms/QuickChips";
import { isDateOutsideISOWeek } from "@/lib/monthlyHoursCheck";
import { FATALITY_LOST_DAYS } from "@/lib/metrics";

export interface IncidentFormProps {
  defaultPlantId?: string;
  lockPlant?: boolean;
  userEmail?: string;
  reportWeek?: number;
  reportYear?: number;
  onPlantChange?: (plantId: string) => void;
  onSuccess?: (data: unknown) => void;
  onError?: (error: string) => void;
}

const inputCls =
  "w-full min-h-11 rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent transition-colors";

const INCIDENT_LEVELS = [
  { value: "虛驚", label: "虛驚事件", color: "text-warn", bg: "bg-warn-soft border-warn-line" },
  { value: "輕傷", label: "輕傷事故", color: "text-warn", bg: "bg-warn-soft border-warn-line" },
  { value: "失能", label: "失能傷害", color: "text-danger", bg: "bg-danger-soft border-danger-line" },
  { value: "死亡", label: "死亡事故", color: "text-danger", bg: "bg-danger-soft border-danger-line" },
];

export function IncidentForm({
  defaultPlantId = "",
  lockPlant,
  userEmail = "",
  reportWeek,
  reportYear,
  onPlantChange,
  onSuccess,
  onError,
}: IncidentFormProps) {
  const [initialDate] = useState(() => getLocalISODate());

  const baseline = useMemo(
    () => ({
      plantId: "",
      incidentLevel: "虛驚",
      incidentDate: initialDate,
      incidentTime: "",
      department: "",
      hazardCategory: "",
      hazardCategoryCustom: "",
      agent: "",
      description: "",
      rootCause: "",
      injuredPart: "",
      disabledDays: 0,
      preventiveAction: "",
      targetDate: "",
    }),
    [initialDate]
  );

  const [formData, setFormData] = useState({
    ...baseline,
    plantId: defaultPlantId === "HQ" ? "" : defaultPlantId,
  });

  const { showInjuredPart, showDisabledDays } = getIncidentFieldVisibility(formData.incidentLevel);
  const isFatality = formData.incidentLevel === "死亡";

  React.useEffect(() => {
    if (isFatality) {
      setFormData((p) => (p.disabledDays !== FATALITY_LOST_DAYS ? { ...p, disabledDays: FATALITY_LOST_DAYS } : p));
    } else if (!showDisabledDays) {
      setFormData((p) => (p.disabledDays !== 0 ? { ...p, disabledDays: 0 } : p));
    }
  }, [isFatality, showDisabledDays]);

  const isPlantLocked =
    lockPlant !== undefined ? lockPlant : Boolean(defaultPlantId) && defaultPlantId !== "HQ";

  React.useEffect(() => {
    if (!defaultPlantId || defaultPlantId === "HQ") return;
    setFormData((fd) => {
      if (isPlantLocked) {
        return fd.plantId === defaultPlantId ? fd : { ...fd, plantId: defaultPlantId };
      }
      return fd.plantId ? fd : { ...fd, plantId: defaultPlantId };
    });
  }, [defaultPlantId, isPlantLocked]);

  React.useEffect(() => {
    if (formData.plantId) onPlantChange?.(formData.plantId);
  }, [formData.plantId, onPlantChange]);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState<{ id: string; createdAt: string } | null>(null);
  const [quickAddMsg, setQuickAddMsg] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const plantScope = formData.plantId || (defaultPlantId === "HQ" ? "" : defaultPlantId);

  // 草稿自動暫存（依帳號／廠區隔離，並比對 baseline 消除幽靈草稿）
  const draft = useFormDraft("incident", formData, setFormData, !submitSuccess, {
    userScope: userEmail,
    plantScope,
    baseline,
    ignoreKeys: ["plantId"],
    lockedPlantId: isPlantLocked ? defaultPlantId : undefined,
  });

  // 同廠常用欄位建議
  const suggestions = useFieldSuggestions(formData.plantId);

  // 依廠區區域取得危害類型字典
  const dictRegion = getPlantDictRegion(formData.plantId);
  const { options: categoryOpts } = useSystemDictionary(
    "HAZARD_TYPE",
    dictRegion,
    formData.plantId || undefined
  );
  const baseCategoryOptions = categoryOpts.length > 0 ? categoryOpts : HAZARD_TYPE_OPTIONS;
  const categoryOptions = baseCategoryOptions.includes("其他") ? baseCategoryOptions : [...baseCategoryOptions, "其他"];

  const dateOutsideWeek = Boolean(
    reportYear && reportWeek && isDateOutsideISOWeek(formData.incidentDate, reportYear, reportWeek)
  );

  const setFieldValue = (name: "department" | "agent", value: string) => {
    setFormData((p) => ({ ...p, [name]: value }));
    setErrors((p) => ({ ...p, [name]: "" }));
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((p) => ({ ...p, [name]: value }));
    setErrors((p) => ({ ...p, [name]: "" }));
  };

  const validate = (): boolean => {
    const e: Record<string, string> = {};
    if (!formData.plantId.trim()) e.plantId = "廠別為必填";
    if (!formData.department.trim()) e.department = "發生部門為必填";
    if (!formData.hazardCategory) e.hazardCategory = "請選擇危害類型";
    if (!formData.agent.trim()) e.agent = "媒介物為必填";
    if (!formData.description.trim()) e.description = "事故描述為必填";
    if (showInjuredPart && !formData.injuredPart.trim()) e.injuredPart = "非虛驚事件須填寫受傷部位";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  /**
   * 送出表單。
   * keepGoing = true（「儲存並新增下一筆」）時不切到成功畫面，
   * 而是清空這一筆的內容欄位、保留共通欄位，方便連續批次輸入。
   */
  const handleSubmit = async (keepGoing = false) => {
    if (!validate()) return;
    setIsSubmitting(true);
    try {
      const payload = {
        plantId: formData.plantId,
        incidentLevel: formData.incidentLevel,
        incidentDate: formData.incidentDate,
        incidentTime: formData.incidentTime.trim() || null,
        department: formData.department.trim(),
        hazardCategory: formData.hazardCategory === "其他" ? (formData.hazardCategoryCustom?.trim() || "其他") : formData.hazardCategory,
        agent: formData.agent.trim(),
        description: formData.description.trim(),
        rootCause: formData.rootCause.trim() || null,
        injuredPart: showInjuredPart ? (formData.injuredPart.trim() || null) : null,
        disabledDays: isFatality
          ? FATALITY_LOST_DAYS
          : showDisabledDays
            ? Number(formData.disabledDays ?? 0)
            : 0,
        preventiveAction: formData.preventiveAction.trim() || null,
        targetDate: formData.targetDate || null,
        reportWeek,
        reportYear,
      };

      const result = await fetchApi<ApiResponse<CreatedRecord>>("/api/occupational-incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (result.success) {
        draft.discardDraft();
        if (keepGoing) {
          setFormData((fd) => ({
            ...fd,
            incidentTime: "",
            department: "",
            hazardCategory: "",
            hazardCategoryCustom: "",
            agent: "",
            description: "",
            rootCause: "",
            injuredPart: "",
            disabledDays: 0,
            preventiveAction: "",
            targetDate: "",
          }));
          setErrors({});
          setQuickAddMsg(`已儲存第 ${result.data.id.slice(-6)} 筆，可接續輸入下一筆`);
          setTimeout(() => setQuickAddMsg(null), 4000);
          onSuccess?.(result.data);
          return;
        }
        setSubmitSuccess(true);
        setSubmittedRecord({ id: result.data.id, createdAt: result.data.createdAt });
        onSuccess?.(result.data);
      } else {
        setErrors({ _global: result.error || "儲存失敗" });
        onError?.(result.error ?? "儲存失敗");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "網路連線異常";
      setErrors({ _global: msg });
      onError?.(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const levelInfo = INCIDENT_LEVELS.find((l) => l.value === formData.incidentLevel) ?? INCIDENT_LEVELS[0];
  const isUrgentLegalLevel = formData.incidentLevel === "失能" || formData.incidentLevel === "死亡";

  if (submitSuccess) {
    const dt = submittedRecord ? new Date(submittedRecord.createdAt) : new Date();
    const dateTimeStr = submittedRecord
      ? `${dt.getFullYear()}/${String(dt.getMonth() + 1).padStart(2, "0")}/${String(dt.getDate()).padStart(2, "0")} ${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`
      : "";
    return (
      <div className="rounded-lg border border-ok-line bg-surface p-8 text-center shadow-sm space-y-4 animate-fadeIn">
        <div className="flex justify-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-ok-soft text-ok">
            <Icon name="check-circle" size={24} />
          </span>
        </div>
        <h3 className="text-lg font-bold text-ink">已送出職災與虛驚通報紀錄</h3>
        <p className="text-sm text-ink-muted">
          {reportYear} 年 第 {reportWeek} 週 · 廠區：{formData.plantId}
        </p>
        {submittedRecord && (
          <div className="mx-auto max-w-sm rounded-md border border-line bg-surface-raised px-4 py-3 text-left space-y-1">
            <p className="text-xs font-semibold text-ink-muted">送出憑證</p>
            <p className="text-xs font-mono text-ink break-all">{submittedRecord.id}</p>
            <p className="text-xs text-ink-faint">送出時間：{dateTimeStr}</p>
            <p className="pt-1 text-2xs text-warn">紀錄送出後即鎖定，如需更正請聯繫總處管理員</p>
          </div>
        )}
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => {
              setSubmitSuccess(false);
              setSubmittedRecord(null);
              setFormData((f) => ({
                ...f,
                incidentTime: "",
                description: "",
                rootCause: "",
                injuredPart: "",
                disabledDays: 0,
                preventiveAction: "",
              }));
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-accent px-5 py-2 text-sm font-semibold text-accent-fg shadow-sm transition-colors hover:bg-accent-hover"
          >
            <Icon name="plus" size={15} />
            再填一筆
          </button>
          <Link
            href="/reports"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-5 py-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-surface-raised hover:text-ink"
          >
            查看已送出紀錄
            <Icon name="arrow-right" size={15} />
          </Link>
        </div>
      </div>
    );
  }

  const resolvedHazardCategory = formData.hazardCategory === "其他"
    ? (formData.hazardCategoryCustom?.trim() || "其他")
    : formData.hazardCategory;

  const previewSections = [
    {
      title: "事件基本資料",
      rows: [
        { label: "廠別", value: formData.plantId },
        { label: "事件等級", value: formData.incidentLevel, emphasis: true },
        { label: "發生日期", value: formData.incidentDate },
        { label: "發生時間", value: formData.incidentTime },
        { label: "發生部門", value: formData.department },
      ],
    },
    {
      title: "事故內容",
      rows: [
        { label: "危害類別", value: resolvedHazardCategory, emphasis: true },
        { label: "媒介物", value: formData.agent },
        { label: "事故描述", value: formData.description },
        { label: "根本原因", value: formData.rootCause },
        ...(showInjuredPart
          ? [{ label: "受傷部位", value: formData.injuredPart }]
          : []),
        ...(showDisabledDays
          ? [{ label: "失能損失日數", value: `${formData.disabledDays} 天`, emphasis: true }]
          : isFatality
            ? [{ label: "失能損失日數", value: `${FATALITY_LOST_DAYS.toLocaleString("zh-TW")} 天（死亡事故法定計列）`, emphasis: true }]
            : []),
      ],
    },
  ];

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
      {showPreview && (
        <PreviewModal
          title="職災與虛驚通報 — 送出前確認"
          sections={previewSections}
          isSubmitting={isSubmitting}
          onCancel={() => setShowPreview(false)}
          onConfirm={() => { setShowPreview(false); handleSubmit(false); }}
          confirmLabel="確認送出通報紀錄"
        />
      )}

      {/* 頂部標頭 */}
      <div className="border-b border-line bg-surface-raised px-6 py-4">
        <h3 className="text-base font-semibold text-ink">職災與虛驚通報</h3>
      </div>

      {/* ── 草稿提示 ── */}
      <DraftBanner draft={draft} />

      {/* ── 連續新增成功提示 ── */}
      {quickAddMsg && (
        <div className="mx-6 mt-4 rounded-md border border-ok-line bg-ok-soft px-4 py-3 text-xs font-semibold text-ok animate-fadeIn">
          {quickAddMsg}
        </div>
      )}

      {errors._global && (
        <div className="mx-6 mt-4 rounded-md border border-danger-line bg-danger-soft px-4 py-3 text-xs font-medium text-danger">
          {errors._global}
        </div>
      )}

      <div className="p-6 space-y-6">
        {/* 區段一：事故等級選擇 */}
        <div className="space-y-3">
          <p className="border-l-2 border-accent pl-2.5 text-sm font-semibold text-ink">
            事故等級
          </p>
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
            {INCIDENT_LEVELS.map((lvl) => {
              const isActive = formData.incidentLevel === lvl.value;
              return (
                <button
                  key={lvl.value}
                  type="button"
                  onClick={() => setFormData((p) => ({ ...p, incidentLevel: lvl.value }))}
                  className={`min-h-11 rounded-md border px-3.5 py-2.5 text-left transition-colors ${
                    isActive
                      ? `${lvl.bg} ${lvl.color} font-semibold`
                      : "border-line-strong bg-surface text-ink-muted hover:bg-surface-raised hover:text-ink"
                  }`}
                >
                  <p className="text-sm font-semibold leading-tight">{lvl.value}</p>
                  <p className="mt-0.5 text-2xs leading-tight text-ink-faint">{lvl.label}</p>
                </button>
              );
            })}
          </div>

          {/* 目前選擇的等級說明 */}
          <div className={`rounded-md border px-3.5 py-2.5 ${levelInfo.bg}`}>
            <p className={`text-xs font-semibold ${levelInfo.color}`}>
              目前選擇：{levelInfo.label}
              {!showInjuredPart && (
                <span className="ml-2 font-normal text-ink-muted">（免填受傷部位與失能損失日數）</span>
              )}
              {showDisabledDays && (
                <span className="ml-2 font-normal text-ink-muted">（須填寫失能損失日數供 SR 計算）</span>
              )}
              {isFatality && (
                <span className="ml-2 font-normal text-ink-muted">
                  （依法定計列 {FATALITY_LOST_DAYS.toLocaleString("zh-TW")} 損失日數並納入 FR／SR 計算）
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="border-t border-line" />

        {/* 區段二：基本事故資訊 */}
        <div className="space-y-4">
          <p className="border-l-2 border-accent pl-2.5 text-sm font-semibold text-ink">
            事故基本資訊
          </p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="廠別" required error={errors.plantId}>
              <PlantField
                value={formData.plantId}
                onChange={handleChange}
                locked={isPlantLocked}
                inputCls={inputCls}
              />
            </Field>
            <Field label="事故發生日期" required>
              <input type="date" name="incidentDate" value={formData.incidentDate} onChange={handleChange} className={inputCls} />
              {dateOutsideWeek && (
                <p className="mt-1.5 flex items-center gap-1.5 rounded-md border border-warn-line bg-warn-soft px-2.5 py-1.5 text-2xs font-medium text-warn">
                  <Icon name="alert-triangle" size={13} />
                  所選日期不屬於目前上方選定的 {reportYear} 年第 {reportWeek} 週，請確認申報週次或日期是否正確。
                </p>
              )}
            </Field>
            <Field label="事故發生時間">
              <input type="time" name="incidentTime" value={formData.incidentTime} onChange={handleChange} className={inputCls} />
            </Field>
            <Field label="發生部門 / 區域" required error={errors.department}>
              <input
                name="department"
                value={formData.department}
                onChange={handleChange}
                maxLength={100}
                className={inputCls}
                placeholder="例如：製造一課 / 倉儲區"
              />
              <QuickChips
                items={suggestions.departments}
                currentValue={formData.department}
                onSelect={(val) => setFieldValue("department", val)}
              />
            </Field>
            <Field label="危害類型" required error={errors.hazardCategory}>
              <select name="hazardCategory" value={formData.hazardCategory} onChange={handleChange} className={inputCls}>
                <option value="">— 請選擇 —</option>
                {categoryOptions.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
              {formData.hazardCategory === "其他" && (
                <input
                  type="text"
                  name="hazardCategoryCustom"
                  value={formData.hazardCategoryCustom ?? ""}
                  onChange={handleChange}
                  maxLength={100}
                  placeholder="請填寫危害類型"
                  className={`${inputCls} mt-2`}
                />
              )}
            </Field>
            <Field label="媒介物" required error={errors.agent}>
              <input
                name="agent"
                value={formData.agent}
                onChange={handleChange}
                maxLength={150}
                className={inputCls}
                placeholder="例如：堆高機、輸送帶、施工架、手工具"
              />
              <QuickChips
                items={suggestions.agents}
                currentValue={formData.agent}
                onSelect={(val) => setFieldValue("agent", val)}
              />
            </Field>
          </div>
          <Field label="事故描述" required error={errors.description}>
            <textarea
              name="description"
              rows={4}
              value={formData.description}
              onChange={handleChange}
              maxLength={2000}
              className={inputCls}
              placeholder="請描述事故經過、地點與涉及人員"
            />
          </Field>
          <Field label="根本原因">
            <textarea
              name="rootCause"
              rows={3}
              value={formData.rootCause}
              onChange={handleChange}
              maxLength={2000}
              className={inputCls}
              placeholder="例如：管理面、設備面或作業行為因素"
            />
          </Field>
        </div>

        {/* 區段三：傷亡情況（虛驚隱藏；失能才顯示失能損失日數） */}
        {showInjuredPart && (
          <div className="space-y-4 animate-fadeIn">
            <div className="border-t border-line" />
            <p className="border-l-2 border-accent pl-2.5 text-sm font-semibold text-ink">
              傷亡情況
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="受傷部位" required error={errors.injuredPart}>
                <input
                  name="injuredPart"
                  value={formData.injuredPart}
                  onChange={handleChange}
                  maxLength={150}
                  className={inputCls}
                  placeholder="例如：右手臂 / 左膝蓋 / 頭部"
                />
              </Field>
              {showDisabledDays && (
                <Field
                  label="失能損失日數 (日)"
                  required
                  error={errors.disabledDays}
                  hint="從事故次日起至復工日前的實際損失工作日（SR 計算依據，當日可復工請填 0）"
                >
                  <input
                    type="number"
                    name="disabledDays"
                    value={formData.disabledDays ?? 0}
                    onChange={handleChange}
                    min={0}
                    className={inputCls}
                    placeholder="例如：14"
                  />
                </Field>
              )}
              {isFatality && (
                <Field
                  label="法定損失日數 (日)"
                  hint="依職業安全衛生統計規定，死亡事故固定計列 6,000 日並計入 FR／SR"
                >
                  <input
                    type="text"
                    readOnly
                    value={`${FATALITY_LOST_DAYS.toLocaleString("zh-TW")} 日（自動帶入）`}
                    className={`${inputCls} cursor-not-allowed bg-surface-inset text-ink-muted`}
                  />
                </Field>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 底部送出 */}
      <div className="flex flex-col gap-3 border-t border-line bg-surface-raised px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className={`text-xs ${isUrgentLegalLevel ? "font-semibold text-danger" : "text-ink-muted"}`}>
          失能傷害或死亡事故須於 8 小時內通報勞動檢查機構（職安法第 37 條）。
        </p>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => handleSubmit(true)}
            disabled={isSubmitting}
            title="儲存這一件後保留廠別與日期，直接接著輸入下一件"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-accent-line bg-accent-soft px-4 py-2 text-sm font-semibold text-accent transition-colors hover:border-accent disabled:opacity-50"
          >
            <Icon name="plus" size={15} />
            儲存並新增下一筆
          </button>
          <button
            type="button"
            onClick={() => { if (validate()) setShowPreview(true); }}
            disabled={isSubmitting}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-accent px-6 py-2 text-sm font-semibold text-accent-fg shadow-sm transition-colors hover:bg-accent-hover disabled:opacity-50"
          >
            {isSubmitting ? "送出中…" : "預覽並送出"}
          </button>
        </div>
      </div>
    </div>
  );
}
