"use client";

import { AlertTriangle, Check, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { logger } from "@/infrastructure/logging/logger";

export interface ConfirmInlineActionProps {
  readonly triggerLabel: string;
  readonly triggerTooltip?: string;
  readonly triggerIcon?: ReactNode;
  readonly triggerSrSuffix?: string;
  readonly confirmMessage: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly loadingLabel?: string;
  readonly loading?: boolean;
  readonly onConfirm: () => void | Promise<void>;
  readonly className?: string;
}

/**
 * Confirmação inline em duas etapas para ações destrutivas no Estúdio Administrativo.
 * Suporta `Esc` para cancelar e devolve o foco ao botão disparador.
 */
export function ConfirmInlineAction({
  triggerLabel,
  triggerTooltip,
  triggerIcon,
  triggerSrSuffix,
  confirmMessage,
  confirmLabel,
  cancelLabel,
  loadingLabel,
  loading = false,
  onConfirm,
  className = "",
}: ConfirmInlineActionProps) {
  const [confirming, setConfirming] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (confirming) {
      cancelRef.current?.focus();
    }
  }, [confirming]);

  const handleCancel = () => {
    setConfirming(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  };

  if (!confirming) {
    const tooltipText = triggerTooltip ?? (triggerSrSuffix ? `${triggerLabel}: ${triggerSrSuffix}` : triggerLabel);
    return (
      <button
        ref={triggerRef}
        type="button"
        title={tooltipText}
        onClick={() => setConfirming(true)}
        className={`inline-flex min-h-control-md cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-[var(--admin-alert)]/40 bg-[var(--admin-surface)] px-3 py-1.5 text-meta font-medium text-[var(--admin-alert)] transition-colors hover:bg-[var(--admin-alert-soft)] ${className}`}
      >
        <span className="inline-flex shrink-0 items-center" aria-hidden="true">
          {triggerIcon ?? <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />}
        </span>
        <span>{triggerLabel}</span>
        {triggerSrSuffix ? (
          <span className="visually-hidden">: {triggerSrSuffix}</span>
        ) : null}
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label={confirmMessage}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !loading) {
          event.preventDefault();
          handleCancel();
        }
      }}
      className={`flex flex-wrap items-center gap-3 rounded-card border border-[var(--admin-alert)] bg-[var(--admin-alert-soft)] px-3 py-2 ${className}`}
    >
      <p className="inline-flex items-center gap-1.5 text-meta font-medium text-[var(--admin-alert)]">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span>{confirmMessage}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="danger"
          size="sm"
          title={confirmLabel}
          disabled={loading}
          className="min-h-control-md gap-1.5 rounded-control"
          onClick={() => {
            void Promise.resolve(onConfirm()).then(
              () => setConfirming(false),
              (error: unknown) => {
                // O chamador já exibe o erro (toast/alerta); aqui garantimos que a
                // promise não fique rejeitada sem tratamento e saímos da confirmação.
                logger.error("ui.confirm_inline_action_failed", { error });
                setConfirming(false);
              },
            );
          }}
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{loading ? (loadingLabel ?? confirmLabel) : confirmLabel}</span>
        </Button>
        <button
          ref={cancelRef}
          type="button"
          title={cancelLabel}
          disabled={loading}
          onClick={handleCancel}
          className="inline-flex min-h-control-md cursor-pointer items-center justify-center gap-1.5 rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-1.5 text-meta font-medium text-[var(--admin-text)] transition-colors hover:bg-[var(--admin-surface-muted)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{cancelLabel}</span>
        </button>
      </div>
    </div>
  );
}
