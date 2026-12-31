"use client";

import {
  AdminActionButton,
  ConfirmInlineAction,
  EmptyStateCard,
  useAdminToast,
} from "@/components/admin/ui";
import type { AdminNavigationItemRecord } from "@/domain/admin/types";
import { ListMusic, Plus, Save, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  isNavigationRowValid,
  rowDraftFromRecord,
  type NavigationItemPayload,
  type NavigationRowDraft,
} from "./types";

export interface NavItemsPanelProps {
  readonly items: readonly AdminNavigationItemRecord[];
  readonly busyId: string | null;
  readonly onSave: (payload: NavigationItemPayload) => Promise<boolean>;
  readonly onDelete: (itemId: string) => Promise<void>;
}

function rowsFromItems(items: readonly AdminNavigationItemRecord[]): NavigationRowDraft[] {
  return items.map(rowDraftFromRecord);
}

function nextPosition(rows: readonly NavigationRowDraft[]): number {
  const max = rows.reduce((acc, row) => (row.position > acc ? row.position : acc), 0);
  return Math.min(max + 1, 999);
}

/**
 * Painel único de configuração do menu (aba Menu da Aparência, Fase F — #126): lista os itens
 * com rótulos PT/IT, destino, posição, visibilidade e as flags "Cabeçalho"/"Rodapé"; permite
 * adicionar, salvar (`POST /api/admin/navigation`) e excluir (`DELETE /api/admin/navigation/:itemId`).
 * Item com as duas flags desmarcadas é recusado no cliente e no servidor (FR-003).
 *
 * @param props Itens persistidos, item ocupado e handlers do orquestrador.
 * @returns Lista única de formulários de item ou estado vazio com CTA de adicionar.
 * @throws Nunca lança — falhas de API viram toasts no orquestrador.
 * @example
 * <NavItemsPanel items={navItems} busyId={null} onSave={save} onDelete={remove} />
 */
