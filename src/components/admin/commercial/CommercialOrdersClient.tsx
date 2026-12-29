"use client";

import { CommercialOrdersPanel } from "./CommercialOrdersPanel";
import {
  buildPagedListUrl,
  useAdminPagedList,
  useDebouncedValue,
} from "@/components/admin/ui";
import type { AdminOrderSummary, AdminPagedResult } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { useMemo, useState } from "react";

export interface CommercialOrdersClientProps {
  readonly locale: SupportedLocale;
  readonly initialOrdersPage: AdminPagedResult<AdminOrderSummary>;
}

/**
 * Cliente de `/admin/comercial/pedidos`: listagem paginada de pedidos (`/api/admin/orders`)
 * com busca debounced e filtro de status ao redor do `CommercialOrdersPanel`.
 *
 * @param props Primeira página de pedidos pré-carregada no servidor e locale.
 * @returns `CommercialOrdersPanel` com paginação no servidor.
 * @throws Nunca lança — falhas de rede viram `error: true` na lista.
 * @example
 * <CommercialOrdersClient locale="pt" initialOrdersPage={page} />
 */
export function CommercialOrdersClient({
  locale,
  initialOrdersPage,
}: CommercialOrdersClientProps) {
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("");
  const [orderPage, setOrderPage] = useState(1);
  const [orderPageSize, setOrderPageSize] = useState(initialOrdersPage.pageSize);
  const ordersQuery = useDebouncedValue(orderSearch.trim(), 250);
  const ordersUrl = useMemo(
    () =>
      buildPagedListUrl("/api/admin/orders", {
        q: ordersQuery,
        status: orderStatusFilter,
        page: orderPage,
        pageSize: orderPageSize,
      }),
    [ordersQuery, orderStatusFilter, orderPage, orderPageSize],
  );
  const ordersList = useAdminPagedList(initialOrdersPage, ordersUrl);

  return (
    <CommercialOrdersPanel
      ordersList={ordersList}
      orderSearch={orderSearch}
      setOrderSearch={setOrderSearch}
      orderStatusFilter={orderStatusFilter}
      setOrderStatusFilter={setOrderStatusFilter}
      orderPage={orderPage}
      setOrderPage={setOrderPage}
      orderPageSize={orderPageSize}
      setOrderPageSize={setOrderPageSize}
      locale={locale}
    />
  );
}
