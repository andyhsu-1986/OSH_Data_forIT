"use client";

import { Icon } from "@/components/ui/Icon";
import React, { useState, useEffect, useMemo } from "react";
import { fetchApi, type ApiResponse, type CreatedRecord } from "@/lib/fetchApi";
import Link from "next/link";
import { PlantField } from "@/components/forms/PlantField";
import { getPlantRegion } from "@/lib/plants";
import { useFormDraft } from "@/hooks/useFormDraft";
import { DraftBanner } from "@/components/forms/DraftBanner";
import { PreviewModal } from "@/components/forms/PreviewModal";
import { FormField as Field } from "@/components/forms/FormField";
import { evaluateManHoursAnomaly } from "@/lib/monthlyHoursCheck";
import {
  CURRENT_MONTH_OPEN_DAY,
  evaluateReportMonthAvailability,
  getDefaultReportMonth,
  getMaxSelectableReportMonth,
} from "@/lib/monthlyReportWindow";

export interface MonthlyHSEPersonnelFormProps {
  defaultPlantId?: string;
  lockPlant?: boolean;
  userEmail?: string;
  defaultReportMonth?: string;
  onPlantChange?: (plantId: string) => void;
  onSuccess?: (data: unknown) => void;
  onError?: (error: string) => void;
}

interface MonthlyPersonnelRecord {
  id: string;
  plantId: string;
  reportMonth: string;
  businessCategory: string;
  requiredCount: number;
  actualCount: number;
  totalWorkManHours: number | null;
  certJiaYe: number;
  certYiYe: number;
  certBingYe: number;
  certJiaAn: number;
  certJiaWei: number;
  certYiYuan: number;
  certNurse: number;
  certFireManager: number;
  certCnSeniorEngineer: number;
  certCnMidEngineer: number;
  certCnJuniorEngineer: number;
  certCnSafetyB: number;
  certCnSafetyC: number;
  submittedBy?: string | null;
  createdAt: string;
}

const inputCls =
  "w-full min-h-11 rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent transition-colors";

