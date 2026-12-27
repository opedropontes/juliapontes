"use client";

import { Check, Plus, Search, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { AdminActionButton } from "./AdminActionButton";

export interface AdminPickerItemBadge {
  readonly label: string;
  readonly tone?: "accent" | "positive" | "neutral";
}

export interface AdminPickerItem {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string | null;
  readonly badges?: readonly AdminPickerItemBadge[];
  readonly alreadyLinked?: boolean;
}

export interface AdminSearchableEntityPickerProps {
  readonly searchValue: string;
  readonly onSearchChange: (value: string) => void;
  readonly searchPlaceholder: string;
  readonly clearSearchLabel?: string;
  readonly filters?: ReactNode;
  readonly items: readonly AdminPickerItem[];
  readonly selectLabel: string;
  readonly alreadyLinkedLabel: string;
  readonly emptyLabel: string;
  readonly resultsCountLabel?: string;
  readonly loadMoreLabel?: string;
  readonly busyId?: string | null;
  readonly initialLimit?: number;
  readonly onSelect: (id: string) => void;
}

/**
 * Seletor com busca instantânea, filtros combinados e lista paginável para vincular
 * Quizzes, Listas de Exercícios, Materiais de Apoio e Perguntas do Banco sem depender de `<select>`.
 */
export function AdminSearchableEntityPicker({
  searchValue,
  onSearchChange,
  searchPlaceholder,
  clearSearchLabel = "Limpar busca",
  filters,
  items,
  selectLabel,
  alreadyLinkedLabel,
  emptyLabel,
  resultsCountLabel,
  loadMoreLabel = "Mostrar mais",
  busyId = null,
  initialLimit = 8,
  onSelect,
}: AdminSearchableEntityPickerProps) {
  const [visibleLimit, setVisibleLimit] = useState(initialLimit);
  const visibleItems = items.slice(0, visibleLimit);
  const hasMore = items.length > visibleLimit;

  function badgeToneClass(tone: AdminPickerItemBadge["tone"]): string {
    if (tone === "accent") {
      return "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]";
    }
    if (tone === "positive") {
      return "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]";
    }
    return "border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]";
  }

  return (
    <div className="flex flex-col gap-3 rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3.5">
      <search className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--admin-text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label={searchPlaceholder}
            placeholder={searchPlaceholder}
            value={searchValue}
            onChange={(e) => {
              onSearchChange(e.target.value);
              setVisibleLimit(initialLimit);
            }}
            className="jp-input jp-toolbar-search py-1.5 pr-8 text-xs"
          />
          {searchValue ? (
            <button
              type="button"
              title={clearSearchLabel}
              aria-label={clearSearchLabel}
              onClick={() => {
                onSearchChange("");
                setVisibleLimit(initialLimit);
              }}
              className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-[var(--admin-text-muted)] hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        {filters}
        {resultsCountLabel ? (
          <span className="rounded-full border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-2.5 py-1 text-[11px] font-medium text-[var(--admin-text-muted)] tabular-nums">
            {resultsCountLabel}
          </span>
        ) : null}
      </search>

      {items.length === 0 ? (
        <p className="rounded-[10px] border border-dashed border-[var(--admin-border)] px-4 py-6 text-center text-xs text-[var(--admin-text-muted)]">
          {emptyLabel}
        </p>
      ) : (
        <ul className="max-h-[340px] divide-y divide-[var(--admin-border)]/70 overflow-y-auto rounded-[10px] border border-[var(--admin-border)]">
          {visibleItems.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs hover:bg-[var(--admin-surface-muted)]/45"
            >
              <div className="min-w-0 flex-1 space-y-1">
                {item.badges && item.badges.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.badges.map((b, idx) => (
                      <span
                        key={`${b.label}-${idx}`}
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badgeToneClass(b.tone)}`}
                      >
                        {b.label}
                      </span>
                    ))}
                  </div>
                ) : null}
                <p className="font-semibold text-[var(--admin-text)]">{item.title}</p>
                {item.subtitle ? (
                  <p className="truncate text-[11px] text-[var(--admin-text-muted)]">
                    {item.subtitle}
                  </p>
                ) : null}
              </div>

              <div className="shrink-0">
                {item.alreadyLinked ? (
                  <span className="inline-flex min-h-[32px] items-center gap-1 rounded-full bg-[var(--admin-positive-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--admin-positive)]">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{alreadyLinkedLabel}</span>
                  </span>
                ) : (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={selectLabel}
                    tooltip={`${selectLabel}: ${item.title}`}
                    variant="primary"
                    disabled={busyId === item.id}
                    onClick={() => onSelect(item.id)}
                    className="min-h-[34px] px-2.5 text-[11px]"
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {hasMore ? (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + initialLimit)}
            className="cursor-pointer rounded-full border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-3 py-1 text-xs font-medium text-[var(--admin-text)] hover:bg-[var(--admin-border)]/50"
          >
            {loadMoreLabel} ({items.length - visibleLimit})
          </button>
        </div>
      ) : null}
    </div>
  );
}
