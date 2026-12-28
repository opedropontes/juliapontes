"use client";

import { useTranslations } from "next-intl";
import { SegmentedControl } from "@/components/admin/ui";
import type { ReportGranularity, ReportPeriodPreset } from "@/domain/admin/report-period";
import type { ReportPeriodRangeView } from "@/domain/admin/report-types";
import type { SupportedLocale } from "@/domain/identity/types";
import {
  formatReportDateRange,
  isReportPeriodSelectionValid,
  type ReportPeriodSelection,
} from "./report-ui";

export interface ReportsPeriodBarProps {
  readonly locale: SupportedLocale;
  readonly selection: ReportPeriodSelection;
  readonly onChange: (next: ReportPeriodSelection) => void;
  readonly granularity: ReportGranularity | "";
  readonly onGranularityChange: (next: ReportGranularity | "") => void;
  readonly period: ReportPeriodRangeView | null;
  readonly comparison: ReportPeriodRangeView | null;
  readonly invalidRange: boolean;
}

function isoDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function selectionForPreset(
  next: ReportPeriodPreset,
  current: ReportPeriodSelection,
): ReportPeriodSelection {
  const now = new Date();
  const year = current.year ?? now.getUTCFullYear();
  if (next === "quarter") {
    return {
      preset: next,
      quarter: current.quarter ?? Math.floor(now.getUTCMonth() / 3) + 1,
      year,
    };
  }
  if (next === "month") {
    return { preset: next, month: current.month ?? now.getUTCMonth() + 1, year };
  }
  if (next === "custom") {
    return {
      preset: next,
      from: current.from ?? isoDateOnly(now),
      to: current.to ?? isoDateOnly(now),
    };
  }
  return { preset: next };
}

function monthLabel(locale: SupportedLocale, month: number): string {
  return new Intl.DateTimeFormat(locale === "it" ? "it-IT" : "pt-BR", {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(2026, month - 1, 1)));
}

/**
 * Barra de período dos relatórios comerciais: presets (mês atual, mês anterior, últimos 90
 * dias, trimestre, mês específico e personalizado), granularidade e o período comparado resolvido.
 *
 * @param props Seleção atual, callbacks de mudança e intervalos resolvidos pela API.
 * @returns Controles acessíveis (`radiogroup` + selects/inputs) e o resumo do período.
 * @throws Nunca lança.
 * @example
 * <ReportsPeriodBar locale="pt" selection={selection} onChange={setSelection} granularity=""
 *   onGranularityChange={setGranularity} period={overview.period} comparison={overview.comparison}
 *   invalidRange={false} />
 */