export function NavItemsPanel({ items, busyId, onSave, onDelete }: NavItemsPanelProps) {
  const t = useTranslations("adminStudio.texts");
  const tStudio = useTranslations("adminStudio");
  const { pushToast } = useAdminToast();
  // O orquestrador remonta o painel (`key` por versão dos dados) a cada recarga do servidor,
  // então as linhas nascem dos itens recebidos sem efeito de sincronização.
  const [rows, setRows] = useState<NavigationRowDraft[]>(() => rowsFromItems(items));

  const title = t("menu.title");

  function updateRow(uid: string, patch: Partial<NavigationRowDraft>) {
    setRows((prev) => prev.map((row) => (row.uid === uid ? { ...row, ...patch } : row)));
  }

  function addRow() {
    setRows((prev) => [
      ...prev,
      {
        uid: `new-${Date.now()}-${prev.length}`,
        id: null,
        href: "",
        labelPt: "",
        labelIt: "",
        position: nextPosition(prev),
        isVisible: true,
        showInHeader: true,
        showInFooter: false,
      },
    ]);
  }

  async function handleSaveRow(row: NavigationRowDraft) {
    if (!isNavigationRowValid(row)) {
      pushToast({ tone: "error", title: t("menu.invalid") });
      return;
    }
    await onSave({
      id: row.id ?? undefined,
      href: row.href.trim(),
      labelPt: row.labelPt.trim(),
      labelIt: row.labelIt.trim(),
      position: row.position,
      isVisible: row.isVisible,
      showInHeader: row.showInHeader,
      showInFooter: row.showInFooter,
    });
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--admin-border)] pb-3">
        <div>
          <h2 className="font-serif text-reading font-semibold text-[var(--admin-text)]">{title}</h2>
          <p className="text-meta text-[var(--admin-text-muted)]">{t("menu.subtitle")}</p>
        </div>
        <AdminActionButton
          icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
          label={t("menu.addCta")}
          tooltip={t("menu.addCta")}
          variant="primary"
          onClick={addRow}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyStateCard
          icon={<ListMusic className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
          title={t("menu.emptyTitle")}
          description={t("menu.emptyDescription")}
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => {
            const uid = row.uid;
            const persistedId = row.id;
            const busy = busyId === (persistedId ?? "new");
            return (
              <li
                key={uid}
                className="flex flex-col gap-3 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-meta font-semibold text-[var(--admin-text)]">
                    {row.id ? row.href || title : t("menu.newItemBadge")}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <AdminActionButton
                      icon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
                      label={busy ? t("menu.savingCta") : t("menu.saveCta")}
                      tooltip={t("menu.saveCta")}
                      variant="primary"
                      disabled={busy}
                      onClick={() => void handleSaveRow(row)}
                    />
                    {persistedId ? (
                      <ConfirmInlineAction
                        triggerLabel={tStudio("deleteCta")}
                        triggerTooltip={t("menu.confirmDeleteLabel")}
                        triggerIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        triggerSrSuffix={row.labelPt || row.href}
                        confirmMessage={t("menu.confirmDelete")}
                        confirmLabel={t("menu.confirmDeleteLabel")}
                        cancelLabel={tStudio("cancelCta")}
                        loading={busy}
                        onConfirm={() => onDelete(persistedId)}
                      />
                    ) : null}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`${uid}-label-pt`} className="text-meta font-medium">
                      {t("menu.labelPt")}
                    </label>
                    <input
                      id={`${uid}-label-pt`}
                      type="text"
                      maxLength={120}
                      value={row.labelPt}
                      onChange={(event) => updateRow(uid, { labelPt: event.target.value })}
                      className="jp-input"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`${uid}-label-it`} className="text-meta font-medium">
                      {t("menu.labelIt")}
                    </label>
                    <input
                      id={`${uid}-label-it`}
                      type="text"
                      maxLength={120}
                      value={row.labelIt}
                      onChange={(event) => updateRow(uid, { labelIt: event.target.value })}
                      className="jp-input"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`${uid}-href`} className="text-meta font-medium">
                      {t("menu.href")}
                    </label>
                    <input
                      id={`${uid}-href`}
                      type="text"
                      maxLength={500}
                      value={row.href}
                      onChange={(event) => updateRow(uid, { href: event.target.value })}
                      className="jp-input"
                    />
                  </div>
                  <div className="flex flex-wrap items-end gap-4">
                    <div className="flex flex-col gap-1">
                      <label htmlFor={`${uid}-position`} className="text-meta font-medium">
                        {t("menu.position")}
                      </label>
                      <input
                        id={`${uid}-position`}
                        type="number"
                        min={1}
                        max={999}
                        value={row.position}
                        onChange={(event) =>
                          updateRow(uid, { position: Number.parseInt(event.target.value, 10) || 0 })
                        }
                        className="jp-input w-24"
                      />
                    </div>
                    <label
                      htmlFor={`${uid}-visible`}
                      className="flex min-h-control-md items-center gap-2 text-meta font-medium"
                    >
                      <input
                        id={`${uid}-visible`}
                        type="checkbox"
                        checked={row.isVisible}
                        onChange={(event) => updateRow(uid, { isVisible: event.target.checked })}
                        className="h-4 w-4"
                      />
                      {t("menu.visible")}
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
                    <label
                      htmlFor={`${uid}-header`}
                      className="flex min-h-control-md items-center gap-2 text-meta font-medium"
                    >
                      <input
                        id={`${uid}-header`}
                        type="checkbox"
                        checked={row.showInHeader}
                        onChange={(event) =>
                          updateRow(uid, { showInHeader: event.target.checked })
                        }
                        className="h-4 w-4"
                      />
                      {t("menu.showInHeader")}
                    </label>
                    <label
                      htmlFor={`${uid}-footer`}
                      className="flex min-h-control-md items-center gap-2 text-meta font-medium"
                    >
                      <input
                        id={`${uid}-footer`}
                        type="checkbox"
                        checked={row.showInFooter}
                        onChange={(event) =>
                          updateRow(uid, { showInFooter: event.target.checked })
                        }
                        className="h-4 w-4"
                      />
                      {t("menu.showInFooter")}
                    </label>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}