"use client";

import { Eye, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  AdminActionButton,
  AdminLoadingStatus,
  AdminPagination,
  EmptyStateCard,
} from "@/components/admin/ui";
import type { AdminClientRecord } from "@/domain/admin/types";

export interface ClientsListPanelProps {
  readonly items: readonly AdminClientRecord[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly loading: boolean;
  readonly onPageChange: (nextPage: number) => void;
  readonly onPageSizeChange: (nextPageSize: number) => void;
  readonly onSelect: (client: AdminClientRecord) => void;
}

/**
 * Tabela de clientes de `/admin/clientes`: nome, e-mail, tipo (Aluno/Gratuito), acessos ativos,
 * créditos 1-a-1 e ação "Ver detalhe" (abre o drawer com entitlements). Sem dados → estado vazio.
 *
 * @param props Página atual, estado de carregamento e handlers de paginação/seleção.
 * @returns Tabela paginada (com `<caption>` e `<th scope="col">`) ou `EmptyStateCard`.
 * @throws Nunca lança.
 * @example
 * <ClientsListPanel items={list.data.items} total={list.data.total} page={1} pageSize={20} loading={false}
 *   onPageChange={setPage} onPageSizeChange={setPageSize} onSelect={(c) => setSelectedId(c.id)} />
 */
export function ClientsListPanel({
  items,
  total,
  page,
  pageSize,
  loading,
  onPageChange,
  onPageSizeChange,
  onSelect,
}: ClientsListPanelProps) {
  const t = useTranslations("adminStudio.clients");

  if (items.length === 0) {
    return (
      <EmptyStateCard
        icon={<Users className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
        title={t("emptyTitle")}
        description={t("emptyDescription")}
      />
    );
  }

  return (
    <>
      <AdminLoadingStatus loading={loading} />
      <div
        tabIndex={0}
        role="region"
        aria-label={t("title")}
        aria-busy={loading}
        className="jp-table-wrap rounded-none border-0"
      >
        <table className="text-left text-meta">
          <caption className="visually-hidden">{t("title")}</caption>
          <thead className="text-[var(--color-secondary)]">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                {t("columns.name")}
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                {t("columns.email")}
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                {t("columns.type")}
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                {t("columns.accesses")}
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                {t("columns.credits")}
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                {t("columns.actions")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-hairline)]">
            {items.map((client) => {
              const isStudent = client.kind === "STUDENT";
              return (
                <tr key={client.id}>
                  <td className="px-4 py-3 font-medium text-[var(--color-primary)]">{client.name}</td>
                  <td className="px-4 py-3 text-[var(--color-secondary)]">{client.email}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center whitespace-nowrap rounded-pill border px-2 py-0.5 text-meta font-medium ${
                        isStudent
                          ? "border-[var(--admin-positive)]/40 bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                          : "border-[var(--admin-border)] bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]"
                      }`}
                    >
                      {isStudent ? t("kindStudent") : t("kindFree")}
                    </span>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-[var(--color-primary)]">
                    {client.activeEntitlementsCount}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-[var(--color-primary)]">
                    {client.creditBalance}
                  </td>
                  <td className="px-4 py-3">
                    <AdminActionButton
                      icon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                      label={t("viewDetailCta")}
                      tooltip={`${t("viewDetailCta")}: ${client.name}`}
                      onClick={() => onSelect(client)}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <AdminPagination
        totalItems={total}
        page={page}
        pageSize={pageSize}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />
    </>
  );
}
