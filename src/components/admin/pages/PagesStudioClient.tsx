"use client";

import {
  AdminActionButton,
  AdminListToolbar,
  AdminTrashToggle,
  BulkActionsBar,
  BulkCheckbox,
  ConfirmInlineAction,
  adminApiFetch,
  buildPagedListUrl,
  useAdminPagedList,
  useAdminToast,
  useBulkSelection,
  useDebouncedValue,
} from "@/components/admin/ui";
import type {
  AdminBulkResult,
  AdminInstitutionalPageRecord,
  AdminPagedResult,
} from "@/domain/admin/types";
import { useTranslateKey } from "@/i18n/translate-key";
import { EyeOff, Globe, Plus, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { PageEditorDrawer } from "./PageEditorDrawer";
import { PagesListPanel } from "./PagesListPanel";
import {
  buildUpsertPagePayload,
  emptyPageDraft,
  recordToPageDraft,
  type PageDraft,
} from "./types";

export interface PagesStudioClientProps {
  readonly initialData: AdminPagedResult<AdminInstitutionalPageRecord>;
}

type ApiErrorPayload = { readonly error?: { readonly messageKey?: string } };

/** Ações disponíveis no lote de páginas institucionais. */
type PagesBulkAction = "publish" | "unpublish" | "trash" | "restore";

/**
 * Chave i18n da mensagem de sucesso (com `{count}`) de cada ação do lote de páginas.
 *
 * @param action Ação aplicada.
 * @returns Chave em `adminStudio.bulkActions`.
 * @throws Nunca lança.
 * @example
 * pagesBulkSuccessKey("restore"); // => "adminStudio.bulkActions.restoredCount"
 */
function pagesBulkSuccessKey(action: PagesBulkAction): string {
  if (action === "publish") return "adminStudio.bulkActions.publishedCount";
  if (action === "unpublish") return "adminStudio.bulkActions.unpublishedCount";
  if (action === "trash") return "adminStudio.bulkActions.trashedCount";
  return "adminStudio.bulkActions.restoredCount";
}

/**
 * Orquestrador de `/admin/paginas`: busca paginada no servidor, alternador de Lixeira,
 * abertura do editor (criar/editar) e ações de salvar, excluir (soft) e restaurar.
 *
 * @param props Página inicial pré-carregada pelo Server Component.
 * @returns Toolbar + tabela de páginas + drawer do editor.
 * @throws Nunca lança — erros de API viram toasts com a `messageKey` retornada.
 * @example
 * <PagesStudioClient initialData={{ items: [], total: 0, page: 1, pageSize: 10 }} />
 */
export function PagesStudioClient({ initialData }: PagesStudioClientProps) {
  const t = useTranslations("adminStudio.pages");
  const tStudio = useTranslations();
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const [page, setPage] = useState(initialData.page);
  const [pageSize, setPageSize] = useState(initialData.pageSize);
  const [showTrash, setShowTrash] = useState(false);
  const url = buildPagedListUrl("/api/admin/pages", {
    q: debouncedSearch,
    page,
    pageSize,
    deletedOnly: showTrash ? "1" : undefined,
  });
  const list = useAdminPagedList<AdminInstitutionalPageRecord>(initialData, url);

  const visibleIds = useMemo(() => list.data.items.map((record) => record.id), [list.data.items]);
  const sel = useBulkSelection(visibleIds);
  const [bulkBusy, setBulkBusy] = useState(false);

  const [draft, setDraft] = useState<PageDraft | null>(null);
  const [draftKey, setDraftKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  function openEditor(nextDraft: PageDraft) {
    setDraft(nextDraft);
    setDraftKey((prev) => prev + 1);
  }

  async function handleSave(current: PageDraft) {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildUpsertPagePayload(current)),
      });
      const data = (await res.json().catch(() => ({}))) as ApiErrorPayload;
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "adminStudio.pages.errors.saveFailed"),
        });
        return;
      }
      setDraft(null);
      list.reload();
      pushToast({ tone: "success", title: t("savedSuccess") });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(record: AdminInstitutionalPageRecord) {
    setBusyId(record.id);
    try {
      const res = await fetch(`/api/admin/pages/${record.id}`, { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as ApiErrorPayload;
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "adminStudio.pages.errors.deleteFailed"),
        });
        return;
      }
      list.reload();
      pushToast({ tone: "success", title: t("deletedSuccess") });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestore(record: AdminInstitutionalPageRecord) {
    setBusyId(record.id);
    try {
      const res = await fetch(`/api/admin/pages/${record.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore" }),
      });
      const data = (await res.json().catch(() => ({}))) as ApiErrorPayload;
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "adminStudio.pages.errors.restoreFailed"),
        });
        return;
      }
      list.reload();
      pushToast({ tone: "success", title: t("restoredSuccess") });
    } finally {
      setBusyId(null);
    }
  }

  /**
   * Executa a ação em lote nas páginas selecionadas (`POST /api/admin/pages/bulk`) e recarrega
   * a listagem (ativa ou Lixeira) ao fim.
   *
   * @param action `publish`, `unpublish`, `trash` ou `restore`.
   * @returns Promessa resolvida ao fim do request (sucesso ou erro já sinalizado por toast).
   * @throws Nunca lança — falhas de rede/HTTP viram toast de erro.
   * @example
   * await runBulk("publish"); // POST /api/admin/pages/bulk { ids: sel.selectedIds, action: "publish" }
   */
  async function runBulk(action: PagesBulkAction): Promise<void> {
    if (sel.count === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      const res = await adminApiFetch<AdminBulkResult>("/api/admin/pages/bulk", {
        method: "POST",
        body: { ids: sel.selectedIds, action },
      });
      if (!res.ok || res.data === null) {
        pushToast({
          tone: "error",
          title: translateKey(res.messageKey ?? "adminStudio.pages.errors.saveFailed"),
        });
        return;
      }
      const { updated, failed } = res.data;
      if (failed.length > 0) {
        pushToast({
          tone: updated === 0 ? "error" : "info",
          title: tStudio("adminStudio.bulkActions.partial", {
            count: updated,
            failed: failed.length,
          }),
        });
      } else {
        pushToast({
          tone: "success",
          title: tStudio(pagesBulkSuccessKey(action), { count: updated }),
        });
      }
      sel.clear();
      list.reload();
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <AdminListToolbar
        searchValue={search}
        onSearchChange={(next) => {
          setSearch(next);
          setPage(1);
        }}
        searchPlaceholder={t("searchPlaceholder")}
        searchAriaLabel={t("searchPlaceholder")}
        totalCount={list.data.total}
        filters={
          list.data.items.length > 0 ? (
            <BulkCheckbox
              checked={sel.allSelected}
              indeterminate={sel.count > 0 && !sel.allSelected}
              label={tStudio("adminStudio.bulk.selectAll")}
              onChange={sel.toggleAll}
              disabled={bulkBusy}
            />
          ) : undefined
        }
        actions={
          <>
            <AdminTrashToggle
              showingTrash={showTrash}
              onToggle={() => {
                setShowTrash((prev) => !prev);
                setPage(1);
              }}
              loading={list.loading}
            />
            <AdminActionButton
              icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              label={t("newCta")}
              tooltip={t("newTitle")}
              variant="primary"
              onClick={() => openEditor(emptyPageDraft())}
            />
          </>
        }
      />

      <BulkActionsBar count={sel.count} onClear={sel.clear}>
        {showTrash ? (
          <AdminActionButton
            icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            label={tStudio("adminStudio.bulkActions.restore")}
            tooltip={tStudio("adminStudio.bulkActions.restore")}
            onClick={() => {
              void runBulk("restore");
            }}
            disabled={bulkBusy}
          />
        ) : (
          <>
            <AdminActionButton
              icon={<Globe className="h-3.5 w-3.5" aria-hidden="true" />}
              label={tStudio("adminStudio.bulkActions.publish")}
              tooltip={tStudio("adminStudio.bulkActions.publish")}
              onClick={() => {
                void runBulk("publish");
              }}
              disabled={bulkBusy}
            />
            <AdminActionButton
              icon={<EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}
              label={tStudio("adminStudio.bulkActions.unpublish")}
              tooltip={tStudio("adminStudio.bulkActions.unpublish")}
              onClick={() => {
                void runBulk("unpublish");
              }}
              disabled={bulkBusy}
            />
            <ConfirmInlineAction
              triggerLabel={tStudio("adminStudio.bulkActions.trash")}
              triggerTooltip={tStudio("adminStudio.bulkActions.trash")}
              confirmMessage={tStudio("adminStudio.bulkActions.confirmTrash")}
              confirmLabel={tStudio("adminStudio.bulkActions.confirmLabel")}
              cancelLabel={tStudio("adminStudio.cancelCta")}
              loading={bulkBusy}
              onConfirm={() => runBulk("trash")}
            />
          </>
        )}
      </BulkActionsBar>

      <PagesListPanel
        items={list.data.items}
        total={list.data.total}
        page={list.data.page}
        pageSize={list.data.pageSize}
        loading={list.loading}
        showingTrash={showTrash}
        busyId={busyId}
        selection={{
          isSelected: sel.isSelected,
          onToggle: sel.toggle,
          disabled: bulkBusy,
        }}
        onPageChange={setPage}
        onPageSizeChange={(next) => {
          setPageSize(next);
          setPage(1);
        }}
        onEdit={(record) => openEditor(recordToPageDraft(record))}
        onCreate={() => openEditor(emptyPageDraft())}
        onDelete={handleDelete}
        onRestore={handleRestore}
      />

      {draft ? (
        <PageEditorDrawer
          key={draftKey}
          draft={draft}
          saving={saving}
          onChange={setDraft}
          onClose={() => setDraft(null)}
          onSave={handleSave}
        />
      ) : null}
    </section>
  );
}
