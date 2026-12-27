"use client";

import { useRef, type KeyboardEvent } from "react";

export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly tooltip?: string;
  readonly badge?: string | number;
  readonly accent?: "primary" | "secondary";
}

export interface SegmentedControlProps<T extends string> {
  readonly label: string;
  readonly options: readonly SegmentedOption<T>[];
  readonly value: T;
  readonly onChange: (next: T) => void;
  readonly className?: string;
}

/**
 * Controle em pílulas táteis acessível (`role="radiogroup"`), com suporte a
 * setas, `Home` e `End` e alvo mínimo de 40px.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  className = "",
}: SegmentedControlProps<T>) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (index + 1) % options.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (index - 1 + options.length) % options.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = options.length - 1;
    }

    if (nextIndex !== null) {
      const nextOption = options[nextIndex];
      if (!nextOption) return;
      event.preventDefault();
      onChange(nextOption.value);
      buttonRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`inline-flex max-w-full flex-wrap items-center gap-1.5 ${className}`}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        const activeClasses =
          option.accent === "secondary"
            ? "border-[var(--admin-positive)] bg-[var(--admin-positive)] text-[var(--admin-on-accent)]"
            : "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]";

        return (
          <button
            key={option.value}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            type="button"
            role="radio"
            title={option.tooltip ?? option.label}
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={`inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
              selected
                ? activeClasses
                : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
            }`}
          >
            <span>{option.label}</span>
            {option.badge !== undefined ? (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] leading-none tabular-nums ${
                  selected
                    ? "bg-white/20 text-current"
                    : "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]"
                }`}
              >
                {option.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
