"use client";

import { Icon } from "@/components/ui/Icon";
import React, { useState, useMemo } from "react";
import { fetchApi, type ApiResponse, type CreatedRecord } from "@/lib/fetchApi";
import Link from "next/link";
import { useSystemDictionary } from "@/hooks/useSystemDictionary";
import {
  TRAINING_TOPIC_OPTIONS,
  TRAINING_AUDIENCE_OPTIONS,
  DEFAULT_TRAINING_AUDIENCE,
} from "@/data/formOptions";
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

export interface TrainingFormProps {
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

export function TrainingForm({
  defaultPlantId = "",
  lockPlant,
  userEmail = "",
  reportWeek,
  reportYear,
  onPlantChange,
  onSuccess,
  onError,
}: TrainingFormProps) {
  const [initialDate] = useState(() => getLocalISODate());

  const baseline = useMemo(
    () => ({
      plantId: "",
      targetAudience: DEFAULT_TRAINING_AUDIENCE as string,
      trainingDate: initialDate,
      trainingTopic: "一般安全衛生教育訓練",
      trainingTopicCustom: "",
      trainingContent: "",
      organizingDept: "",
      attendeeCount: 10,
      durationHours: 2,
      trainer: "",
      trainingLocation: "",
    }),
    [initialDate]
  );

  const [formData, setFormData] = useState({
    ...baseline,
    plantId: defaultPlantId === "HQ" ? "" : defaultPlantId,
  });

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
  const [quickAddMsg, setQuickAddMsg] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const plantScope = formData.plantId || (defaultPlantId === "HQ" ? "" : defaultPlantId);

  // 草稿自動暫存（依帳號／廠區隔離，並比對 baseline 消除幽靈草稿）
  const draft = useFormDraft("training", formData, setFormData, !submitSuccess, {
    userScope: userEmail,
    plantScope,
    baseline,
    ignoreKeys: ["plantId"],
    lockedPlantId: isPlantLocked ? defaultPlantId : undefined,
  });

  // 批次暫存佇列
  const queueKey = buildQueueStorageKey("training", userEmail, plantScope);
  const queue = useFormQueue<Record<string, unknown>>(queueKey);

  // 同廠常用欄位建議
  const suggestions = useFieldSuggestions(formData.plantId);

  // 依廠區區域取得教育訓練主題字典
  const dictRegion = getPlantDictRegion(formData.plantId);
  const { options: topicOpts } = useSystemDictionary(
    "TRAINING_TOPIC",
    dictRegion,
    formData.plantId || undefined
  );
  const baseTopicOptions = topicOpts.length > 0 ? topicOpts : TRAINING_TOPIC_OPTIONS;
  const topicOptions = baseTopicOptions.includes("其他")
    ? baseTopicOptions
    : [...baseTopicOptions, "其他"];

  // ── 系統自動計算總人時（唯讀，禁止手動輸入）──────────────
  const totalManHours = useMemo(
    () => formData.attendeeCount * formData.durationHours,
    [formData.attendeeCount, formData.durationHours]
  );

  const dateOutsideWeek = Boolean(
    reportYear && reportWeek && isDateOutsideISOWeek(formData.trainingDate, reportYear, reportWeek)
  );

  const setFieldValue = (name: "organizingDept" | "trainer" | "trainingLocation", value: string) => {
    setFormData((p) => ({ ...p, [name]: value }));
    setErrors((p) => ({ ...p, [name]: "" }));
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value, type } = e.target;
    setFormData((p) => ({
      ...p,
      [name]: type === "number" ? Number(value) : value,
    }));
    setErrors((p) => ({ ...p, [name]: "" }));
  };

