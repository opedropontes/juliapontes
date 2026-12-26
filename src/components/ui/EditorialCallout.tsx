import type { ReactNode } from "react";

type CalloutTone = "info" | "success" | "warning" | "danger";

export interface EditorialCalloutProps {
  readonly tone?: CalloutTone;
  readonly title?: string;
  readonly role?: "status" | "alert" | "note";
  readonly children: ReactNode;
  readonly className?: string;
}

const TONE_STYLES: Readonly<Record<CalloutTone, string>> = {
  info: "border-l-[var(--color-brand-accent)] bg-[var(--color-info-bg)] text-[var(--color-primary)]",
  success:
    "border-l-[var(--color-success-text)] bg-[var(--color-success-bg)] text-[var(--color-primary)]",
  warning:
    "border-l-[var(--color-warning-text)] bg-[var(--color-warning-bg)] text-[var(--color-primary)]",
  danger:
    "border-l-[var(--color-danger-text)] bg-[var(--color-danger-bg)] text-[var(--color-primary)]",
};

/**
 * Chamada editorial com fio lateral de 3px (Design System §6 e §7.3).
 */
export function EditorialCallout({
  tone = "info",
  title,
  role,
  children,
  className = "",
}: EditorialCalloutProps) {
  return (
    <div
      role={role}
      className={`rounded-[var(--radius-sm)] border border-[var(--color-hairline)] border-l-[3px] px-4 py-3 text-sm leading-6 ${TONE_STYLES[tone]} ${className}`.trim()}
    >
      {title ? <p className="font-semibold text-[var(--color-primary)]">{title}</p> : null}
      <div className={title ? "mt-1 text-[var(--color-secondary)]" : ""}>{children}</div>
    </div>
  );
}
