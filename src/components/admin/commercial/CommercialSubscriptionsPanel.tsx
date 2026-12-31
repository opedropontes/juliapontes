"use client";

import { CreditCard } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import {
  AdminListToolbar,
  AdminLoadingStatus,
  AdminPagination,
  EmptyStateCard,
  buildPagedListUrl,
  useAdminPagedList,
  useDebouncedValue,
} from "@/components/admin/ui";
import type { AdminPagedResult, AdminSubscriptionRecord } from "@/domain/admin/types";
import { formatBrlCents } from "@/domain/billing/pricing";
import type { SupportedLocale } from "@/domain/identity/types";

export interface CommercialSubscriptionsPanelProps {
  readonly locale: SupportedLocale;
  readonly initialPage: AdminPagedResult<AdminSubscriptionRecord>;
}

const SUBSCRIPTION_STATUSES = ["TRIALING", "ACTIVE", "PAST_DUE", "CANCELED", "EXPIRED"] as const;

function statusBadgeClasses(status: string): string {
  if (status === "ACTIVE" || status === "TRIALING") {
    return "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]";
  }
  if (status === "PAST_DUE") return "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]";
  return "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]";
}

function shortDate(iso: string | null, locale: SupportedLocale): string | null {
  if (!iso) return null;
  return new Intl.DateTimeFormat(locale === "it" ? "it-IT" : "pt-BR", {
    dateStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso));
}

/**
 * Aba "Assinaturas" do Estúdio Comercial: listagem paginada no servidor
 * (`GET /api/admin/subscriptions`) com busca por assinante/produto, filtro de status e
 * paginação; somente leitura (sem mutações nesta versão — ADR-0015).
 *
 * @param props Locale e primeira página pré-carregada pelo Server Component.
 * @returns Seção com toolbar, tabela de assinaturas e paginação.
 * @throws Nunca lança — falhas de API viram mensagem de erro inline.
 * @example
 * <CommercialSubscriptionsPanel locale="pt" initialPage={{ items, total, page: 1, pageSize: 20 }} />
 */
export function CommercialSubscriptionsPanel({
  locale,
  initialPage,
}: CommercialSubscriptionsPanelProps) {
  const t = useTranslations();

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPage.pageSize);
  const query = useDebouncedValue(search.trim(), 250);
  const url = useMemo(
    () => buildPagedListUrl("/api/admin/subscriptions", { q: query, status, page, pageSize }),
    [query, status, page, pageSize],
  );
  const list = useAdminPagedList(initialPage, url);

  function productTitle(item: AdminSubscriptionRecord): string {
    const preferIt = locale === "it";
    return (preferIt ? item.productTitleIt : item.productTitlePt) ?? (preferIt ? item.productTitlePt : item.productTitleIt) ?? item.productId;
  }

  return (
    <div className="jp-bento-card overflow-hidden">
      <AdminListToolbar
        searchValue={search}
        onSearchChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
        searchPlaceholder={t("adminStudio.subscriptions.searchPlaceholder")}
        totalCount={list.data.total}
        filters={
          <select
            aria-label={t("adminStudio.subscriptions.statusLabel")}
            title={t("adminStudio.subscriptions.statusLabel")}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="jp-input jp-toolbar-select"
          >
            <option value="">{t("adminStudio.filterAll")}</option>
            {SUBSCRIPTION_STATUSES.map((value) => (
              <option key={value} value={value}>
                {t(`adminStudio.subscriptions.status.${value}`)}
              </option>
            ))}
          </select>
        }
      />
      {list.error ? (
        <p
          role="alert"
          className="border-b border-[var(--admin-border)] px-4 py-2 text-meta text-[var(--admin-alert)]"
        >
          {t("errors.generic")}
        </p>
      ) : null}
      {list.data.items.length === 0 ? (
        <EmptyStateCard
          icon={<CreditCard className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
          title={t("adminStudio.subscriptions.empty")}
          description={t("adminStudio.reports.subscriptionsTitle")}
        />
      ) : (
        <>
          <AdminLoadingStatus loading={list.loading} />
          <div
            tabIndex={0}
            role="region"
            aria-label={t("adminStudio.navSubscriptions")}
            aria-busy={list.loading}
            className="jp-table-wrap rounded-none border-0"
          >
            <table className="text-left text-meta">
              <caption className="visually-hidden">{t("adminStudio.navSubscriptions")}</caption>
              <thead className="text-[var(--color-secondary)]">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    {t("adminStudio.subscriptions.table.subscriber")}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    {t("adminStudio.subscriptions.table.product")}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    {t("adminStudio.subscriptions.table.status")}
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                    {t("adminStudio.subscriptions.table.value")}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    {t("adminStudio.subscriptions.table.period")}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    {t("adminStudio.subscriptions.table.cancelAtPeriodEnd")}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    {t("adminStudio.subscriptions.table.updatedAt")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-hairline)]">
                {list.data.items.map((item) => {
                  const start = shortDate(item.currentPeriodStart, locale);
                  const end = shortDate(item.currentPeriodEnd, locale);
                  return (
                    <tr key={item.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[var(--color-primary)]">{item.userName}</p>
                        <p className="text-[var(--color-secondary)]">{item.userEmail}</p>
                      </td>
                      <td className="px-4 py-3 text-[var(--color-secondary)]">{productTitle(item)}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-pill px-2.5 py-0.5 text-meta font-semibold ${statusBadgeClasses(item.status)}`}
                        >
                          {t(`adminStudio.subscriptions.status.${item.status}`)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-[var(--color-primary)]">
                        {formatBrlCents(item.priceCents, locale)}
                        {t(`adminStudio.subscriptions.interval.${item.billingInterval}`)}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[var(--color-secondary)]">
                        {start && end ? `${start} – ${end}` : t("adminStudio.subscriptions.noPeriod")}
                      </td>
                      <td className="px-4 py-3 text-[var(--color-secondary)]">
                        {item.cancelAtPeriodEnd
                          ? t("adminStudio.subscriptions.cancelYes")
                          : t("adminStudio.subscriptions.cancelNo")}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-[var(--color-secondary)]">
                        {shortDate(item.updatedAt, locale) ?? t("adminStudio.subscriptions.noPeriod")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <AdminPagination
            totalItems={list.data.total}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </>
      )}
    </div>
  );
}
