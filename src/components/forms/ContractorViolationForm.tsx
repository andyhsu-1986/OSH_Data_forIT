"use client";

import { Icon } from "@/components/ui/Icon";
import React, { useState, useRef, useEffect, useMemo } from "react";
import { fetchApi, type ApiResponse, type CreatedRecord } from "@/lib/fetchApi";
import Link from "next/link";
import { useSystemDictionary } from "@/hooks/useSystemDictionary";
import { ACTION_TAKEN_OPTIONS } from "@/data/formOptions";
import { PlantField } from "@/components/forms/PlantField";
import { getLocalISODate } from "@/lib/date-utils";
import { getPlantDictRegion } from "@/lib/plants";
import { isSameContractor } from "@/lib/contractorKey";
import { formatPlantFine, getPlantCurrency, isFineAction } from "@/lib/contractorRules";
import { useFormDraft } from "@/hooks/useFormDraft";
import { useFieldSuggestions } from "@/hooks/useFieldSuggestions";
import { normalizeSuggestionPlant } from "@/lib/fieldSuggestionsScope";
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

export interface ContractorViolationFormProps {
  defaultPlantId?: string;
  lockPlant?: boolean;
  userEmail?: string;
  reportWeek?: number;
  reportYear?: number;
  onPlantChange?: (plantId: string) => void;
  onSuccess?: (data: unknown) => void;
  onError?: (error: string) => void;
}

interface ContractorSuggestion {
  name: string;
  count: number;
  hasSevereHistory?: boolean;
}

const inputCls =
  "w-full min-h-11 rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent transition-colors";

