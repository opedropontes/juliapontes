"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

export interface AdminPaginationProps {
  readonly totalItems: number;
  readonly page: number;
  readonly pageSize: number;
  readonly onPageChange: (nextPage: number) => void;
  readonly onPageSizeChange?: (nextSize: number) => void;
  readonly pageSizeOptions?: readonly number[];
}

/**
 * Paginação padronizada para listas e tabelas do Estúdio Administrativo.
 * Exibe intervalo atual (`Mostrando X–Y de Z`), seletor opcional de itens por página
 * e botões com ícone + texto + tooltip.
 */
export function AdminPagination({
  totalItems,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 20, 50],
}: AdminPaginationProps) {
  const t = useTranslations("adminStudio.pagination");
  if (totalItems === 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  const visiblePages: Array<number | "ellipsis"> = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) visiblePages.push(i);
  } else {
    visiblePages.push(1);
    if (safePage > 3) visiblePages.push("ellipsis");
    const minP = Math.max(2, safePage - 1);
    const maxP = Math.min(totalPages - 1, safePage + 1);
    for (let i = minP; i <= maxP; i++) visiblePages.push(i);
    if (safePage < totalPages - 2) visiblePages.push("ellipsis");
    visiblePages.push(totalPages);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/45 px-4 py-3 text-meta text-[var(--admin-text-muted)] sm:px-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="tabular-nums">
          {t("showing", { start, end, total: totalItems })}
        </span>
        {onPageSizeChange ? (
          <label className="inline-flex items-center gap-2">
            <span>{t("perPage")}</span>
            <select
              aria-label={t("perPage")}
              title={t("perPage")}
              value={pageSize}
              onChange={(e) => {
                onPageSizeChange(Number(e.target.value));
                onPageChange(1);
              }}
              className="rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2 py-1 text-meta text-[var(--admin-text)] tabular-nums"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {totalPages > 1 ? (
        <nav aria-label={t("navLabel")} className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={safePage <= 1}
            title={t("previousTooltip")}
            onClick={() => onPageChange(safePage - 1)}
            className="inline-flex min-h-control-sm cursor-pointer items-center gap-1 rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 text-meta font-medium text-[var(--admin-text)] transition-colors hover:bg-[var(--admin-surface-muted)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("previous")}</span>
          </button>

          {visiblePages.map((entry, idx) =>
            entry === "ellipsis" ? (
              <span key={`e-${idx}`} className="px-1 text-[var(--admin-text-muted)]" aria-hidden="true">
                …
              </span>
            ) : (
              <button
                key={entry}
                type="button"
                aria-current={entry === safePage ? "page" : undefined}
                title={t("pageTooltip", { page: entry })}
                onClick={() => onPageChange(entry)}
                className={`inline-flex h-control-sm min-w-control-sm cursor-pointer items-center justify-center rounded-control border px-2 text-meta font-semibold tabular-nums transition-colors ${
                  entry === safePage
                    ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                    : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text)] hover:bg-[var(--admin-surface-muted)]"
                }`}
              >
                {entry}
              </button>
            ),
          )}

          <button
            type="button"
            disabled={safePage >= totalPages}
            title={t("nextTooltip")}
            onClick={() => onPageChange(safePage + 1)}
            className="inline-flex min-h-control-sm cursor-pointer items-center gap-1 rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 text-meta font-medium text-[var(--admin-text)] transition-colors hover:bg-[var(--admin-surface-muted)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span>{t("next")}</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </nav>
      ) : null}
    </div>
  );
}
