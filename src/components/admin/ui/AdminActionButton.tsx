"use client";

import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";

export type AdminActionVariant = "primary" | "outline" | "ghost" | "danger";

const VARIANT_CLASSES: Record<AdminActionVariant, string> = {
  primary:
    "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)] hover:bg-[var(--admin-accent-hover)]",
  outline:
    "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text)] hover:bg-[var(--admin-surface-muted)]",
  ghost:
    "border-transparent bg-transparent text-[var(--admin-text-muted)] hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]",
  danger:
    "border-[var(--admin-alert)]/40 bg-[var(--admin-surface)] text-[var(--admin-alert)] hover:bg-[var(--admin-alert-soft)]",
};

export interface AdminActionButtonProps {
  readonly icon: ReactNode;
  readonly label: string;
  readonly tooltip: string;
  readonly variant?: AdminActionVariant;
  readonly type?: "button" | "submit" | "reset";
  readonly disabled?: boolean;
  readonly onClick?: () => void;
  readonly className?: string;
  readonly ariaPressed?: boolean;
}

/**
 * Botão padronizado do Estúdio Administrativo: sempre ícone + texto visível + tooltip (`title`).
 */
export function AdminActionButton({
  icon,
  label,
  tooltip,
  variant = "outline",
  type = "button",
  disabled = false,
  onClick,
  className = "",
  ariaPressed,
}: AdminActionButtonProps) {
  return (
    <button
      type={type}
      title={tooltip}
      disabled={disabled}
      aria-pressed={ariaPressed}
      onClick={onClick}
      className={`inline-flex min-h-control-md cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-control border px-3 py-1.5 text-meta font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${VARIANT_CLASSES[variant]} ${className}`}
    >
      <span className="inline-flex shrink-0 items-center" aria-hidden="true">
        {icon}
      </span>
      <span>{label}</span>
    </button>
  );
}

export interface AdminActionLinkProps {
  readonly href: string;
  readonly icon: ReactNode;
  readonly label: string;
  readonly tooltip: string;
  readonly variant?: AdminActionVariant;
  readonly external?: boolean;
  readonly className?: string;
}

/**
 * Link de ação padronizado do Estúdio Administrativo: sempre ícone + texto + tooltip (`title`).
 */
export function AdminActionLink({
  href,
  icon,
  label,
  tooltip,
  variant = "outline",
  external = false,
  className = "",
}: AdminActionLinkProps) {
  const cls = `inline-flex min-h-control-md items-center justify-center gap-1.5 whitespace-nowrap rounded-control border px-3 py-1.5 text-meta font-medium transition-colors ${VARIANT_CLASSES[variant]} ${className}`;

  if (external || href.startsWith("http") || href.startsWith("/api/") || href.startsWith("mailto:")) {
    return (
      <a
        href={href}
        title={tooltip}
        target={href.startsWith("mailto:") ? undefined : "_blank"}
        rel={href.startsWith("mailto:") ? undefined : "noopener noreferrer"}
        className={cls}
      >
        <span className="inline-flex shrink-0 items-center" aria-hidden="true">
          {icon}
        </span>
        <span>{label}</span>
      </a>
    );
  }

  return (
    <Link href={href} title={tooltip} className={cls}>
      <span className="inline-flex shrink-0 items-center" aria-hidden="true">
        {icon}
      </span>
      <span>{label}</span>
    </Link>
  );
}
