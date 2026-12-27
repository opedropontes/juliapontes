"use client";

import { CEFR_ORDER, formatCourseCefrLevelsLabel } from "@/domain/shared/soft-delete";
import type { CefrLevel } from "@/domain/taxonomy/types";

export interface CefrMultiSelectProps {
  readonly value: readonly CefrLevel[];
  readonly onChange: (next: CefrLevel[]) => void;
  readonly label?: string;
  readonly allowAllOption?: boolean;
  readonly allLabel?: string;
  readonly helperText?: string;
  readonly id?: string;
}

/**
 * Seletor padronizado multiselect de níveis CEFR (`A1`–`C2`), compartilhado entre
 * Cursos e Materiais de Apoio. Quando `allowAllOption` está ativo, lista vazia
 * representa "Todos os níveis".
 */
export function CefrMultiSelect({
  value,
  onChange,
  label,
  allowAllOption = false,
  allLabel = "Todos os níveis",
  helperText,
  id,
}: CefrMultiSelectProps) {
  const isAll = allowAllOption && value.length === 0;
  const formatted = formatCourseCefrLevelsLabel(value, allLabel);

  function toggleLevel(level: CefrLevel) {
    if (value.includes(level)) {
      const next = value.filter((item) => item !== level);
      if (next.length === 0 && !allowAllOption) {
        return;
      }
      onChange(next);
      return;
    }
    const next = CEFR_ORDER.filter((item) => item === level || value.includes(item));
    onChange(next);
  }

  return (
    <div id={id} className="flex flex-col gap-1.5">
      {label ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--color-primary)]">{label}</span>
          <span className="rounded-full bg-[var(--admin-surface-muted)] px-2 py-0.5 text-[11px] font-semibold text-[var(--admin-text-muted)]">
            {formatted}
          </span>
        </div>
      ) : null}

      <div
        role="group"
        aria-label={label ?? "CEFR"}
        className="flex flex-wrap items-center gap-1.5"
      >
        {allowAllOption ? (
          <button
            type="button"
            aria-pressed={isAll}
            title={allLabel}
            onClick={() => onChange([])}
            className={`min-h-[34px] cursor-pointer rounded-full border px-3 text-xs font-semibold transition-colors ${
              isAll
                ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:border-[var(--admin-accent)]/40 hover:text-[var(--admin-text)]"
            }`}
          >
            {allLabel}
          </button>
        ) : null}

        {CEFR_ORDER.map((lvl) => {
          const active = value.includes(lvl);
          return (
            <button
              key={lvl}
              type="button"
              aria-pressed={active}
              title={`CEFR ${lvl}`}
              onClick={() => toggleLevel(lvl)}
              className={`min-h-[34px] min-w-[42px] cursor-pointer rounded-full border px-2.5 text-xs font-semibold transition-colors ${
                active
                  ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                  : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:border-[var(--admin-accent)]/40 hover:text-[var(--admin-text)]"
              }`}
            >
              {lvl}
            </button>
          );
        })}
      </div>

      {helperText ? (
        <span className="text-[11px] text-[var(--admin-text-muted)]">{helperText}</span>
      ) : null}
    </div>
  );
}