export function ReportsPeriodBar({
  locale,
  selection,
  onChange,
  granularity,
  onGranularityChange,
  period,
  comparison,
  invalidRange,
}: ReportsPeriodBarProps) {
  const t = useTranslations();

  return (
    <section className="jp-bento-card flex flex-col gap-3 p-4 sm:p-5" aria-label={t("adminStudio.reports.currentPeriod")}>
      <SegmentedControl<ReportPeriodPreset>
        label={t("adminStudio.reports.currentPeriod")}
        value={selection.preset}
        onChange={(preset) => onChange(selectionForPreset(preset, selection))}
        options={[
          { value: "current_month", label: t("adminStudio.reports.presets.currentMonth") },
          { value: "previous_month", label: t("adminStudio.reports.presets.previousMonth") },
          { value: "last_90_days", label: t("adminStudio.reports.presets.last90Days") },
          { value: "quarter", label: t("adminStudio.reports.presets.quarter") },
          { value: "month", label: t("adminStudio.reports.presets.month") },
          { value: "custom", label: t("adminStudio.reports.presets.custom") },
        ]}
      />

      <div className="flex flex-wrap items-end gap-3">
        {selection.preset === "quarter" ? (
          <>
            <label className="flex flex-col gap-1 text-meta text-[var(--admin-text-muted)]">
              <span>{t("adminStudio.reports.quarterLabel")}</span>
              <select
                className="jp-input jp-toolbar-select"
                value={selection.quarter ?? 1}
                onChange={(e) => onChange({ ...selection, quarter: Number(e.target.value) })}
              >
                {[1, 2, 3, 4].map((q) => (
                  <option key={q} value={q}>
                    {t(`adminStudio.reports.quarters.q${q}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-meta text-[var(--admin-text-muted)]">
              <span>{t("adminStudio.reports.yearLabel")}</span>
              <input
                type="number"
                min={2000}
                max={2100}
                className="jp-input w-[110px]"
                value={selection.year ?? new Date().getUTCFullYear()}
                onChange={(e) => onChange({ ...selection, year: Number(e.target.value) })}
              />
            </label>
          </>
        ) : null}

        {selection.preset === "month" ? (
          <>
            <label className="flex flex-col gap-1 text-meta text-[var(--admin-text-muted)]">
              <span>{t("adminStudio.reports.monthLabel")}</span>
              <select
                className="jp-input jp-toolbar-select"
                value={selection.month ?? 1}
                onChange={(e) => onChange({ ...selection, month: Number(e.target.value) })}
              >
                {Array.from({ length: 12 }, (_, index) => index + 1).map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(locale, m)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-meta text-[var(--admin-text-muted)]">
              <span>{t("adminStudio.reports.yearLabel")}</span>
              <input
                type="number"
                min={2000}
                max={2100}
                className="jp-input w-[110px]"
                value={selection.year ?? new Date().getUTCFullYear()}
                onChange={(e) => onChange({ ...selection, year: Number(e.target.value) })}
              />
            </label>
          </>
        ) : null}

        {selection.preset === "custom" ? (
          <>
            <label className="flex flex-col gap-1 text-meta text-[var(--admin-text-muted)]">
              <span>{t("adminStudio.reports.fromLabel")}</span>
              <input
                type="date"
                className="jp-input"
                value={selection.from ?? ""}
                onChange={(e) => onChange({ ...selection, from: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-meta text-[var(--admin-text-muted)]">
              <span>{t("adminStudio.reports.toLabel")}</span>
              <input
                type="date"
                className="jp-input"
                value={selection.to ?? ""}
                onChange={(e) => onChange({ ...selection, to: e.target.value })}
              />
            </label>
          </>
        ) : null}

        <label className="flex flex-col gap-1 text-meta text-[var(--admin-text-muted)]">
          <span>{t("adminStudio.reports.granularityLabel")}</span>
          <select
            className="jp-input jp-toolbar-select"
            value={granularity}
            onChange={(e) => onGranularityChange(e.target.value as ReportGranularity | "")}
          >
            <option value="">{t("adminStudio.reports.granularityAuto")}</option>
            <option value="day">{t("adminStudio.reports.granularityDay")}</option>
            <option value="week">{t("adminStudio.reports.granularityWeek")}</option>
            <option value="month">{t("adminStudio.reports.granularityMonth")}</option>
          </select>
        </label>
      </div>

      {invalidRange || !isReportPeriodSelectionValid(selection) ? (
        <p role="alert" className="text-meta text-[var(--admin-alert)]">
          {t("adminStudio.reports.errors.invalidRange")}
        </p>
      ) : period && comparison ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-[var(--admin-text-muted)]">
          <span>
            <strong className="text-[var(--admin-text)]">{t(period.labelKey)}</strong>{" "}
            <span className="tabular-nums">{formatReportDateRange(period.from, period.to, locale)}</span>
          </span>
          <span>
            <strong className="text-[var(--admin-text)]">{t(comparison.labelKey)}</strong>{" "}
            <span className="tabular-nums">
              {formatReportDateRange(comparison.from, comparison.to, locale)}
            </span>
          </span>
        </div>
      ) : null}
    </section>
  );
}