export function ContractorViolationForm({
  defaultPlantId = "",
  lockPlant,
  userEmail = "",
  reportWeek,
  reportYear,
  onPlantChange,
  onSuccess,
  onError,
}: ContractorViolationFormProps) {
  const [initialDate] = useState(() => getLocalISODate());

  // 本廠已用過的承攬商名稱，依單一廠區切開提示，並檢核重大處分歷史
  const [loadedContractors, setLoadedContractors] = useState<{
    plantId: string;
    items: ContractorSuggestion[];
  } | null>(null);

  const baseline = useMemo(
    () => ({
      plantId: "",
      violationDate: initialDate,
      contractorName: "",
      contractorWorkArea: "",
      violationDetail: "",
      actionTaken: "口頭警告",
      actionTakenCustom: "",
      fineAmount: "",
      improvementPlan: "",
      improvementDeadline: "",
    }),
    [initialDate]
  );

  const [formData, setFormData] = useState({
    ...baseline,
    plantId: defaultPlantId === "HQ" ? "" : defaultPlantId,
  });

  const suggestionPlant = normalizeSuggestionPlant(formData.plantId);

  useEffect(() => {
    if (!suggestionPlant) return;
    let alive = true;
    fetchApi<{ success: boolean; data: ContractorSuggestion[] }>(
      `/api/contractor-violations/suggestions?plantId=${encodeURIComponent(suggestionPlant)}`
    )
      .then((json) => {
        if (alive && json.success && Array.isArray(json.data)) {
          setLoadedContractors({ plantId: suggestionPlant, items: json.data });
        }
      })
      .catch(() => { /* 輔助功能，失敗不打擾使用者 */ });
    return () => { alive = false; };
  }, [suggestionPlant]);

  const contractorSuggestions = useMemo(
    () =>
      suggestionPlant && loadedContractors?.plantId === suggestionPlant
        ? loadedContractors.items
        : [],
    [suggestionPlant, loadedContractors]
  );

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
  const [queueSubmitting, setQueueSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState<{ id: string; createdAt: string } | null>(null);

  const plantScope = formData.plantId || (defaultPlantId === "HQ" ? "" : defaultPlantId);

  // 草稿自動暫存（依帳號／廠區隔離，並比對 baseline 消除幽靈草稿）
  const draft = useFormDraft("violation", formData, setFormData, !submitSuccess, {
    userScope: userEmail,
    plantScope,
    baseline,
    ignoreKeys: ["plantId"],
    lockedPlantId: isPlantLocked ? defaultPlantId : undefined,
  });

  // 批次暫存佇列
  const queueKey = buildQueueStorageKey("violation", userEmail, plantScope);
  const queue = useFormQueue<Record<string, unknown>>(queueKey);

  // 同廠常用欄位建議
  const suggestions = useFieldSuggestions(formData.plantId);

  const [quickAddMsg, setQuickAddMsg] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 依廠區區域取得處置措施字典
  const dictRegion = getPlantDictRegion(formData.plantId);
  const { options: actionOpts } = useSystemDictionary(
    "ACTION_TAKEN",
    dictRegion,
    formData.plantId || undefined
  );
  const baseActionOptions = actionOpts.length > 0 ? actionOpts : ACTION_TAKEN_OPTIONS;
  const actionOptions = baseActionOptions.includes("其他") ? baseActionOptions : [...baseActionOptions, "其他"];

  // 條件邏輯：處置含「罰款／罰金（相容簡體罚款／罚金）」才顯示金額，並依廠區自動標示新台幣／人民幣
  const showFineAmount = isFineAction(formData.actionTaken);
  const currency = getPlantCurrency(formData.plantId);

  // 重大違規歷史警示（使用與後端一致的承攬商正規化比對鍵）
  const hasSevereContractorHistory = useMemo(() => {
    const trimmed = formData.contractorName.trim();
    if (!trimmed) return false;
    return contractorSuggestions.some(
      (s) => s.hasSevereHistory === true && isSameContractor(s.name, trimmed)
    );
  }, [formData.contractorName, contractorSuggestions]);

  const dateOutsideWeek = Boolean(
    reportYear && reportWeek && isDateOutsideISOWeek(formData.violationDate, reportYear, reportWeek)
  );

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
    if (!formData.contractorName.trim()) e.contractorName = "承攬商名稱為必填";
    if (!formData.violationDetail.trim()) e.violationDetail = "違規情形描述為必填";
    if (showFineAmount) {
      const amt = parseFloat(formData.fineAmount);
      if (!formData.fineAmount || isNaN(amt) || amt <= 0)
        e.fineAmount = "選擇罰款時，罰款金額必填且須大於 0";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const resolvedAction =
    formData.actionTaken === "其他"
      ? (formData.actionTakenCustom?.trim() || "其他")
      : formData.actionTaken;

  const buildPayload = () => ({
    plantId: formData.plantId,
    violationDate: formData.violationDate,
    contractorName: formData.contractorName.trim(),
    workArea: formData.contractorWorkArea.trim() || null,
    violationDetail: formData.violationDetail.trim(),
    actionTaken: resolvedAction,
    fineAmount: showFineAmount ? parseFloat(formData.fineAmount) : null,
    improvementPlan: formData.improvementPlan.trim() || null,
    improvementDeadline: formData.improvementDeadline || null,
    reportWeek,
    reportYear,
  });

  const resetForNext = () => {
    setFormData((fd) => ({
      ...fd,
      contractorName: "",
      contractorWorkArea: "",
      violationDetail: "",
      actionTakenCustom: "",
      fineAmount: "",
      improvementPlan: "",
      improvementDeadline: "",
    }));
    setErrors({});
  };

  const showToast = (msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setQuickAddMsg(msg);
    toastTimerRef.current = setTimeout(() => setQuickAddMsg(null), 4000);
  };

  const handleAddToQueue = () => {
    if (!validate()) return;
    const payload = buildPayload();
    const summary = `${formData.contractorName.trim()} · ${resolvedAction}${payload.workArea ? ` · ${payload.workArea}` : ""}`;
    queue.enqueue(summary, payload);
    draft.discardDraft();
    resetForNext();
    showToast(`已加入待送清單（目前共 ${queue.items.length + 1} 筆），可繼續輸入下一筆或整批送出`);
  };

  const handleEditQueuedItem = (item: QueuedFormItem) => {
    const p = item.payload;
    const rawAction = String(p.actionTaken ?? "口頭警告");
    const inOptions = baseActionOptions.includes(rawAction);
    setFormData({
      plantId: isPlantLocked ? defaultPlantId : String(p.plantId ?? ""),
      violationDate: String(p.violationDate ?? initialDate),
      contractorName: String(p.contractorName ?? ""),
      contractorWorkArea: String(p.workArea ?? ""),
      violationDetail: String(p.violationDetail ?? ""),
      actionTaken: inOptions ? rawAction : "其他",
      actionTakenCustom: inOptions ? "" : rawAction,
      fineAmount: p.fineAmount != null ? String(p.fineAmount) : "",
      improvementPlan: String(p.improvementPlan ?? ""),
      improvementDeadline: String(p.improvementDeadline ?? ""),
    });
    queue.remove(item.id);
    setErrors({});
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
        const result = await fetchApi<ApiResponse<CreatedRecord>>("/api/contractor-violations", {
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
      showToast(`已整批確認送出 ${succeeded} 筆承攬商違規紀錄`);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "網路連線異常";
      const prefix = succeeded > 0 ? `已成功送出 ${succeeded} 筆，後續項目送出失敗：` : "整批送出失敗：";
      setErrors({ _global: `${prefix}${errMsg}（未送出的 ${remaining.length} 筆仍保留於待送清單）` });
      onError?.(errMsg);
    } finally {
      setQueueSubmitting(false);
    }
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setIsSubmitting(true);
    try {
      const result = await fetchApi<ApiResponse<CreatedRecord>>("/api/contractor-violations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload()),
      });
      if (result.success) {
        draft.discardDraft();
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

  // 送出並立即重置表單（連續新增模式）
  const handleSubmitAndNew = async () => {
    if (!validate()) return;
    setIsSubmitting(true);
    try {
      const result = await fetchApi<ApiResponse<CreatedRecord>>("/api/contractor-violations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload()),
      });
      if (result.success) {
        resetForNext();
        draft.discardDraft();
        showToast(`已儲存第 ${result.data.id.slice(-6)} 筆，可接續輸入下一筆`);
        onSuccess?.(result.data);
      } else {
        setErrors({ _global: result.error || "儲存失敗，請稍後再試" });
      }
    } catch (err: unknown) {
      setErrors({ _global: err instanceof Error ? err.message : "網路連線異常" });
    } finally {
      setIsSubmitting(false);
    }
  };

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
        <h3 className="text-lg font-bold text-ink">已送出承攬商違規紀錄</h3>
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
              resetForNext();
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
      title: "違規基本資料",
      rows: [
        { label: "廠別", value: formData.plantId },
        { label: "違規日期", value: formData.violationDate },
        { label: "承攬商名稱", value: formData.contractorName, emphasis: true },
        { label: "施工區域", value: formData.contractorWorkArea },
      ],
    },
    {
      title: "違規內容與處置",
      rows: [
        { label: "違規事項", value: formData.violationDetail },
        { label: "處置措施", value: resolvedAction, emphasis: true },
        ...(showFineAmount
          ? [{ label: `罰款金額 (${currency.label})`, value: formatPlantFine(formData.fineAmount, formData.plantId), emphasis: true }]
          : []),
        { label: "改善計畫", value: formData.improvementPlan },
        { label: "改善期限", value: formData.improvementDeadline },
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
            title="承攬商違規紀錄 — 送出前確認"
            sections={previewSections}
            isSubmitting={isSubmitting}
            onCancel={() => setShowPreview(false)}
            onConfirm={() => { setShowPreview(false); handleSubmit(); }}
            confirmLabel="確認送出違規紀錄"
          />
        )}

        {/* 頂部標頭 */}
        <div className="border-b border-line bg-surface-raised px-6 py-4">
          <h3 className="text-base font-semibold text-ink">承攬商違規紀錄</h3>
        </div>

        {/* ── 草稿提示 ── */}
        <DraftBanner draft={draft} />

        {/* ── 連續新增／批次送出提示 ── */}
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
          {/* 區段一：基本資訊 */}
          <div className="space-y-4">
            <p className="border-l-2 border-accent pl-2.5 text-sm font-semibold text-ink">
              承攬商基本資訊
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="違規日期" required>
                <input type="date" name="violationDate" value={formData.violationDate} onChange={handleChange} className={inputCls} />
                {dateOutsideWeek && (
                  <p className="mt-1.5 flex items-center gap-1.5 rounded-md border border-warn-line bg-warn-soft px-2.5 py-1.5 text-2xs font-medium text-warn">
                    <Icon name="alert-triangle" size={13} />
                    所選日期不屬於目前上方選定的 {reportYear} 年第 {reportWeek} 週，請確認申報週次或日期是否正確。
                  </p>
                )}
              </Field>
              <Field label="廠別" required error={errors.plantId}>
                <PlantField
                  value={formData.plantId}
                  onChange={handleChange}
                  locked={isPlantLocked}
                  inputCls={inputCls}
                />
              </Field>
              <Field label="承攬商名稱" required error={errors.contractorName}>
                <input
                  name="contractorName"
                  value={formData.contractorName}
                  onChange={handleChange}
                  maxLength={150}
                  className={inputCls}
                  list="contractor-suggestions"
                  autoComplete="off"
                  placeholder="請輸入承攬商公司全名（可從既有名稱選取）"
                />
                <datalist id="contractor-suggestions">
                  {contractorSuggestions.map((s) => (
                    <option key={s.name} value={s.name}>
                      {`已使用 ${s.count} 次${s.hasSevereHistory ? "（曾有重大處分）" : ""}`}
                    </option>
                  ))}
                </datalist>
                {hasSevereContractorHistory && (
                  <div
                    role="alert"
                    className="mt-2 flex items-start gap-2 rounded-md border border-danger-line bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger"
                  >
                    <Icon name="alert-triangle" size={15} className="mt-0.5 shrink-0" />
                    <span>
                      此承攬商在集團紀錄中曾有「停工改善」或「終止承攬合約」處分，請留意進廠資格與現場管控。
                    </span>
                  </div>
                )}
              </Field>
              <Field label="違規作業區域">
                <input
                  name="contractorWorkArea"
                  value={formData.contractorWorkArea}
                  onChange={handleChange}
                  maxLength={200}
                  className={inputCls}
                  placeholder="例如：B棟三樓 / 廠外工地"
                />
                <QuickChips
                  items={suggestions.workAreas}
                  currentValue={formData.contractorWorkArea}
                  onSelect={(val) => {
                    setFormData((p) => ({ ...p, contractorWorkArea: val }));
                    setErrors((p) => ({ ...p, contractorWorkArea: "" }));
                  }}
                />
              </Field>
            </div>
          </div>

          <div className="border-t border-line" />

          {/* 區段二：違規與處置 */}
          <div className="space-y-4">
            <p className="border-l-2 border-accent pl-2.5 text-sm font-semibold text-ink">
              違規情形與處置措施
            </p>
            <Field label="違規情形描述" required error={errors.violationDetail}>
              <textarea
                name="violationDetail"
                rows={4}
                value={formData.violationDetail}
                onChange={handleChange}
                maxLength={2000}
                className={inputCls}
                placeholder="請描述承攬商違規情形、發生原因與涉及人員"
              />
            </Field>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="處置措施" required error={errors.actionTaken}>
                <select name="actionTaken" value={formData.actionTaken} onChange={handleChange} className={inputCls}>
                  {actionOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
                {formData.actionTaken === "其他" && (
                  <input
                    type="text"
                    name="actionTakenCustom"
                    value={formData.actionTakenCustom ?? ""}
                    onChange={handleChange}
                    maxLength={100}
                    placeholder="請填寫其他處置措施"
                    className={`${inputCls} mt-2`}
                  />
                )}
              </Field>

              {/* 條件渲染：僅「罰款／罰金（繁簡皆支援）」時顯示，幣別依廠區自動切換 NT$ / RMB */}
              {showFineAmount && (
                <Field
                  label={`罰款金額 (${currency.label})`}
                  required
                  error={errors.fineAmount}
                  hint={`罰款金額須大於 0 元（${currency.label}）`}
                >
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-muted">
                      {currency.symbol}
                    </span>
                    <input
                      type="number"
                      name="fineAmount"
                      value={formData.fineAmount}
                      onChange={handleChange}
                      min="1"
                      className={`${inputCls} pl-12 ${errors.fineAmount ? "border-danger ring-1 ring-danger" : ""}`}
                      placeholder="0"
                    />
                  </div>
                </Field>
              )}
            </div>
          </div>

          <div className="border-t border-line" />

          {/* 區段三：改善計畫 */}
          <div className="space-y-4">
            <p className="border-l-2 border-accent pl-2.5 text-sm font-semibold text-ink">
              改善計畫與追蹤
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="改善計畫說明">
                <textarea
                  name="improvementPlan"
                  rows={3}
                  value={formData.improvementPlan}
                  onChange={handleChange}
                  maxLength={2000}
                  className={inputCls}
                  placeholder="請填寫承攬商提出的改善措施"
                />
              </Field>
              <Field label="改善完成期限">
                <input type="date" name="improvementDeadline" value={formData.improvementDeadline} onChange={handleChange} min={formData.violationDate} className={inputCls} />
              </Field>
            </div>
          </div>
        </div>

        {/* 底部送出 */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line bg-surface-raised px-6 py-4">
          <button
            type="button"
            onClick={handleAddToQueue}
            disabled={isSubmitting || queueSubmitting}
            title="先將這筆暫存在本機待送清單，巡檢結束後一次整批送出"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-4 py-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-surface-inset hover:text-ink disabled:opacity-50"
          >
            <Icon name="inbox" size={15} />
            加入待送清單
          </button>
          <button
            type="button"
            onClick={handleSubmitAndNew}
            disabled={isSubmitting || queueSubmitting}
            title="儲存這一筆後保留廠別與日期，直接接著輸入下一筆"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-accent-line bg-accent-soft px-4 py-2 text-sm font-semibold text-accent transition-colors hover:border-accent disabled:opacity-50"
          >
            <Icon name="plus" size={15} />
            儲存並新增下一筆
          </button>
          <button
            type="button"
            onClick={() => { if (validate()) setShowPreview(true); }}
            disabled={isSubmitting || queueSubmitting}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-accent px-6 py-2 text-sm font-semibold text-accent-fg shadow-sm transition-colors hover:bg-accent-hover disabled:opacity-50"
          >
            {isSubmitting ? "送出中…" : "預覽並送出"}
          </button>
        </div>
      </div>
    </div>
  );
}