function fmtDateTime(iso: string): string {
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return "—";
  return `${dt.getFullYear()}/${String(dt.getMonth() + 1).padStart(2, "0")}/${String(dt.getDate()).padStart(2, "0")} ${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
}

export function MonthlyHSEPersonnelForm({
  defaultPlantId = "",
  lockPlant,
  userEmail = "",
  defaultReportMonth,
  onPlantChange,
  onSuccess,
  onError,
}: MonthlyHSEPersonnelFormProps) {
  const [initialMonth] = useState(() => defaultReportMonth || getDefaultReportMonth());
  const maxSelectableMonth = useMemo(() => getMaxSelectableReportMonth(), []);
  const defaultSettledMonth = useMemo(() => getDefaultReportMonth(), []);

  const baseline = useMemo(
    () => ({
      plantId: "",
      reportMonth: initialMonth,
      businessCategory: "",
      requiredCount: 1,
      actualCount: 1,
      totalWorkManHours: undefined as number | undefined,
      // 台灣法規證照
      certJiaYe: 0,
      certYiYe: 0,
      certBingYe: 0,
      certJiaAn: 0,
      certJiaWei: 0,
      certYiYuan: 0,
      certNurse: 0,
      certFireManager: 0,
      // 中國大陸安全生產證照
      certCnSeniorEngineer: 0,
      certCnMidEngineer: 0,
      certCnJuniorEngineer: 0,
      certCnSafetyB: 0,
      certCnSafetyC: 0,
    }),
    [initialMonth]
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
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState<{ id: string; createdAt: string } | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const [backfillHours, setBackfillHours] = useState("");
  const [backfillSubmitting, setBackfillSubmitting] = useState(false);
  const [backfillError, setBackfillError] = useState<string | null>(null);
  const [backfillSuccess, setBackfillSuccess] = useState<string | null>(null);

  // 歷史月報紀錄（供重複檢查、帶入上月、工時異常比對使用）
  const [historyRecords, setHistoryRecords] = useState<MonthlyPersonnelRecord[]>([]);
  const [historyReloadTick, setHistoryReloadTick] = useState(0);

  useEffect(() => {
    const pid = formData.plantId.trim();
    if (!pid || pid === "HQ") {
      setHistoryRecords([]);
      return;
    }
    let alive = true;
    fetchApi<ApiResponse<MonthlyPersonnelRecord[]>>(
      `/api/monthly-hse-personnel?plantId=${encodeURIComponent(pid)}&limit=12`
    )
      .then((res) => {
        if (!alive) return;
        if (res.success && Array.isArray(res.data)) {
          setHistoryRecords(res.data);
        } else {
          setHistoryRecords([]);
        }
      })
      .catch(() => {
        if (alive) setHistoryRecords([]);
      });
    return () => {
      alive = false;
    };
  }, [formData.plantId, historyReloadTick]);

  const plantScope = formData.plantId || (defaultPlantId === "HQ" ? "" : defaultPlantId);

  // 草稿自動暫存（依帳號／廠區隔離，並比對 baseline 消除幽靈草稿）
  const draft = useFormDraft("personnel", formData, setFormData, !submitSuccess, {
    userScope: userEmail,
    plantScope,
    baseline,
    ignoreKeys: ["plantId"],
    lockedPlantId: isPlantLocked ? defaultPlantId : undefined,
  });

  // 同廠同月重複申報檢查
  const existingForMonth = useMemo(
    () => historyRecords.find((r) => r.reportMonth === formData.reportMonth) ?? null,
    [historyRecords, formData.reportMonth]
  );

  // 月報開放視窗檢查（方案 A：25 日前不開放當月、禁止未來月份）
  const monthAvailability = useMemo(
    () => evaluateReportMonthAvailability(formData.reportMonth),
    [formData.reportMonth]
  );

  useEffect(() => {
    setBackfillHours("");
    setBackfillError(null);
    setBackfillSuccess(null);
  }, [existingForMonth?.id]);

  // 上一筆可用於帶入的歷史月報（優先取小於當前申報月份的最近一筆）
  const latestPrior = useMemo(() => {
    const earlier = historyRecords.find((r) => r.reportMonth < formData.reportMonth);
    if (earlier) return earlier;
    return historyRecords.find((r) => r.reportMonth !== formData.reportMonth) ?? null;
  }, [historyRecords, formData.reportMonth]);

  // 近 3 個有效月份工時異常檢核
  const priorMonthsHours = useMemo(
    () =>
      historyRecords
        .filter((r) => r.reportMonth < formData.reportMonth)
        .map((r) => r.totalWorkManHours)
        .filter((h): h is number => typeof h === "number" && Number.isFinite(h) && h > 0)
        .slice(0, 3),
    [historyRecords, formData.reportMonth]
  );

  const hoursCheck = useMemo(
    () => evaluateManHoursAnomaly(formData.totalWorkManHours, priorMonthsHours),
    [formData.totalWorkManHours, priorMonthsHours]
  );

  const backfillParsed = backfillHours.trim() === "" ? undefined : Number(backfillHours);
  const backfillHoursCheck = useMemo(
    () => evaluateManHoursAnomaly(backfillParsed, priorMonthsHours),
    [backfillParsed, priorMonthsHours]
  );

  const handleBackfillWorkHours = async () => {
    if (!existingForMonth || existingForMonth.totalWorkManHours !== null) return;
    const raw = backfillHours.trim();
    const num = Number(raw);
    if (!raw || !Number.isFinite(num) || num < 0 || num > 50_000_000) {
      setBackfillError("請輸入有效的當月工作總工時（0 至 50,000,000）");
      return;
    }
    setBackfillSubmitting(true);
    setBackfillError(null);
    setBackfillSuccess(null);
    try {
      const res = await fetchApi<ApiResponse<MonthlyPersonnelRecord>>(
        `/api/monthly-hse-personnel/${existingForMonth.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ totalWorkManHours: num }),
        }
      );
      if (res.success) {
        setBackfillHours("");
        setBackfillSuccess(
          `已補登 ${existingForMonth.reportMonth} 工作總工時（${num.toLocaleString("zh-TW")} hr）並完成鎖定。`
        );
        setHistoryReloadTick((n) => n + 1);
        onSuccess?.(res.data);
      } else {
        setBackfillError(res.error || "補登總工時失敗");
      }
    } catch (err: unknown) {
      setBackfillError(err instanceof Error ? err.message : "網路連線異常，請稍後再試");
    } finally {
      setBackfillSubmitting(false);
    }
  };

  // 依廠區所在區域決定預設展開哪一區證照，另一區預設收合
  const plantRegion = getPlantRegion(formData.plantId);
  const [showSecondaryRegion, setShowSecondaryRegion] = useState(false);

  useEffect(() => {
    setShowSecondaryRegion(false);
  }, [plantRegion]);

  const hasTaiwanCertValues =
    formData.certJiaYe > 0 ||
    formData.certYiYe > 0 ||
    formData.certBingYe > 0 ||
    formData.certJiaAn > 0 ||
    formData.certJiaWei > 0 ||
    formData.certYiYuan > 0 ||
    formData.certNurse > 0 ||
    formData.certFireManager > 0;

  const hasMainlandCertValues =
    formData.certCnSeniorEngineer > 0 ||
    formData.certCnMidEngineer > 0 ||
    formData.certCnJuniorEngineer > 0 ||
    formData.certCnSafetyB > 0 ||
    formData.certCnSafetyC > 0;

  const isTaiwanExpanded =
    plantRegion !== "大陸區" || showSecondaryRegion || hasTaiwanCertValues;
  const isMainlandExpanded =
    plantRegion !== "台灣區" || showSecondaryRegion || hasMainlandCertValues;

  const handleCopyLastMonth = () => {
    if (!latestPrior || existingForMonth) return;
    setFormData((prev) => ({
      ...prev,
      businessCategory: latestPrior.businessCategory ?? "",
      requiredCount: latestPrior.requiredCount,
      actualCount: latestPrior.actualCount,
      // 刻意留空本月工時，強制由現場人員填寫當月實際數字
      totalWorkManHours: undefined,
      certJiaYe: latestPrior.certJiaYe ?? 0,
      certYiYe: latestPrior.certYiYe ?? 0,
      certBingYe: latestPrior.certBingYe ?? 0,
      certJiaAn: latestPrior.certJiaAn ?? 0,
      certJiaWei: latestPrior.certJiaWei ?? 0,
      certYiYuan: latestPrior.certYiYuan ?? 0,
      certNurse: latestPrior.certNurse ?? 0,
      certFireManager: latestPrior.certFireManager ?? 0,
      certCnSeniorEngineer: latestPrior.certCnSeniorEngineer ?? 0,
      certCnMidEngineer: latestPrior.certCnMidEngineer ?? 0,
      certCnJuniorEngineer: latestPrior.certCnJuniorEngineer ?? 0,
      certCnSafetyB: latestPrior.certCnSafetyB ?? 0,
      certCnSafetyC: latestPrior.certCnSafetyC ?? 0,
    }));
    setErrors({});
    setCopyNotice(`已帶入 ${latestPrior.reportMonth} 人數與證照配置，請填寫本月工作總工時。`);
    setTimeout(() => setCopyNotice(null), 5000);
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value, type } = e.target;
    setFormData((p) => ({
      ...p,
      [name]:
        type === "number"
          ? name === "totalWorkManHours"
            ? (value === "" ? undefined : Number(value))
            : (value === "" ? 0 : Number(value))
          : value,
    }));
    setErrors((p) => ({ ...p, [name]: "" }));
  };

  const validate = (): boolean => {
    const e: Record<string, string> = {};
    if (!formData.plantId.trim()) e.plantId = "廠別為必填";
    if (!formData.reportMonth) e.reportMonth = "申報月份為必填";
    if (!monthAvailability.allowed) {
      e.reportMonth = monthAvailability.message ?? "目前尚未開放此月份申報";
    }
    if (existingForMonth) {
      e._global = `${formData.plantId} 於 ${formData.reportMonth} 已申報過人力配置月報，無法重複送出。如需更正，請聯繫總處管理員作廢後再重新填報。`;
    }
    if (formData.requiredCount < 0) e.requiredCount = "應配置人數不可小於 0";
    if (formData.actualCount < 0) e.actualCount = "實際配置人數不可小於 0";
    if (formData.totalWorkManHours !== undefined && formData.totalWorkManHours < 0) {
      e.totalWorkManHours = "工作總工時不可小於 0";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setIsSubmitting(true);
    try {
      const result = await fetchApi<ApiResponse<CreatedRecord>>("/api/monthly-hse-personnel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      if (result.success) {
        draft.discardDraft();
        setSubmitSuccess(true);
        setSubmittedRecord({ id: result.data.id, createdAt: result.data.createdAt });
        setHistoryReloadTick((n) => n + 1);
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
    const dateTimeStr = submittedRecord ? fmtDateTime(submittedRecord.createdAt) : "";
    return (
      <div className="rounded-lg border border-ok-line bg-surface p-8 text-center shadow-sm space-y-4 animate-fadeIn">
        <div className="flex justify-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-ok-soft text-ok">
            <Icon name="check-circle" size={24} />
          </span>
        </div>
        <h3 className="text-lg font-bold text-ink">已送出人力配置月報</h3>
        <p className="text-sm text-ink-muted">
          月份：{formData.reportMonth} · 廠區：{formData.plantId}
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
              setHistoryReloadTick((n) => n + 1);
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

  const certSummaryRows = [
    { label: "甲種職安業務主管", value: formData.certJiaYe },
    { label: "乙種職安業務主管", value: formData.certYiYe },
    { label: "丙種職安業務主管", value: formData.certBingYe },
    { label: "職業安全管理師 (甲安)", value: formData.certJiaAn },
    { label: "職業衛生管理師 (甲衛)", value: formData.certJiaWei },
    { label: "職安衛生管理員 (乙員)", value: formData.certYiYuan },
    { label: "健康服務護理人員", value: formData.certNurse },
    { label: "防火管理人", value: formData.certFireManager },
    { label: "註冊安全工程師（高級）", value: formData.certCnSeniorEngineer },
    { label: "註冊安全工程師（中級）", value: formData.certCnMidEngineer },
    { label: "註冊安全工程師（初級）", value: formData.certCnJuniorEngineer },
    { label: "安全管理人員 B 證", value: formData.certCnSafetyB },
    { label: "其他從業人員 C 證", value: formData.certCnSafetyC },
  ]
    .filter((item) => Number(item.value) > 0)
    .map((item) => ({ label: item.label, value: `${item.value} 人` }));

  const previewSections = [
    {
      title: "申報基本資料",
      rows: [
        { label: "廠別", value: formData.plantId },
        { label: "申報月份", value: formData.reportMonth, emphasis: true },
        {
          label: "當月總工時",
          value: formData.totalWorkManHours
            ? `${Number(formData.totalWorkManHours).toLocaleString()} 小時`
            : "",
          emphasis: true,
        },
      ],
    },
    {
      title: "人員配置",
      rows: [
        { label: "法定應配置人數", value: `${formData.requiredCount} 人` },
        { label: "實際配置人數", value: `${formData.actualCount} 人`, emphasis: true },
        {
          label: "合規狀態",
          value: Number(formData.actualCount) >= Number(formData.requiredCount) ? "達標" : "未達法規要求",
          emphasis: true,
        },
      ],
    },
    {
      title: "證照人員明細",
      rows: certSummaryRows.length > 0 ? certSummaryRows : [{ label: "已填報證照人數", value: "無（皆為 0 人）" }],
    },
  ];

  const taiwanCertSection = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="border-l-2 border-accent pl-2.5 text-sm font-semibold text-ink">
          台灣區證照人員配置
        </p>
        {plantRegion === "大陸區" && (
          <button
            type="button"
            onClick={() => setShowSecondaryRegion((v) => !v)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-raised hover:text-ink"
          >
            <Icon name={isTaiwanExpanded ? "chevron-down" : "chevron-right"} size={14} />
            {isTaiwanExpanded ? "收合台灣區證照欄位" : "顯示台灣區證照欄位"}
          </button>
        )}
      </div>

      {isTaiwanExpanded && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 animate-fadeIn">
          <Field label="甲種職安業務主管">
            <input type="number" name="certJiaYe" value={formData.certJiaYe} onChange={handleChange} min={0} className={inputCls} />
          </Field>
          <Field label="乙種職安業務主管">
            <input type="number" name="certYiYe" value={formData.certYiYe} onChange={handleChange} min={0} className={inputCls} />
          </Field>
          <Field label="丙種職安業務主管">
            <input type="number" name="certBingYe" value={formData.certBingYe} onChange={handleChange} min={0} className={inputCls} />
          </Field>
          <Field label="職業安全管理師 (甲安)">
            <input type="number" name="certJiaAn" value={formData.certJiaAn} onChange={handleChange} min={0} className={inputCls} />
          </Field>
          <Field label="職業衛生管理師 (甲衛)">
            <input type="number" name="certJiaWei" value={formData.certJiaWei} onChange={handleChange} min={0} className={inputCls} />
          </Field>
          <Field label="職安衛生管理員 (乙員)">
            <input type="number" name="certYiYuan" value={formData.certYiYuan} onChange={handleChange} min={0} className={inputCls} />
          </Field>
          <Field label="健康服務護理人員">
            <input type="number" name="certNurse" value={formData.certNurse} onChange={handleChange} min={0} className={inputCls} />
          </Field>
          <Field label="防火管理人">
            <input type="number" name="certFireManager" value={formData.certFireManager} onChange={handleChange} min={0} className={inputCls} />
          </Field>
        </div>
      )}
    </div>
  );

  const mainlandCertSection = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="border-l-2 border-accent pl-2.5 text-sm font-semibold text-ink">
          大陸區證照人員配置
        </p>
        {plantRegion === "台灣區" && (
          <button
            type="button"
            onClick={() => setShowSecondaryRegion((v) => !v)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-raised hover:text-ink"
          >
            <Icon name={isMainlandExpanded ? "chevron-down" : "chevron-right"} size={14} />
            {isMainlandExpanded ? "收合大陸區證照欄位" : "顯示大陸區證照欄位"}
          </button>
        )}
      </div>

      {isMainlandExpanded && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 animate-fadeIn">
          <Field label="註冊安全工程師（高級）">
            <input type="number" name="certCnSeniorEngineer" value={formData.certCnSeniorEngineer} onChange={handleChange} min={0} className={inputCls} />
          </Field>
          <Field label="註冊安全工程師（中級）">
            <input type="number" name="certCnMidEngineer" value={formData.certCnMidEngineer} onChange={handleChange} min={0} className={inputCls} />
          </Field>
          <Field label="註冊安全工程師（初級）">
            <input type="number" name="certCnJuniorEngineer" value={formData.certCnJuniorEngineer} onChange={handleChange} min={0} className={inputCls} />
          </Field>
          <Field label="安全管理人員 B 證" hint="安全管理人員">
            <input type="number" name="certCnSafetyB" value={formData.certCnSafetyB} onChange={handleChange} min={0} className={inputCls} />
          </Field>
          <Field label="其他從業人員 C 證" hint="一般從業人員">
            <input type="number" name="certCnSafetyC" value={formData.certCnSafetyC} onChange={handleChange} min={0} className={inputCls} />
          </Field>
        </div>
      )}
    </div>
  );

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
      {showPreview && (
        <PreviewModal
          title="人力配置月報 — 送出前確認"
          sections={previewSections}
          warningBanner={hoursCheck.isAnomaly ? hoursCheck.message : null}
          isSubmitting={isSubmitting}
          onCancel={() => setShowPreview(false)}
          onConfirm={() => { setShowPreview(false); handleSubmit(); }}
          confirmLabel="確認送出月報"
        />
      )}

      {/* 頂部標頭 */}
      <div className="flex flex-col gap-3 border-b border-line bg-surface-raised px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
        <h3 className="text-base font-semibold text-ink">人力配置月報</h3>
        {latestPrior && !existingForMonth && (
          <button
            type="button"
            onClick={handleCopyLastMonth}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-accent-line bg-accent-soft px-3.5 py-2 text-xs font-semibold text-accent transition-colors hover:border-accent"
          >
            <Icon name="refresh" size={14} />
            帶入上月（{latestPrior.reportMonth}）人數與證照
          </button>
        )}
      </div>

      {/* ── 草稿提示 ── */}
      <DraftBanner draft={draft} />

      {/* ── 已申報預檢狀態卡（含空白工時一次性補登） ── */}
      {existingForMonth && (
        <div
          role="status"
          className="mx-6 mt-4 rounded-md border border-accent-line bg-accent-soft px-4 py-3.5 text-xs space-y-3 animate-fadeIn"
        >
          <div className="flex items-center gap-2 font-semibold text-accent">
            <Icon name="check-circle" size={16} />
            <span>
              {existingForMonth.plantId} 於 {existingForMonth.reportMonth} 已完成申報
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 rounded border border-line bg-surface px-3 py-2 text-ink sm:grid-cols-4">
            <div>
              <p className="text-2xs text-ink-faint">應配人數</p>
              <p className="font-semibold font-numeric">{existingForMonth.requiredCount} 人</p>
            </div>
            <div>
              <p className="text-2xs text-ink-faint">實配人數</p>
              <p className="font-semibold font-numeric">{existingForMonth.actualCount} 人</p>
            </div>
            <div>
              <p className="text-2xs text-ink-faint">當月總工時</p>
              <p className="font-semibold font-numeric">
                {existingForMonth.totalWorkManHours != null
                  ? `${Number(existingForMonth.totalWorkManHours).toLocaleString()} hr`
                  : "尚未補登"}
              </p>
            </div>
            <div>
              <p className="text-2xs text-ink-faint">送出時間</p>
              <p className="font-semibold font-numeric">{fmtDateTime(existingForMonth.createdAt)}</p>
            </div>
          </div>

          {existingForMonth.totalWorkManHours === null ? (
            <div className="space-y-2.5 rounded-md border border-warn-line bg-surface p-3">
              <p className="font-semibold text-warn">
                此筆月報當時未填寫工作總工時，可於下方一次性補登（補登後自動鎖定並留存稽核紀錄）：
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={backfillHours}
                  onChange={(e) => {
                    setBackfillHours(e.target.value);
                    setBackfillError(null);
                  }}
                  placeholder="輸入當月工作總工時 (hr)，例如：15000"
                  aria-label="補登當月工作總工時"
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={handleBackfillWorkHours}
                  disabled={backfillSubmitting}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-fg shadow-sm transition hover:bg-accent-hover disabled:opacity-50"
                >
                  {backfillSubmitting ? "補登中…" : "確認補登總工時"}
                </button>
              </div>
              {backfillHoursCheck.isAnomaly && backfillHoursCheck.message && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-warn-line bg-warn-soft px-3 py-2 text-2xs leading-relaxed text-warn"
                >
                  <Icon name="alert-triangle" size={14} className="mt-0.5 shrink-0" />
                  <span>{backfillHoursCheck.message}</span>
                </div>
              )}
              {backfillError && (
                <p role="alert" className="text-2xs font-medium text-danger">{backfillError}</p>
              )}
            </div>
          ) : (
            <p className="text-ink-muted">
              不可重複送出同月紀錄。如需更正，請聯繫總處管理員作廢後再重新填報。
            </p>
          )}
        </div>
      )}

      {backfillSuccess && (
        <div role="status" className="mx-6 mt-4 rounded-md border border-ok-line bg-ok-soft px-4 py-3 text-xs font-semibold text-ok animate-fadeIn">
          {backfillSuccess}
        </div>
      )}

      {/* ── 當月尚未開放填報提醒（方案 A：每月 25 日前導引改報上月） ── */}
      {!existingForMonth && !monthAvailability.allowed && (
        <div
          role="alert"
          className="mx-6 mt-4 flex flex-col gap-2.5 rounded-md border border-warn-line bg-warn-soft px-4 py-3 text-xs text-warn sm:flex-row sm:items-center sm:justify-between animate-fadeIn"
        >
          <div className="flex items-start gap-2">
            <Icon name="alert-triangle" size={15} className="mt-0.5 shrink-0" />
            <p className="leading-relaxed font-medium">{monthAvailability.message}</p>
          </div>
          {formData.reportMonth !== defaultSettledMonth && (
            <button
              type="button"
              onClick={() => {
                setFormData((p) => ({ ...p, reportMonth: defaultSettledMonth }));
                setErrors((p) => ({ ...p, reportMonth: "" }));
              }}
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-warn-line bg-surface px-3 py-1.5 text-xs font-semibold text-warn transition hover:bg-warn-soft sm:min-h-8"
            >
              改選上月（{defaultSettledMonth}）
            </button>
          )}
        </div>
      )}

      {/* ── 帶入上月提示 ── */}
      {copyNotice && (
        <div className="mx-6 mt-4 rounded-md border border-ok-line bg-ok-soft px-4 py-3 text-xs font-semibold text-ok animate-fadeIn">
          {copyNotice}
        </div>
      )}

      {errors._global && (
        <div className="mx-6 mt-4 rounded-md border border-danger-line bg-danger-soft px-4 py-3 text-xs font-medium text-danger">
          {errors._global}
        </div>
      )}

      <div className="p-6 space-y-6">
        {/* 區段一：基本資訊與總工時 */}
        <div className="space-y-4">
          <p className="border-l-2 border-accent pl-2.5 text-sm font-semibold text-ink">
            申報月份與人力配置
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

            <Field
              label="申報月份 (YYYY-MM)"
              hint={`預設帶入上個已結算月份；當月於每月 ${CURRENT_MONTH_OPEN_DAY} 日起開放`}
              required
              error={errors.reportMonth}
            >
              <input
                type="month"
                name="reportMonth"
                value={formData.reportMonth}
                max={maxSelectableMonth}
                onChange={handleChange}
                className={inputCls}
              />
            </Field>

            <Field
              label="當月工作總工時 (hr)"
              hint="用於計算 FR／SR 指標；若當月尚未結算可先留空，後續於此頁補登一次"
              error={errors.totalWorkManHours}
            >
              <input
                type="number"
                name="totalWorkManHours"
                value={formData.totalWorkManHours ?? ""}
                onChange={handleChange}
                min={0}
                step={0.5}
                className={inputCls}
                placeholder="例如：15000"
              />
              {hoursCheck.isAnomaly && hoursCheck.message && (
                <div
                  role="alert"
                  className="mt-2 flex items-start gap-2 rounded-md border border-warn-line bg-warn-soft px-3 py-2 text-xs leading-relaxed text-warn"
                >
                  <Icon name="alert-triangle" size={15} className="mt-0.5 shrink-0" />
                  <span>{hoursCheck.message}</span>
                </div>
              )}
            </Field>

            <Field label="法定應配置安衛人員數" required error={errors.requiredCount}>
              <input type="number" name="requiredCount" value={formData.requiredCount} onChange={handleChange} min={0} className={inputCls} />
            </Field>

            <Field label="實際配置安衛人員數" required error={errors.actualCount}>
              <input type="number" name="actualCount" value={formData.actualCount} onChange={handleChange} min={0} className={inputCls} />
            </Field>
          </div>
        </div>

        <div className="border-t border-line" />

        {/* 區段二／三：依廠區區域優先展開所屬證照，另一區預設收合 */}
        {plantRegion === "大陸區" ? (
          <>
            {mainlandCertSection}
            <div className="border-t border-line" />
            {taiwanCertSection}
          </>
        ) : (
          <>
            {taiwanCertSection}
            <div className="border-t border-line" />
            {mainlandCertSection}
          </>
        )}
      </div>

      {/* 底部送出 */}
      <div className="space-y-3 border-t border-line bg-surface-raised px-6 py-4">
        {hoursCheck.isAnomaly && hoursCheck.message && !existingForMonth && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-warn-line bg-warn-soft px-3.5 py-2.5 text-xs leading-relaxed text-warn"
          >
            <Icon name="alert-triangle" size={15} className="mt-0.5 shrink-0" />
            <span className="font-medium">{hoursCheck.message}</span>
          </div>
        )}
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => { if (validate()) setShowPreview(true); }}
            disabled={isSubmitting || Boolean(existingForMonth) || !monthAvailability.allowed}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-accent px-6 py-2 text-sm font-semibold text-accent-fg shadow-sm transition-colors hover:bg-accent-hover disabled:opacity-50"
          >
            {existingForMonth
              ? "此月份已申報"
              : !monthAvailability.allowed
                ? "該月份尚未開放"
                : isSubmitting
                  ? "送出中…"
                  : "預覽並送出"}
          </button>
        </div>
      </div>
    </div>
  );
}
