"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  AdminActionButton,
  AdminListToolbar,
  SegmentedControl,
  buildPagedListUrl,
  useAdminPagedList,
  useDebouncedValue,
  type SegmentedOption,
} from "@/components/admin/ui";
import type {
  AdminClientRecord,
  AdminClientsFilterType,
  AdminPagedResult,
} from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { ClientCreatePanel } from "./ClientCreatePanel";
import { ClientDetailDrawer } from "./ClientDetailDrawer";
import { ClientsListPanel } from "./ClientsListPanel";
import type { AdminClientProductOption } from "./types";

export interface ClientsStudioClientProps {
  readonly initialData: AdminPagedResult<AdminClientRecord>;
  readonly locale: SupportedLocale;
  readonly products: readonly AdminClientProductOption[];
}

/**
 * Orquestrador de `/admin/clientes`: busca debounced, filtro segmentado Todos/Alunos/Gratuitos,
 * paginação no servidor (`useAdminPagedList`), criação manual inline e drawer de detalhe com
 * liberação/revogação de acesso à Área do Aluno.
 *
 * @param props Página inicial (Server Component), locale e produtos elegíveis à matrícula manual.
 * @returns Toolbar + formulário de criação + tabela de clientes + drawer de detalhe.
 * @throws Nunca lança — erros de API viram toasts ou alerta inline.
 * @example
 * <ClientsStudioClient initialData={{ items: [], total: 0, page: 1, pageSize: 20 }} locale="pt" products={products} />
 */
export function ClientsStudioClient({ initialData, locale, products }: ClientsStudioClientProps) {
  const t = useTranslations("adminStudio.clients");

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const [filter, setFilter] = useState<AdminClientsFilterType>("ALL");
  const [page, setPage] = useState(initialData.page);
  const [pageSize, setPageSize] = useState(initialData.pageSize);
  const [showCreate, setShowCreate] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const url = buildPagedListUrl("/api/admin/clients", {
    q: debouncedSearch,
    type: filter,
    page,
    pageSize,
  });
  const list = useAdminPagedList<AdminClientRecord>(initialData, url);

  const filterOptions: readonly SegmentedOption<AdminClientsFilterType>[] = [
    { value: "ALL", label: t("filterAll") },
    { value: "STUDENT", label: t("filterStudents") },
    { value: "FREE", label: t("filterFree") },
  ];

  return (
    <section className="flex flex-col gap-4">
      <section className="jp-bento-card overflow-hidden">
        <AdminListToolbar
          searchValue={search}
          onSearchChange={(next) => {
            setSearch(next);
            setPage(1);
          }}
          searchPlaceholder={t("searchPlaceholder")}
          searchAriaLabel={t("searchPlaceholder")}
          filters={
            <SegmentedControl
              label={t("filterLabel")}
              options={filterOptions}
              value={filter}
              onChange={(next) => {
                setFilter(next);
                setPage(1);
              }}
            />
          }
          totalCount={list.data.total}
          actions={
            <AdminActionButton
              icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              label={t("newCta")}
              tooltip={t("newTitle")}
              variant="primary"
              onClick={() => setShowCreate(true)}
            />
          }
        />

        {showCreate ? (
          <ClientCreatePanel
            locale={locale}
            onCancel={() => setShowCreate(false)}
            onCreated={() => {
              setShowCreate(false);
              setPage(1);
              list.reload();
            }}
          />
        ) : null}

        {list.error ? (
          <p
            role="alert"
            className="border-b border-[var(--admin-border)] px-4 py-2 text-meta text-[var(--admin-alert)]"
          >
            {t("listLoadFailed")}
          </p>
        ) : null}

        <ClientsListPanel
          items={list.data.items}
          total={list.data.total}
          page={list.data.page}
          pageSize={list.data.pageSize}
          loading={list.loading}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
          onSelect={(client) => setSelectedId(client.id)}
        />
      </section>

      {selectedId ? (
        <ClientDetailDrawer
          key={selectedId}
          clientId={selectedId}
          locale={locale}
          products={products}
          onClose={() => setSelectedId(null)}
          onChanged={list.reload}
        />
      ) : null}
    </section>
  );
}
