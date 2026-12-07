"use client";

import { Icon } from "@/components/ui/Icon";
import React, { useState, useMemo } from "react";
import { fetchApi, type ApiResponse, type CreatedRecord } from "@/lib/fetchApi";
import Link from "next/link";
import { useSystemDictionary } from "@/hooks/useSystemDictionary";
import { HAZARD_TYPE_OPTIONS, HAZARD_LEVEL_OPTIONS } from "@/data/formOptions";
import { PlantField } from "@/components/forms/PlantField";
import { getLocalISODate } from "@/lib/date-utils";
import { getPlantDictRegion } from "@/lib/plants";
import { useFormDraft } from "@/hooks/useFormDraft";
import { useFieldSuggestions } from "@/hooks/useFieldSuggestions";
import { DraftBanner } from "@/components/forms/DraftBanner";
import { PreviewModal } from "@/components/forms/PreviewModal";
import { FormField as Field } from "@/components/forms/FormField";
import { QuickChips } from "@/components/forms/QuickChips";
import {
  DraftQueuePanel,
  buildQueueStorageKey,
  useFormQueue,
  type QueuedFormItem,
} from "@/components/forms/DraftQueuePanel";
import { isDateOutsideISOWeek } from "@/lib/monthlyHoursCheck";

export interface HazardFormProps {
  defaultPlantId?: string;
  lockPlant?: boolean;
  userEmail?: string;
  reportWeek?: number;
  reportYear?: number;
  onPlantChange?: (plantId: string) => void;
  onSuccess?: (data: unknown) => void;
  onError?: (error: string) => void;
}

// ─── Wizard 步驟定義 ─────────────────────────────────────────
const STEPS = [
  { id: 1, title: "基本資訊", desc: "檢查來源、日期與人員" },
  { id: 2, title: "危害詳情", desc: "危害類型、等級與原因" },
  { id: 3, title: "改善追蹤", desc: "責任單位、對策與期限" },
];

const inputCls =
  "w-full min-h-11 rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent transition-colors";

