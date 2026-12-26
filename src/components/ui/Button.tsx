import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "outline" | "overlay" | "danger" | "quiet";
type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly loading?: boolean;
  readonly loadingText?: string;
  readonly children: ReactNode;
}

const VARIANT_CLASSES: Readonly<Record<ButtonVariant, string>> = {
  primary:
    "bg-[var(--color-brand-primary)] text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)] border border-transparent",
  secondary:
    "bg-[var(--color-brand-secondary)] text-[var(--color-onbrand)] hover:opacity-90 border border-transparent",
  outline:
    "bg-[var(--color-surface)] text-[var(--color-primary)] border border-[var(--color-hairline)] hover:bg-[var(--color-subtle)]",
  overlay:
    "bg-[#161412]/75 text-[#FCFBF7] border border-[#FCFBF7]/60 hover:bg-[#161412]/90",
  danger:
    "bg-[var(--color-danger-text)] text-[var(--color-onbrand)] hover:opacity-90 border border-transparent",
  quiet:
    "bg-transparent text-[var(--color-primary)] border border-transparent hover:bg-[var(--color-subtle)]",
};

const SIZE_CLASSES: Readonly<Record<ButtonSize, string>> = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-4 py-2.5 text-sm",
  lg: "px-5 py-3 text-sm",
};

/**
 * Botão reutilizável do Design System editorial (`Claro`/`Sépia`/`Escuro`).
 * Bloqueia cliques duplicados durante `loading` preservando legibilidade.
 */
export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  loadingText,
  disabled,
  className = "",
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-[var(--radius-sm)] font-medium transition-colors duration-100 disabled:cursor-not-allowed disabled:opacity-60 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()}
      {...rest}
    >
      {loading ? (
        <>
          <span
            aria-hidden="true"
            className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
          <span>{loadingText ?? children}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
