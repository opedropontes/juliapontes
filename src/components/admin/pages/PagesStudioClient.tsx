"use client";

import {
  AdminActionButton,
  AdminListToolbar,
  AdminTrashToggle,
  buildPagedListUrl,
  useAdminPagedList,
  useAdminToast,
  useDebouncedValue,
} from "@/components/admin/ui";
import type { AdminInstitutionalPageRecord, AdminPagedResult } from "@/domain/admin/types";
import { useTranslateKey } from "@/i18n/translate-key";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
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

      <PagesListPanel
        items={list.data.items}
        total={list.data.total}
        page={list.data.page}
        pageSize={list.data.pageSize}
        loading={list.loading}
        showingTrash={showTrash}
        busyId={busyId}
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