// ─── 主元件 ─────────────────────────────────────────────────
export function HazardForm({
  defaultPlantId = "",
  lockPlant,
  userEmail = "",
  reportWeek,
  reportYear,
  onPlantChange,
  onSuccess,
  onError,
}: HazardFormProps) {
  const [initialDate] = useState(() => getLocalISODate());
  const [step, setStep] = useState(1);

  const baseline = useMemo(
    () => ({
      plantId: "",
      inspectionSource: "內部",
      inspectionDate: initialDate,
      inspectingAgency: "",
      inspectorName: "",
      hazardType: "",
      hazardTypeCustom: "",
      hazardLevel: "",
      hazardDescription: "",
      rootCause: "",
      responsibleDept: "",
      responsiblePerson: "",
      correctiveAction: "",
      preventiveAction: "",
      targetCompletionDate: "",
      actualCompletionDate: "",
      status: "待改善",
    }),
    [initialDate]
  );

  const [formData, setFormData] = useState({
    ...baseline,
    plantId: defaultPlantId === "HQ" ? "" : defaultPlantId,
  });

  // 廠區帳號（defaultPlantId 為真實廠名）鎖定廠別；
  // 總處帳號（含透過 ?plant= 帶入預設廠別）則保持可切換
  const isPlantLocked =
    lockPlant !== undefined ? lockPlant : Boolean(defaultPlantId) && defaultPlantId !== "HQ";

  // 登入資訊（session）比表單晚一步載入，首次 render 時 defaultPlantId 還是空的，
  // 而 useState 的初始值只會採用一次 —— 若不補這一段，廠區帳號的廠別會留空送出。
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
  const [queueSubmitting, setQueueSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState<{ id: string; createdAt: string } | null>(null);
  const [quickAddMsg, setQuickAddMsg] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const plantScope = formData.plantId || (defaultPlantId === "HQ" ? "" : defaultPlantId);

  // 草稿自動暫存（依帳號／廠區隔離，並比對 baseline 避免 600ms 幽靈草稿）
  const draft = useFormDraft("hazard", formData, setFormData, !submitSuccess, {
    userScope: userEmail,
    plantScope,
    baseline,
    ignoreKeys: ["plantId"],
    lockedPlantId: isPlantLocked ? defaultPlantId : undefined,
  });

  // 批次暫存佇列
  const queueKey = buildQueueStorageKey("hazard", userEmail, plantScope);
  const queue = useFormQueue<Record<string, unknown>>(queueKey);

  // 同廠常用欄位建議
  const suggestions = useFieldSuggestions(formData.plantId);

  // 字典選單（依廠區所屬區域切換台灣／大陸字典）
  const dictRegion = getPlantDictRegion(formData.plantId);
  const { options: hazardTypeOpts } = useSystemDictionary(
    "HAZARD_TYPE",
    dictRegion,
    formData.plantId || undefined
  );
  const { options: hazardLevelOpts } = useSystemDictionary(
    "HAZARD_LEVEL",
    dictRegion,
    formData.plantId || undefined
  );

  const baseTypeOptions = hazardTypeOpts.length > 0 ? hazardTypeOpts : HAZARD_TYPE_OPTIONS;
  const typeOptions = baseTypeOptions.includes("其他") ? baseTypeOptions : [...baseTypeOptions, "其他"];
  const levelOptions = hazardLevelOpts.length > 0 ? hazardLevelOpts : HAZARD_LEVEL_OPTIONS;

  const dateOutsideWeek = Boolean(
    reportYear && reportWeek && isDateOutsideISOWeek(formData.inspectionDate, reportYear, reportWeek)
  );

  const setFieldValue = (name: keyof typeof formData, value: string) => {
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

  // ─── 各步驟驗證 ──────────────────────────────────────────
  const validateStep = (s: number): boolean => {
    const e: Record<string, string> = {};
    if (s === 1) {
      if (!formData.plantId.trim())       e.plantId = "廠別為必填";
      if (!formData.inspectorName.trim()) e.inspectorName = "檢查人員姓名為必填";
      if (!formData.inspectionDate)       e.inspectionDate = "檢查日期為必填";
    }
    if (s === 2) {
      if (!formData.hazardType)               e.hazardType = "請選擇危害類型";
      if (!formData.hazardLevel)              e.hazardLevel = "請選擇危害等級";
      if (!formData.hazardDescription.trim()) e.hazardDescription = "缺失描述為必填";
    }
    if (s === 3) {
      if (!formData.responsibleDept.trim())   e.responsibleDept = "責任部門為必填";
      if (!formData.responsiblePerson.trim()) e.responsiblePerson = "責任人員為必填";
      if (formData.targetCompletionDate && formData.inspectionDate) {
        if (new Date(formData.targetCompletionDate) < new Date(formData.inspectionDate)) {
          e.targetCompletionDate = "預計完成日不能早於檢查日";
        }
      }
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const validateAllSteps = (): boolean => {
    for (const s of [1, 2, 3]) {
      if (!validateStep(s)) {
        setStep(s);
        return false;
      }
    }
    return true;
  };

  const goNext = () => {
    if (validateStep(step)) setStep((s) => s + 1);
  };
  const goPrev = () => setStep((s) => s - 1);

  const resolvedHazardType =
    formData.hazardType === "其他"
      ? (formData.hazardTypeCustom?.trim() || "其他")
      : formData.hazardType;

  const buildPayload = () => ({
    plantId: formData.plantId,
    inspectionSource: formData.inspectionSource,
    inspectionDate: formData.inspectionDate,
    inspectingAgency: formData.inspectingAgency.trim() || null,
    inspectorName: formData.inspectorName.trim(),
    hazardType: resolvedHazardType,
    hazardLevel: formData.hazardLevel,
    hazardDescription: formData.hazardDescription.trim(),
    rootCause: formData.rootCause.trim() || null,
    responsibleDept: formData.responsibleDept.trim(),
    responsiblePerson: formData.responsiblePerson.trim(),
    correctiveAction: formData.correctiveAction.trim() || null,
    preventiveAction: formData.preventiveAction.trim() || null,
    targetCompletionDate: formData.targetCompletionDate || null,
    actualCompletionDate: formData.actualCompletionDate || null,
    status: formData.status,
    reportWeek,
    reportYear,
  });

  const resetItemFieldsForNext = () => {
    setFormData((fd) => ({
      ...fd,
      hazardType: "",
      hazardTypeCustom: "",
      hazardLevel: "",
      hazardDescription: "",
      rootCause: "",
      responsibleDept: "",
      responsiblePerson: "",
      correctiveAction: "",
      preventiveAction: "",
      targetCompletionDate: "",
      actualCompletionDate: "",
      status: "待改善",
    }));
    setErrors({});
    setStep(2);
  };

  const handleAddToQueue = () => {
    if (!validateAllSteps()) return;
    const payload = buildPayload();
    const descPreview = formData.hazardDescription.trim().slice(0, 24);
    const summary = `${resolvedHazardType} · ${formData.hazardLevel} · ${formData.responsibleDept}／${formData.responsiblePerson}${descPreview ? `（${descPreview}）` : ""}`;
    queue.enqueue(summary, payload);
    draft.discardDraft();
    resetItemFieldsForNext();
    setQuickAddMsg(`已加入待送清單（目前共 ${queue.items.length + 1} 筆），可繼續輸入下一筆或整批送出`);
    setTimeout(() => setQuickAddMsg(null), 4000);
  };

  const handleEditQueuedItem = (item: QueuedFormItem) => {
    const p = item.payload;
    const rawType = String(p.hazardType ?? "");
    const inOptions = baseTypeOptions.includes(rawType);
    setFormData({
      plantId: isPlantLocked ? defaultPlantId : String(p.plantId ?? ""),
      inspectionSource: String(p.inspectionSource ?? "內部"),
      inspectionDate: String(p.inspectionDate ?? initialDate),
      inspectingAgency: String(p.inspectingAgency ?? ""),
      inspectorName: String(p.inspectorName ?? ""),
      hazardType: inOptions || !rawType ? rawType : "其他",
      hazardTypeCustom: inOptions || !rawType ? "" : rawType,
      hazardLevel: String(p.hazardLevel ?? ""),
      hazardDescription: String(p.hazardDescription ?? ""),
      rootCause: String(p.rootCause ?? ""),
      responsibleDept: String(p.responsibleDept ?? ""),
      responsiblePerson: String(p.responsiblePerson ?? ""),
      correctiveAction: String(p.correctiveAction ?? ""),
      preventiveAction: String(p.preventiveAction ?? ""),
      targetCompletionDate: String(p.targetCompletionDate ?? ""),
      actualCompletionDate: String(p.actualCompletionDate ?? ""),
      status: String(p.status ?? "待改善"),
    });
    queue.remove(item.id);
    setErrors({});
    setStep(1);
  };

  const handleSubmitQueueAll = async () => {
    if (queue.items.length === 0 || queueSubmitting) return;
    setQueueSubmitting(true);
    setErrors({});
    const remaining = [...queue.items];
    let succeeded = 0;

    try {
      while (remaining.length > 0) {
        const current = remaining[0];
        const body = {
          ...current.payload,
          reportWeek: current.payload.reportWeek ?? reportWeek,
          reportYear: current.payload.reportYear ?? reportYear,
        };
        const result = await fetchApi<ApiResponse<CreatedRecord>>("/api/hazard-inspections", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!result.success) {
          throw new Error(result.error || "儲存失敗");
        }
        remaining.shift();
        succeeded += 1;
        queue.replaceItems([...remaining]);
        onSuccess?.(result.data);
      }
      setQuickAddMsg(`已整批確認送出 ${succeeded} 筆安衛檢查缺失紀錄`);
      setTimeout(() => setQuickAddMsg(null), 5000);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "網路連線異常";
      const prefix = succeeded > 0 ? `已成功送出 ${succeeded} 筆，後續項目送出失敗：` : "整批送出失敗：";
      setErrors({ _global: `${prefix}${errMsg}（未送出的 ${remaining.length} 筆仍保留於待送清單）` });
      onError?.(errMsg);
    } finally {
      setQueueSubmitting(false);
    }
  };

  /**
   * 送出表單。
   * keepGoing = true 時（「儲存並新增下一筆」）不切到成功畫面，
   * 而是清空內容欄位、保留廠別與檢查資訊，方便同一次巡檢連續輸入多筆缺失。
   */
  const handleSubmit = async (keepGoing = false) => {
    if (!validateStep(3)) return;
    setIsSubmitting(true);
    try {
      const payload = buildPayload();
      const result = await fetchApi<ApiResponse<CreatedRecord>>("/api/hazard-inspections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (result.success) {
        draft.discardDraft();
        if (keepGoing) {
          resetItemFieldsForNext();
          setQuickAddMsg(`已儲存第 ${result.data.id.slice(-6)} 筆，可接續輸入下一筆`);
          setTimeout(() => setQuickAddMsg(null), 4000);
          onSuccess?.(result.data);
          return;
        }
        setSubmittedRecord({ id: result.data.id, createdAt: result.data.createdAt });
        setSubmitSuccess(true);
        onSuccess?.(result.data);
      } else {
        setErrors({ _global: result.error || "儲存失敗，請稍後再試" });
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

  // ─── 送出成功畫面 ─────────────────────────────────────────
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
        <h3 className="text-lg font-bold text-ink">已送出安衛檢查缺失紀錄</h3>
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
              setStep(1);
              setFormData((fd) => ({ ...fd, hazardDescription: "", rootCause: "", correctiveAction: "", preventiveAction: "" }));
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

  const previewSections = [
    {
      title: "基本資訊",
      rows: [
        { label: "廠別", value: formData.plantId },
        { label: "檢查來源", value: formData.inspectionSource === "內部" ? "內部巡檢" : "外部稽核 / 勞動檢查" },
        { label: "檢查日期", value: formData.inspectionDate },
        ...(formData.inspectionSource !== "內部"
          ? [{ label: "檢查機構 / 單位", value: formData.inspectingAgency }]
          : []),
        { label: "檢查人員", value: formData.inspectorName },
      ],
    },
    {
      title: "危害詳情",
      rows: [
        { label: "危害類型", value: resolvedHazardType, emphasis: true },
        { label: "危害等級", value: formData.hazardLevel, emphasis: true },
        { label: "缺失描述", value: formData.hazardDescription },
        { label: "根本原因", value: formData.rootCause },
      ],
    },
    {
      title: "改善追蹤",
      rows: [
        { label: "責任部門", value: formData.responsibleDept },
        { label: "責任人員", value: formData.responsiblePerson },
        { label: "預計完成日", value: formData.targetCompletionDate },
        { label: "改善狀態", value: formData.status, emphasis: true },
        { label: "矯正措施", value: formData.correctiveAction },
        { label: "預防措施", value: formData.preventiveAction },
      ],
    },
  ];

  return (
    <div className="space-y-4">
      <DraftQueuePanel
        storageKey={queueKey}
        items={queue.items}
        onRemove={queue.remove}
        onEdit={handleEditQueuedItem}
        onSubmitAll={handleSubmitQueueAll}
        submitting={queueSubmitting}
      />

      <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
        {showPreview && (
          <PreviewModal
            title="安衛檢查缺失紀錄 — 送出前確認"
            sections={previewSections}
            isSubmitting={isSubmitting}
            onCancel={() => setShowPreview(false)}
            onConfirm={() => { setShowPreview(false); handleSubmit(false); }}
            confirmLabel="確認送出缺失紀錄"
          />
        )}

        {/* ── Wizard 頂部步驟條 ── */}
        <div className="border-b border-line bg-surface-raised px-6 py-4">
          <div className="flex items-center justify-between gap-2">
            {STEPS.map((s, i) => {
              const isActive   = step === s.id;
              const isComplete = step > s.id;
              return (
                <React.Fragment key={s.id}>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                        isComplete
                          ? "bg-ok text-accent-fg"
                          : isActive
                          ? "bg-accent text-accent-fg"
                          : "border border-line-strong bg-surface text-ink-faint"
                      }`}
                    >
                      {isComplete ? <Icon name="check" size={14} /> : s.id}
                    </div>
                    <div className="hidden sm:block">
                      <p className={`text-xs font-semibold leading-tight ${isActive || isComplete ? "text-ink" : "text-ink-faint"}`}>
                        步驟 {s.id}：{s.title}
                      </p>
                      <p className="text-2xs leading-tight text-ink-faint">{s.desc}</p>
                    </div>
                  </div>
                  {i < STEPS.length - 1 && (
                    <div className={`h-0.5 flex-1 transition-colors ${step > s.id ? "bg-ok" : "bg-line"}`} />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* ── 草稿提示 ── */}
        <DraftBanner draft={draft} />

        {/* ── 連續新增／批次送出提示 ── */}
        {quickAddMsg && (
          <div className="mx-6 mt-4 rounded-md border border-ok-line bg-ok-soft px-4 py-3 text-xs font-semibold text-ok animate-fadeIn">
            {quickAddMsg}
          </div>
        )}

        {/* ── 全域錯誤 ── */}
        {errors._global && (
          <div className="mx-6 mt-4 rounded-md border border-danger-line bg-danger-soft px-4 py-3 text-xs font-medium text-danger">
            {errors._global}
          </div>
        )}

        {/* ── 步驟 1：基本資訊 ── */}
        {step === 1 && (
          <div className="p-6 space-y-5 animate-fadeIn">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="廠別" required error={errors.plantId}>
                <PlantField
                  value={formData.plantId}
                  onChange={handleChange}
                  locked={isPlantLocked}
                  inputCls={inputCls}
                />
              </Field>
              <Field label="檢查來源" required>
                <select name="inspectionSource" value={formData.inspectionSource} onChange={handleChange} className={inputCls}>
                  <option value="內部">內部巡檢</option>
                  <option value="外部">外部稽核 / 勞動檢查</option>
                </select>
              </Field>
              <Field label="檢查日期" required error={errors.inspectionDate}>
                <input type="date" name="inspectionDate" value={formData.inspectionDate} onChange={handleChange} className={inputCls} />
                {dateOutsideWeek && (
                  <p className="mt-1.5 flex items-center gap-1.5 rounded-md border border-warn-line bg-warn-soft px-2.5 py-1.5 text-2xs font-medium text-warn">
                    <Icon name="alert-triangle" size={13} />
                    所選日期不屬於目前上方選定的 {reportYear} 年第 {reportWeek} 週，請確認申報週次或日期是否正確。
                  </p>
                )}
              </Field>
              {formData.inspectionSource !== "內部" && (
                <Field label="檢查機構 / 單位">
                  <input
                    name="inspectingAgency"
                    value={formData.inspectingAgency}
                    onChange={handleChange}
                    maxLength={150}
                    className={inputCls}
                    placeholder="如：勞動部北區勞動檢查所"
                  />
                </Field>
              )}
              <Field label="檢查人員姓名" required error={errors.inspectorName}>
                <input
                  name="inspectorName"
                  value={formData.inspectorName}
                  onChange={handleChange}
                  maxLength={100}
                  className={inputCls}
                  placeholder="請輸入執行檢查的人員姓名"
                />
                <QuickChips
                  items={suggestions.inspectors}
                  currentValue={formData.inspectorName}
                  onSelect={(val) => setFieldValue("inspectorName", val)}
                />
              </Field>
            </div>
          </div>
        )}

        {/* ── 步驟 2：危害詳情 ── */}
        {step === 2 && (
          <div className="p-6 space-y-5 animate-fadeIn">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="危害類型" required error={errors.hazardType}>
                <select name="hazardType" value={formData.hazardType} onChange={handleChange} className={inputCls}>
                  <option value="">— 請選擇危害類型 —</option>
                  {typeOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
                {formData.hazardType === "其他" && (
                  <input
                    type="text"
                    name="hazardTypeCustom"
                    value={formData.hazardTypeCustom ?? ""}
                    onChange={handleChange}
                    maxLength={100}
                    placeholder="請填寫危害類型"
                    className={`${inputCls} mt-2`}
                  />
                )}
              </Field>
              <Field label="危害等級" required error={errors.hazardLevel}>
                <select name="hazardLevel" value={formData.hazardLevel} onChange={handleChange} className={inputCls}>
                  <option value="">— 請選擇危害等級 —</option>
                  {levelOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </Field>
            </div>
            <Field label="缺失 / 危害情形描述" required error={errors.hazardDescription}>
              <textarea
                name="hazardDescription"
                rows={4}
                value={formData.hazardDescription}
                onChange={handleChange}
                maxLength={2000}
                className={inputCls}
                placeholder="請描述現場發現的不安全動作、設備缺失與具體位置"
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
                placeholder="例如：管理疏失、設備老化、人員訓練不足"
              />
            </Field>
          </div>
        )}

        {/* ── 步驟 3：改善追蹤 ── */}
        {step === 3 && (
          <div className="p-6 space-y-5 animate-fadeIn">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="責任部門" required error={errors.responsibleDept}>
                <input
                  name="responsibleDept"
                  value={formData.responsibleDept}
                  onChange={handleChange}
                  maxLength={100}
                  className={inputCls}
                  placeholder="例如：製造一課 / 廠務課"
                />
                <QuickChips
                  items={suggestions.departments}
                  currentValue={formData.responsibleDept}
                  onSelect={(val) => setFieldValue("responsibleDept", val)}
                />
              </Field>
              <Field label="責任人員" required error={errors.responsiblePerson}>
                <input
                  name="responsiblePerson"
                  value={formData.responsiblePerson}
                  onChange={handleChange}
                  maxLength={100}
                  className={inputCls}
                  placeholder="請輸入負責改善的主管姓名"
                />
                <QuickChips
                  items={suggestions.responsiblePersons}
                  currentValue={formData.responsiblePerson}
                  onSelect={(val) => setFieldValue("responsiblePerson", val)}
                />
              </Field>
              <Field
                label="預計完成日期"
                hint="超過期限未結案將列入逾期提醒"
                error={errors.targetCompletionDate}
              >
                <input type="date" name="targetCompletionDate" value={formData.targetCompletionDate} onChange={handleChange} min={formData.inspectionDate} className={inputCls} />
              </Field>
              <Field label="改善狀態" required>
                <select name="status" value={formData.status} onChange={handleChange} className={inputCls}>
                  <option value="待改善">待改善</option>
                  <option value="改善中">改善中</option>
                  <option value="已結案">已結案</option>
                </select>
              </Field>
            </div>
            <Field label="矯正措施">
              <textarea
                name="correctiveAction"
                rows={3}
                value={formData.correctiveAction}
                onChange={handleChange}
                maxLength={2000}
                className={inputCls}
                placeholder="請填寫立即性矯正措施"
              />
            </Field>
            <Field label="預防措施">
              <textarea
                name="preventiveAction"
                rows={3}
                value={formData.preventiveAction}
                onChange={handleChange}
                maxLength={2000}
                className={inputCls}
                placeholder="請填寫避免再發生的預防措施"
              />
            </Field>
          </div>
        )}

        {/* ── 底部導覽按鈕 ── */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-raised px-6 py-4">
          <div className="text-xs text-ink-faint">
            步驟 <span className="font-semibold text-ink-muted">{step}</span> / {STEPS.length}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {step > 1 && (
              <button
                type="button"
                onClick={goPrev}
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-line-strong bg-surface px-4 py-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-surface-inset hover:text-ink"
              >
                ← 上一步
              </button>
            )}
            {step < STEPS.length ? (
              <button
                type="button"
                onClick={goNext}
                className="inline-flex min-h-11 items-center justify-center rounded-md bg-accent px-5 py-2 text-sm font-semibold text-accent-fg shadow-sm transition-colors hover:bg-accent-hover"
              >
                下一步 →
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleAddToQueue}
                  disabled={isSubmitting || queueSubmitting}
                  title="先將這筆暫存在本機待送清單，現場多筆巡檢完後一次整批送出"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-4 py-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-surface-inset hover:text-ink disabled:opacity-50"
                >
                  <Icon name="inbox" size={15} />
                  加入待送清單
                </button>
                <button
                  type="button"
                  onClick={() => handleSubmit(true)}
                  disabled={isSubmitting || queueSubmitting}
                  title="儲存這一筆後保留廠別與檢查資訊，直接接著輸入下一筆"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-accent-line bg-accent-soft px-4 py-2 text-sm font-semibold text-accent transition-colors hover:border-accent disabled:opacity-50"
                >
                  <Icon name="plus" size={15} />
                  儲存並新增下一筆
                </button>
                <button
                  type="button"
                  onClick={() => { if (validateStep(3)) setShowPreview(true); }}
                  disabled={isSubmitting || queueSubmitting}
                  className="inline-flex min-h-11 items-center justify-center rounded-md bg-accent px-5 py-2 text-sm font-semibold text-accent-fg shadow-sm transition-colors hover:bg-accent-hover disabled:opacity-50"
                >
                  {isSubmitting ? "送出中…" : "預覽並送出"}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
