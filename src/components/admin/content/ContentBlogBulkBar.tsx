"use client";

import { EyeOff, Globe } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  AdminActionButton,
  BulkActionsBar,
  ConfirmInlineAction,
  adminApiFetch,
  useAdminToast,
} from "@/components/admin/ui";
import type { AdminBulkResult } from "@/domain/admin/types";

/** Ações disponíveis no lote de artigos do blog. */
type BlogBulkAction = "publish" | "unpublish" | "trash";

export interface ContentBlogBulkBarProps {
  /** Quantidade selecionada na página; a barra some quando `0`. */
  readonly count: number;
  /** Ids selecionados (enviados como `ids` do `POST /api/admin/blog/bulk`). */
  readonly selectedIds: readonly string[];
  /** Limpa a seleção após o sucesso. */
  readonly onClear: () => void;
  /** Recarrega a lista de artigos após o sucesso (`refreshPosts`). */
  readonly onReload: () => Promise<void>;
}

/**
 * Chave i18n da mensagem de sucesso (com `{count}`) de cada ação do lote de artigos.
 *
 * @param action Ação aplicada.
 * @returns Chave em `adminStudio.bulkActions`.
 * @throws Nunca lança.
 * @example
 * blogBulkSuccessKey("publish"); // => "adminStudio.bulkActions.publishedCount"
 */
function blogBulkSuccessKey(action: BlogBulkAction): string {
  if (action === "publish") return "adminStudio.bulkActions.publishedCount";
  if (action === "unpublish") return "adminStudio.bulkActions.unpublishedCount";
  return "adminStudio.bulkActions.trashedCount";
}

/**
 * Barra de ações em lote da listagem de Artigos (`ContentBlogBulkBar`, FR-006): publica,
 * despublica ou move artigos selecionados para a Lixeira via `POST /api/admin/blog/bulk`
 * (`{ ids, action }`), com confirmação inline na lixeira. Em sucesso dá toast, limpa a seleção e
 * recarrega a lista; em falha parcial avisa quantos ids falharam.
 *
 * @param props Seleção atual (`count`, `selectedIds`) e callbacks `onClear`/`onReload`.
 * @returns `<BulkActionsBar>` com os três botões (ou `null` sem seleção).
 * @throws Nunca lança — erros de rede/API viram toasts.
 * @example
 * <ContentBlogBulkBar count={sel.count} selectedIds={sel.selectedIds} onClear={sel.clear}
 *   onReload={() => refreshPosts()} />
 */
export function ContentBlogBulkBar({
  count,
  selectedIds,
  onClear,
  onReload,
}: ContentBlogBulkBarProps) {
  const t = useTranslations();
  const { pushToast } = useAdminToast();
  const [busy, setBusy] = useState(false);

  /**
   * Executa a ação em lote nos artigos selecionados e ressincroniza a listagem.
   *
   * @param action `publish`, `unpublish` ou `trash`.
   * @returns Promessa resolvida ao fim do request (sucesso ou erro já sinalizado por toast).
   * @throws Nunca lança — falhas de rede/HTTP viram toast de erro.
   * @example
   * await runBulk("publish"); // POST /api/admin/blog/bulk { ids: selectedIds, action: "publish" }
   */
  async function runBulk(action: BlogBulkAction): Promise<void> {
    if (selectedIds.length === 0 || busy) return;
    setBusy(true);
    try {
      const res = await adminApiFetch<AdminBulkResult>("/api/admin/blog/bulk", {
        method: "POST",
        body: { ids: selectedIds, action },
      });
      if (!res.ok || res.data === null) {
        pushToast({ tone: "error", title: t(res.messageKey ?? "errors.generic") });
        return;
      }
      const { updated, failed } = res.data;
      if (failed.length > 0) {
        pushToast({
          tone: updated === 0 ? "error" : "info",
          title: t("adminStudio.bulkActions.partial", { count: updated, failed: failed.length }),
        });
      } else {
        pushToast({ tone: "success", title: t(blogBulkSuccessKey(action), { count: updated }) });
      }
      onClear();
      await onReload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <BulkActionsBar count={count} onClear={onClear}>
      <AdminActionButton
        icon={<Globe className="h-3.5 w-3.5" aria-hidden="true" />}
        label={t("adminStudio.bulkActions.publish")}
        tooltip={t("adminStudio.bulkActions.publish")}
        onClick={() => {
          void runBulk("publish");
        }}
        disabled={busy}
      />
      <AdminActionButton
        icon={<EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}
        label={t("adminStudio.bulkActions.unpublish")}
        tooltip={t("adminStudio.bulkActions.unpublish")}
        onClick={() => {
          void runBulk("unpublish");
        }}
        disabled={busy}
      />
      <ConfirmInlineAction
        triggerLabel={t("adminStudio.bulkActions.trash")}
        triggerTooltip={t("adminStudio.bulkActions.trash")}
        confirmMessage={t("adminStudio.bulkActions.confirmTrash")}
        confirmLabel={t("adminStudio.bulkActions.confirmLabel")}
        cancelLabel={t("adminStudio.cancelCta")}
        loading={busy}
        onConfirm={() => runBulk("trash")}
      />
    </BulkActionsBar>
  );
}
