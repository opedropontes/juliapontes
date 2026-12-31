"use client";

import { formatAdminShortDate } from "@/components/admin/commercial/format";
import {
  AdminActionButton,
  AdminLoadingStatus,
  AdminPagination,
  AdminRestoreButton,
  ConfirmInlineAction,
  EmptyStateCard,
} from "@/components/admin/ui";
import { FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { AdminInstitutionalPageRecord } from "@/domain/admin/types";
import type { ContentStatus } from "@/domain/content/types";

export interface PagesListPanelProps {
  readonly items: readonly AdminInstitutionalPageRecord[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly loading: boolean;
  readonly showingTrash: boolean;
  readonly busyId: string | null;
  readonly onPageChange: (nextPage: number) => void;
  readonly onPageSizeChange: (nextPageSize: number) => void;
  readonly onEdit: (record: AdminInstitutionalPageRecord) => void;
  readonly onCreate: () => void;
  readonly onDelete: (record: AdminInstitutionalPageRecord) => void | Promise<void>;
  readonly onRestore: (record: AdminInstitutionalPageRecord) => void | Promise<void>;
}

/**
 * Tabela de páginas institucionais do Estúdio (`/admin/paginas`): endereço (slug), título,
 * status, atualização e ações (editar, excluir com confirmação inline ou restaurar da Lixeira).
 *
 * @param props Página atual, estado de carregamento/Lixeira e handlers de ação.
 * @returns Tabela paginada ou estado vazio acolhedor.
 * @throws Nunca lança.
 * @example
 * <PagesListPanel items={list.data.items} total={list.data.total} page={1} pageSize={10} ... />
 */
export function PagesListPanel({
  items,
  total,
  page,
  pageSize,
  loading,
  showingTrash,
  busyId,
  onPageChange,
  onPageSizeChange,
  onEdit,
  onCreate,
  onDelete,
  onRestore,
}: PagesListPanelProps) {
  const t = useTranslations("adminStudio.pages");
  const tStudio = useTranslations("adminStudio");
  const locale = useLocale();
  const resolvedLocale = locale === "it" ? "it" : "pt";

  function statusLabel(status: ContentStatus): string {
    if (status === "PUBLISHED") return t("statusPublished");
    if (status === "ARCHIVED") return t("statusArchived");
    return t("statusDraft");
  }

  if (items.length === 0 && total === 0) {
    return (
      <EmptyStateCard
        icon={<FileText className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
        title={showingTrash ? t("trashEmptyTitle") : t("emptyTitle")}
        description={showingTrash ? t("trashEmptyDescription") : t("emptyDescription")}
        action={
          showingTrash ? undefined : (
            <AdminActionButton
              icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              label={t("newCta")}
              tooltip={t("newTitle")}
              variant="primary"
              onClick={onCreate}
            />
          )
        }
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
                {t("columns.slug")}
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                {t("columns.title")}
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                {t("columns.status")}
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                {t("columns.updatedAt")}
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                {t("columns.actions")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-hairline)]">
            {items.map((record) => {
              const deleted = record.deletedAt !== null;
              const title = record.translations.pt?.title ?? record.translations.it?.title ?? "";
              return (
                <tr key={record.id}>
                  <td className="px-4 py-3 font-medium text-[var(--color-primary)]">
                    /{record.slug}
                  </td>
                  <td className="px-4 py-3 text-[var(--color-secondary)]">{title}</td>
                  <td className="px-4 py-3">{statusLabel(record.status)}</td>
                  <td className="px-4 py-3 text-[var(--color-secondary)]">
                    {formatAdminShortDate(record.updatedAt, resolvedLocale)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {deleted ? (
                        <AdminRestoreButton
                          itemLabel={title}
                          loading={busyId === record.id}
                          onRestore={() => {
                            void onRestore(record);
                          }}
                        />
                      ) : (
                        <>
                          <AdminActionButton
                            icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                            label={t("editCta")}
                            tooltip={`${t("editCta")}: ${title}`}
                            onClick={() => onEdit(record)}
                          />
                          <ConfirmInlineAction
                            triggerLabel={t("deleteCta")}
                            triggerIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                            triggerTooltip={`${t("deleteCta")}: ${title}`}
                            confirmMessage={t("confirmDelete")}
                            confirmLabel={t("confirmDeleteLabel")}
                            cancelLabel={tStudio("cancelCta")}
                            loading={busyId === record.id}
                            onConfirm={() => onDelete(record)}
                          />
                        </>
                      )}
                    </div>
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
