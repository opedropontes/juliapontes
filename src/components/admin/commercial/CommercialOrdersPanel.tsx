"use client";

import { Receipt } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  AdminListToolbar,
  AdminLoadingStatus,
  AdminPagination,
  EmptyStateCard,
} from "@/components/admin/ui";
import type { AdminOrderSummary } from "@/domain/admin/types";
import { formatBrlCents } from "@/domain/billing/pricing";
import type { SupportedLocale } from "@/domain/identity/types";
import type { AdminPagedListHook } from "@/components/admin/ui";

export interface CommercialOrdersPanelProps {
  readonly ordersList: AdminPagedListHook<AdminOrderSummary>;
  readonly orderSearch: string;
  readonly setOrderSearch: (value: string) => void;
  readonly orderStatusFilter: string;
  readonly setOrderStatusFilter: (value: string) => void;
  readonly orderPage: number;
  readonly setOrderPage: (page: number) => void;
  readonly orderPageSize: number;
  readonly setOrderPageSize: (pageSize: number) => void;
  readonly locale: SupportedLocale;
}

/**
 * Aba "Pedidos" de `/admin/comercial`: listagem paginada no servidor com busca e filtro de status.
 * Os dados e controles de paginação vivem no orquestrador (`useAdminPagedList`).
 *
 * @param props Lista paginada + controles de busca/filtro/página.
 * @returns Seção com toolbar, tabela de pedidos e paginação.
 * @throws Nunca lança.
 * @example
 * <CommercialOrdersPanel ordersList={ordersList} orderSearch={orderSearch} setOrderSearch={setOrderSearch}
 *   orderStatusFilter={orderStatusFilter} setOrderStatusFilter={setOrderStatusFilter}
 *   orderPage={orderPage} setOrderPage={setOrderPage} orderPageSize={orderPageSize} setOrderPageSize={setOrderPageSize} />
 */
export function CommercialOrdersPanel({
  ordersList,
  orderSearch,
  setOrderSearch,
  orderStatusFilter,
  setOrderStatusFilter,
  orderPage,
  setOrderPage,
  orderPageSize,
  setOrderPageSize,
  locale,
}: CommercialOrdersPanelProps) {
  const t = useTranslations();

  const filteredOrders = ordersList.data.items;

  function orderStatusLabel(status: string): string {
    switch (status) {
      case "PAID":
        return t("adminStudio.enums.orderStatus.PAID");
      case "PENDING":
        return t("adminStudio.enums.orderStatus.PENDING");
      case "FAILED":
        return t("adminStudio.enums.orderStatus.FAILED");
      case "REFUNDED":
        return t("adminStudio.enums.orderStatus.REFUNDED");
      case "CHARGEBACK":
        return t("adminStudio.enums.orderStatus.CHARGEBACK");
      case "CANCELED":
        return t("adminStudio.enums.orderStatus.CANCELED");
      default:
        return status;
    }
  }

  return (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={orderSearch}
            onSearchChange={(val) => {
              setOrderSearch(val);
              setOrderPage(1);
            }}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={ordersList.data.total}
            filters={
              <select
                aria-label={t("adminStudio.table.status")}
                title={t("adminStudio.table.status")}
                value={orderStatusFilter}
                onChange={(e) => {
                  setOrderStatusFilter(e.target.value);
                  setOrderPage(1);
                }}
                className="jp-input jp-toolbar-select"
              >
                <option value="">{t("adminStudio.filterAll")}</option>
                <option value="PAID">{orderStatusLabel("PAID")}</option>
                <option value="PENDING">{orderStatusLabel("PENDING")}</option>
                <option value="FAILED">{orderStatusLabel("FAILED")}</option>
                <option value="REFUNDED">{orderStatusLabel("REFUNDED")}</option>
                <option value="CHARGEBACK">{orderStatusLabel("CHARGEBACK")}</option>
                <option value="CANCELED">{orderStatusLabel("CANCELED")}</option>
              </select>
            }
          />
          {ordersList.error ? (
            <p
              role="alert"
              className="border-b border-[var(--admin-border)] px-4 py-2 text-meta text-[var(--admin-alert)]"
            >
              {t("errors.generic")}
            </p>
          ) : null}
          {filteredOrders.length === 0 ? (
            <EmptyStateCard
              icon={<Receipt className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("adminStudio.emptyOrders")}
              description={t("adminStudio.commercialSubtitle")}
            />
          ) : (
            <>
              <AdminLoadingStatus loading={ordersList.loading} />
              <div
                tabIndex={0}
                role="region"
                aria-label={t("adminStudio.tabOrders")}
                aria-busy={ordersList.loading}
                className="jp-table-wrap rounded-none border-0"
              >
                <table className="text-left text-meta">
                  <caption className="visually-hidden">{t("adminStudio.tabOrders")}</caption>
                  <thead className="text-[var(--color-secondary)]">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.student")}</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.product")}</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.status")}</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.value")}</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.date")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-hairline)]">
                    {filteredOrders.map((ord) => (
                      <tr key={ord.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[var(--color-primary)]">{ord.studentName}</p>
                          <p className="text-[var(--color-secondary)]">{ord.studentEmail}</p>
                        </td>
                        <td className="px-4 py-3 text-[var(--color-secondary)]">{ord.productTitles}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-pill px-2.5 py-0.5 text-meta font-semibold ${
                              ord.status === "PAID"
                                ? "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                                : ord.status === "PENDING"
                                  ? "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]"
                                  : "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]"
                            }`}
                          >
                            {orderStatusLabel(ord.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 tabular-nums text-[var(--color-primary)]">
                          {formatBrlCents(ord.totalCents, locale)}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-[var(--color-secondary)]">
                          {new Intl.DateTimeFormat(locale === "it" ? "it-IT" : "pt-BR", {
                            dateStyle: "short",
                            timeZone: "America/Sao_Paulo",
                          }).format(new Date(ord.createdAt))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <AdminPagination
                totalItems={ordersList.data.total}
                page={orderPage}
                pageSize={orderPageSize}
                onPageChange={setOrderPage}
                onPageSizeChange={setOrderPageSize}
              />
            </>
          )}
        </section>
  );
}
