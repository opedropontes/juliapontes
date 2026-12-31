"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

export interface SideDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly subtitle?: string;
  readonly icon?: ReactNode;
  readonly badge?: ReactNode;
  readonly closeLabel: string;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}

/**
 * Painel lateral deslizante baseado em `<dialog>` nativo ancorado à direita.
 * Mantém a grade de módulos visível ao fundo e fecha via `Esc` ou clique fora.
 */
export function SideDrawer({
  open,
  onClose,
  title,
  subtitle,
  icon,
  badge,
  closeLabel,
  footer,
  children,
}: SideDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="jp-side-drawer"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <div className="flex h-full flex-col">
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--admin-border)] px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-start gap-3">
            {icon ? (
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-card bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]">
                {icon}
              </span>
            ) : null}
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id={titleId}
                  className="text-block font-semibold leading-snug text-[var(--admin-text)]"
                >
                  {title}
                </h2>
                {badge}
              </div>
              {subtitle ? (
                <p className="text-meta leading-relaxed text-[var(--admin-text-muted)]">
                  {subtitle}
                </p>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="inline-flex min-h-control-lg min-w-control-lg shrink-0 cursor-pointer items-center justify-center rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] transition-colors hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>

        {footer ? (
          <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-5 py-3.5 sm:px-6">
            {footer}
          </footer>
        ) : null}
      </div>
    </dialog>
  );
}
