"use client";

import { useTranslations } from "next-intl";
import type { ReportMetricValue } from "@/domain/admin/report-metrics";
import type { SupportedLocale } from "@/domain/identity/types";
import {
  formatReportDeltaView,
  formatReportMetricValue,
  type ReportDeltaTone,
  type ReportMetricFormat,
} from "./report-ui";

export interface ReportKpiCard {
  readonly key: string;
  readonly label: string;
  readonly metric: ReportMetricValue;
  readonly format?: ReportMetricFormat;
}

export interface ReportsKpiCardsProps {
  readonly locale: SupportedLocale;
  readonly cards: readonly ReportKpiCard[];
}

function toneClass(tone: ReportDeltaTone): string {
  if (tone === "positive") return "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]";
  if (tone === "negative") return "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]";
  return "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]";
}

function toneArrow(tone: ReportDeltaTone): string {
  if (tone === "positive") return "▲";
  if (tone === "negative") return "▼";
  return "•";
}

/**
 * Cards KPI dos relatórios comerciais: valor atual, valor do período comparado e variação
 * percentual (Δ%) com seta e cor (o sinal textual não depende só da cor).
 *
 * @param props Locale e lista de cards (chave, rótulo traduzido, métrica e formato).
 * @returns Grade de cards em `<dl>` com região `aria-live="polite"`.
 * @throws Nunca lança.
 * @example
 * <ReportsKpiCards locale="pt" cards={[{ key: "grossRevenueCents", label: t("adminStudio.reports.metrics.grossRevenueCents"),
 *   metric: overview.metrics.grossRevenueCents, format: "currency" }]} />
 */
export function ReportsKpiCards({ locale, cards }: ReportsKpiCardsProps) {
  const t = useTranslations();

  return (
    <dl
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
      aria-live="polite"
    >
      {cards.map((card) => {
        const format = card.format ?? "currency";
        const delta = formatReportDeltaView(card.metric.deltaPct, locale);
        return (
          <div key={card.key} className="jp-bento-card flex flex-col gap-1.5 p-4">
            <dt className="text-meta font-medium text-[var(--admin-text-muted)]">{card.label}</dt>
            <dd className="text-section font-semibold tabular-nums text-[var(--admin-text)]">
              {formatReportMetricValue(card.metric.value, format, locale)}
            </dd>
            <dd className="flex flex-wrap items-center gap-1.5 text-meta">
              <span
                className={`inline-flex items-center gap-1 rounded-pill px-2 py-0.5 font-semibold tabular-nums ${toneClass(delta.tone)}`}
              >
                <span aria-hidden="true">{toneArrow(delta.tone)}</span>
                <span>{delta.label}</span>
              </span>
              <span className="text-[var(--admin-text-muted)]">
                {t("adminStudio.reports.previousValue", {
                  value: formatReportMetricValue(card.metric.previous, format, locale),
                })}
              </span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
