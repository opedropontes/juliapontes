"use client";

import { useRef, type KeyboardEvent } from "react";

export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly tooltip?: string;
  readonly badge?: string | number;
  readonly accent?: "primary" | "secondary";
  /** Desabilita a pílula (não clicável e ignorada na navegação por setas). */
  readonly disabled?: boolean;
}

/**
 * Índice da próxima opção habilitada a partir de `from` no sentido `step` (com volta circular).
 *
 * @param options Opções do controle segmentado.
 * @param from Índice atual.
 * @param step `1` avança (→/↓) ou `-1` retrocede (←/↑).
 * @returns Índice habilitado encontrado ou `null` quando todas estão desabilitadas.
 * @throws Nunca lança.
 * @example
 * nextEnabledIndex([{ value: "a", label: "A" }, { value: "b", label: "B", disabled: true }], 0, 1); // => 0
 */
function nextEnabledIndex<T extends string>(
  options: readonly SegmentedOption<T>[],
  from: number,
  step: 1 | -1,
): number | null {
  const total = options.length;
  for (let offset = 1; offset <= total; offset += 1) {
    const index = (((from + step * offset) % total) + total) % total;
    if (options[index]?.disabled !== true) return index;
  }
  return null;
}

/**
 * Índice da primeira (`fromEnd = false`) ou da última (`fromEnd = true`) opção habilitada.
 *
 * @param options Opções do controle segmentado.
 * @param fromEnd `true` busca do fim para o começo (tecla `End`).
 * @returns Índice habilitado ou `null` quando todas estão desabilitadas.
 * @throws Nunca lança.
 * @example
 * edgeEnabledIndex([{ value: "a", label: "A", disabled: true }, { value: "b", label: "B" }], false); // => 1
 */
function edgeEnabledIndex<T extends string>(
  options: readonly SegmentedOption<T>[],
  fromEnd: boolean,
): number | null {
  for (let i = 0; i < options.length; i += 1) {
    const index = fromEnd ? options.length - 1 - i : i;
    if (options[index]?.disabled !== true) return index;
  }
  return null;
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
      nextIndex = nextEnabledIndex(options, index, 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = nextEnabledIndex(options, index, -1);
    } else if (event.key === "Home") {
      nextIndex = edgeEnabledIndex(options, false);
    } else if (event.key === "End") {
      nextIndex = edgeEnabledIndex(options, true);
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
            disabled={option.disabled}
            tabIndex={selected ? 0 : -1}
            onClick={() => {
              if (option.disabled !== true) onChange(option.value);
            }}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-pill border px-3.5 py-1.5 text-meta font-medium transition-colors ${
              option.disabled === true
                ? "cursor-not-allowed border-[var(--admin-border-strong)] bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)] opacity-60"
                : selected
                  ? `cursor-pointer ${activeClasses}`
                  : "cursor-pointer border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
            }`}
          >
            <span>{option.label}</span>
            {option.badge !== undefined ? (
              <span
                className={`rounded-pill px-1.5 py-0.5 text-meta leading-none tabular-nums ${
                  selected
                    ? "bg-[var(--admin-on-accent)]/20 text-current"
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
