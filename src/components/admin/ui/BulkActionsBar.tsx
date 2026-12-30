"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

export interface BulkActionsBarProps {
  /** Quantidade selecionada; a barra não renderiza nada quando `0`. */
  readonly count: number;
  /** Limpa a seleção (botão "Limpar seleção"). */
  readonly onClear: () => void;
  /** Botões de ação em lote da listagem. */
  readonly children: ReactNode;
}

/**
 * Barra fixa de ações em lote — aparece quando há seleção, mostra o contador
 * traduzido, as ações da listagem e o botão de limpar.
 *
 * @param props - Contador, callback de limpar e ações.
 * @returns Região acessível com contador + ações + "Limpar seleção", ou `null` sem seleção.
 * @throws Nunca lança.
 * @example
 * <BulkActionsBar count={sel.count} onClear={sel.clear}>
 *   <AdminActionButton label={markReadLabel} onClick={markSelectedAsRead} />
 * </BulkActionsBar>;
 */
export function BulkActionsBar({ count, onClear, children }: BulkActionsBarProps) {
  const t = useTranslations("adminStudio.bulk");
  if (count === 0) return null;
  return (
    <div
      role="region"
      aria-label={t("region")}
      className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/70 px-4 py-2.5 sm:px-5"
    >
      <span className="text-meta font-semibold tabular-nums text-[var(--admin-text)]">
        {t("selectedCount", { count })}
      </span>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
      <button type="button" onClick={onClear} className="ml-auto text-meta underline">
        {t("clear")}
      </button>
    </div>
  );
}