  const validate = (): boolean => {
    const e: Record<string, string> = {};
    if (!formData.plantId.trim()) e.plantId = "廠別為必填";
    if (!formData.trainingTopic) e.trainingTopic = "請選擇訓練主題";
    if (!formData.organizingDept.trim()) e.organizingDept = "主辦部門為必填";
    if (formData.attendeeCount <= 0) e.attendeeCount = "參訓人數須大於 0";
    if (formData.durationHours <= 0) e.durationHours = "訓練時數須大於 0";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const resolvedTopic =
    formData.trainingTopic === "其他"
      ? (formData.trainingTopicCustom?.trim() || "其他")
      : formData.trainingTopic;

  const buildPayload = () => ({
    plantId: formData.plantId,
    targetAudience: formData.targetAudience,
    trainingDate: formData.trainingDate,
    trainingTopic: resolvedTopic,
    trainingContent: formData.trainingContent.trim() || null,
    organizingDept: formData.organizingDept.trim(),
    trainer: formData.trainer.trim() || null,
    trainingLocation: formData.trainingLocation.trim() || null,
    attendeeCount: formData.attendeeCount,
    durationHours: formData.durationHours,
    totalManHours,
    reportWeek,
    reportYear,
  });

  const resetForNext = () => {
    setFormData((fd) => ({
      ...fd,
      trainingTopicCustom: "",
      trainingContent: "",
      trainer: "",
      trainingLocation: "",
    }));
    setErrors({});
  };

  const handleAddToQueue = () => {
    if (!validate()) return;
    const payload = buildPayload();
    const summary = `${resolvedTopic} · ${formData.organizingDept.trim()} · ${formData.attendeeCount} 人 × ${formData.durationHours} hr（${totalManHours} 人時）`;
    queue.enqueue(summary, payload);
    draft.discardDraft();
    resetForNext();
    setQuickAddMsg(`已加入待送清單（目前共 ${queue.items.length + 1} 筆），可繼續輸入下一場或整批送出`);
    setTimeout(() => setQuickAddMsg(null), 4000);
  };

  const handleEditQueuedItem = (item: QueuedFormItem) => {
    const p = item.payload;
    const rawTopic = String(p.trainingTopic ?? "");
    const inOptions = baseTopicOptions.includes(rawTopic);
    setFormData({
      plantId: isPlantLocked ? defaultPlantId : String(p.plantId ?? ""),
      targetAudience: String(p.targetAudience ?? DEFAULT_TRAINING_AUDIENCE),
      trainingDate: String(p.trainingDate ?? initialDate),
      trainingTopic: inOptions || !rawTopic ? rawTopic : "其他",
      trainingTopicCustom: inOptions || !rawTopic ? "" : rawTopic,
      trainingContent: String(p.trainingContent ?? ""),
      organizingDept: String(p.organizingDept ?? ""),
      attendeeCount: Number(p.attendeeCount ?? 10),
      durationHours: Number(p.durationHours ?? 2),
      trainer: String(p.trainer ?? ""),
      trainingLocation: String(p.trainingLocation ?? ""),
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
        const result = await fetchApi<ApiResponse<CreatedRecord>>("/api/safety-training-records", {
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
      setQuickAddMsg(`已整批確認送出 ${succeeded} 筆教育訓練紀錄`);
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
   * keepGoing = true（「儲存並新增下一筆」）時不切到成功畫面，
   * 而是清空這一筆的內容欄位、保留共通欄位，方便連續批次輸入。
   */
  const handleSubmit = async (keepGoing = false) => {
    if (!validate()) return;
    setIsSubmitting(true);
    try {
      const result = await fetchApi<ApiResponse<CreatedRecord>>("/api/safety-training-records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload()),
      });
      if (result.success) {
        draft.discardDraft();
        if (keepGoing) {
          resetForNext();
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
        <h3 className="text-lg font-bold text-ink">已送出教育訓練紀錄</h3>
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
      title: "訓練基本資料",
      rows: [
        { label: "廠別", value: formData.plantId },
        { label: "參訓對象", value: formData.targetAudience },
        { label: "訓練日期", value: formData.trainingDate },
        { label: "主辦部門", value: formData.organizingDept },
        { label: "講師", value: formData.trainer },
        { label: "訓練地點", value: formData.trainingLocation },
      ],
    },
    {
      title: "訓練內容",
      rows: [
        { label: "訓練主題", value: resolvedTopic, emphasis: true },
        { label: "內容摘要", value: formData.trainingContent },
      ],
    },
    {
      title: "時數統計",
      rows: [
        { label: "參訓人數", value: `${formData.attendeeCount} 人` },
        { label: "每人時數", value: `${formData.durationHours} 小時` },
        { label: "總人時數", value: `${totalManHours} 人時`, emphasis: true },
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
            title="教育訓練紀錄 — 送出前確認"
            sections={previewSections}
            isSubmitting={isSubmitting}
            onCancel={() => setShowPreview(false)}
            onConfirm={() => { setShowPreview(false); handleSubmit(false); }}
            confirmLabel="確認送出訓練紀錄"
          />
        )}

        {/* 頂部標頭 */}
        <div className="border-b border-line bg-surface-raised px-6 py-4">
          <h3 className="text-base font-semibold text-ink">安衛教育訓練紀錄</h3>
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
          {/* 區段一：課程資訊 */}
          <div className="space-y-4">
            <p className="border-l-2 border-accent pl-2.5 text-sm font-semibold text-ink">
              訓練課程基本資訊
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
              <Field label="訓練日期" required>
                <input type="date" name="trainingDate" value={formData.trainingDate} onChange={handleChange} className={inputCls} />
                {dateOutsideWeek && (
                  <p className="mt-1.5 flex items-center gap-1.5 rounded-md border border-warn-line bg-warn-soft px-2.5 py-1.5 text-2xs font-medium text-warn">
                    <Icon name="alert-triangle" size={13} />
                    所選日期不屬於目前上方選定的 {reportYear} 年第 {reportWeek} 週，請確認申報週次或日期是否正確。
                  </p>
                )}
              </Field>
              <Field label="訓練對象" required>
                <select name="targetAudience" value={formData.targetAudience} onChange={handleChange} className={inputCls}>
                  {TRAINING_AUDIENCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </Field>
              <Field label="訓練主題分類" required error={errors.trainingTopic}>
                <select name="trainingTopic" value={formData.trainingTopic} onChange={handleChange} className={inputCls}>
                  <option value="">— 請選擇訓練主題 —</option>
                  {topicOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
                {formData.trainingTopic === "其他" && (
                  <input
                    type="text"
                    name="trainingTopicCustom"
                    value={formData.trainingTopicCustom ?? ""}
                    onChange={handleChange}
                    maxLength={200}
                    placeholder="請填寫訓練主題"
                    className={`${inputCls} mt-2`}
                  />
                )}
              </Field>
              <Field label="主辦部門" required error={errors.organizingDept}>
                <input
                  name="organizingDept"
                  value={formData.organizingDept}
                  onChange={handleChange}
                  maxLength={100}
                  className={inputCls}
                  placeholder="例如：安環部 / 人力資源部"
                />
                <QuickChips
                  items={suggestions.departments}
                  currentValue={formData.organizingDept}
                  onSelect={(val) => setFieldValue("organizingDept", val)}
                />
              </Field>
              <Field label="講師 / 訓練機構">
                <input
                  name="trainer"
                  value={formData.trainer}
                  onChange={handleChange}
                  maxLength={100}
                  className={inputCls}
                  placeholder="例如：外聘安全顧問 / 內部安衛主管"
                />
                <QuickChips
                  items={suggestions.trainers}
                  currentValue={formData.trainer}
                  onSelect={(val) => setFieldValue("trainer", val)}
                />
              </Field>
              <Field label="訓練地點">
                <input
                  name="trainingLocation"
                  value={formData.trainingLocation}
                  onChange={handleChange}
                  maxLength={200}
                  className={inputCls}
                  placeholder="例如：A棟訓練室 / 線上遠端"
                />
                <QuickChips
                  items={suggestions.locations}
                  currentValue={formData.trainingLocation}
                  onSelect={(val) => setFieldValue("trainingLocation", val)}
                />
              </Field>
            </div>
            <Field label="訓練內容摘要">
              <textarea
                name="trainingContent"
                rows={3}
                value={formData.trainingContent}
                onChange={handleChange}
                maxLength={2000}
                className={inputCls}
                placeholder="請簡述本次訓練的主要內容"
              />
            </Field>
          </div>

          <div className="border-t border-line" />

          {/* 區段二：人數與時數（含即時計算） */}
          <div className="space-y-4">
            <p className="border-l-2 border-accent pl-2.5 text-sm font-semibold text-ink">
              出席人數與訓練時數
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Field label="參訓人數 (人)" required error={errors.attendeeCount}>
                <input type="number" name="attendeeCount" value={formData.attendeeCount} onChange={handleChange} min="1" className={inputCls} />
              </Field>
              <Field label="訓練時數 (hr/人)" required error={errors.durationHours}>
                <input type="number" name="durationHours" value={formData.durationHours} onChange={handleChange} min="0.5" step="0.5" className={inputCls} />
              </Field>

              {/* 系統自動計算總人時（唯讀） */}
              <div className="space-y-1.5">
                <span className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
                  總訓練人時 (hr)
                  <span className="rounded bg-accent-soft px-1.5 py-0.5 text-2xs font-semibold text-accent">系統計算</span>
                </span>
                <div className="flex min-h-11 items-center gap-3 rounded-md border border-accent-line bg-accent-soft px-3.5 py-2">
                  <span className="text-2xl font-bold text-accent font-numeric">{totalManHours}</span>
                  <div className="text-2xs leading-tight text-ink-faint">
                    <p>= {formData.attendeeCount} 人</p>
                    <p>× {formData.durationHours} 小時</p>
                  </div>
                </div>
                <p className="text-xs text-ink-faint">自動計算（參訓人數 × 每人時數）</p>
              </div>
            </div>
          </div>
        </div>

        {/* 底部送出 */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line bg-surface-raised px-6 py-4">
          <button
            type="button"
            onClick={handleAddToQueue}
            disabled={isSubmitting || queueSubmitting}
            title="先將這場課程暫存在本機待送清單，彙整完多場後一次整批送出"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-4 py-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-surface-inset hover:text-ink disabled:opacity-50"
          >
            <Icon name="inbox" size={15} />
            加入待送清單
          </button>
          <button
            type="button"
            onClick={() => handleSubmit(true)}
            disabled={isSubmitting || queueSubmitting}
            title="儲存這一場後保留廠別、日期與主辦部門，直接接著輸入下一場"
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
