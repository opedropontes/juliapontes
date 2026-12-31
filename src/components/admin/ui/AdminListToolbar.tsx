"use client";

import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

export interface AdminListToolbarProps {
  readonly searchValue?: string;
  readonly onSearchChange?: (next: string) => void;
  readonly searchPlaceholder?: string;
  readonly searchAriaLabel?: string;
  readonly filters?: ReactNode;
  readonly actions?: ReactNode;
  readonly totalCount?: number;
}

/**
 * Barra superior padronizada para todas as listas e tabelas do Estúdio Administrativo:
 * - Esquerda: busca com ícone + filtros + contador discreto;
 * - Direita: botões de ação principal sempre na mesma posição.
 */
export function AdminListToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder,
  searchAriaLabel,
  filters,
  actions,
  totalCount,
}: AdminListToolbarProps) {
  const t = useTranslations("adminStudio.toolbar");
  const placeholder = searchPlaceholder ?? t("searchPlaceholder");

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 px-4 py-3.5 sm:px-5">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
        {onSearchChange !== undefined ? (
          <div className="relative flex w-full shrink-0 items-center sm:w-[240px]">
            <Search
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--admin-text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label={searchAriaLabel ?? placeholder}
              title={placeholder}
              placeholder={placeholder}
              value={searchValue ?? ""}
              onChange={(e) => onSearchChange(e.target.value)}
              className="jp-input h-control-md py-0 pl-9 pr-8 text-meta"
            />
            {searchValue ? (
              <button
                type="button"
                aria-label={t("clearSearch")}
                title={t("clearSearch")}
                onClick={() => onSearchChange("")}
                className="absolute right-2 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-pill text-[var(--admin-text-muted)] hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}

        {filters}

        {totalCount !== undefined ? (
          <span className="inline-flex h-control-sm items-center rounded-pill border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2.5 text-meta font-medium text-[var(--admin-text-muted)] tabular-nums">
            {t("resultsCount", { count: totalCount })}
          </span>
        ) : null}
      </div>

      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}
