"use client";

import { Save, X } from "lucide-react";
import type { FormEvent, ReactNode, RefObject } from "react";
import { AdminActionButton } from "./AdminActionButton";

export interface AdminInlineFormPanelProps {
  /** Título exibido no cabeçalho padrão do formulário inline. */
  readonly title: string;
  /** Descrição opcional curta abaixo do título. */
  readonly subtitle?: string;
  /** Referência opcional ao elemento `<form>` (ex.: rolagem suave ao abrir). */
  readonly formRef?: RefObject<HTMLFormElement | null>;
  /** Handler de envio do formulário. */
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  /** Handler para fechar/cancelar o formulário. */
  readonly onCancel: () => void;
  /** Rótulo do botão Cancelar. */
  readonly cancelLabel: string;
  /** Rótulo do botão principal de salvar/confirmar. */
  readonly submitLabel: string;
  /** Rótulo exibido enquanto `saving` está ativo. */
  readonly savingLabel?: string;
  /** Desabilita os botões durante salvamento em andamento. */
  readonly saving?: boolean;
  /** Desabilita balões nativos do navegador para priorizar validação integrada na UI. */
  readonly noValidate?: boolean;
  /** Ícone opcional para substituir o ícone padrão de salvar. */
  readonly submitIcon?: ReactNode;
  /** Campos internos do formulário. */
  readonly children: ReactNode;
}

/**
 * Container padrão para formulários inline de criação/edição nas telas do Estúdio Administrativo.
 * Mantém título à esquerda e os botões `Cancelar` + `Salvar` (com ícone e tooltip) sempre
 * alinhados à direita no cabeçalho do formulário, eliminando botões soltos ou duplicados na toolbar.
 */
export function AdminInlineFormPanel({
  title,
  subtitle,
  formRef,
  onSubmit,
  onCancel,
  cancelLabel,
  submitLabel,
  savingLabel,
  saving = false,
  noValidate = false,
  submitIcon,
  children,
}: AdminInlineFormPanelProps) {
  return (
    <form
      ref={formRef}
      noValidate={noValidate}
      onSubmit={onSubmit}
      className="jp-inline-form space-y-5 border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/35 p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--admin-border)] pb-3">
        <div>
          <h2 className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-0.5 text-meta text-[var(--admin-text-muted)]">{subtitle}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AdminActionButton
            icon={<X className="h-3.5 w-3.5" />}
            label={cancelLabel}
            tooltip={cancelLabel}
            variant="outline"
            disabled={saving}
            onClick={onCancel}
          />
          <AdminActionButton
            type="submit"
            icon={submitIcon ?? <Save className="h-3.5 w-3.5" />}
            label={saving && savingLabel ? savingLabel : submitLabel}
            tooltip={submitLabel}
            variant="primary"
            disabled={saving}
          />
        </div>
      </div>
      {children}
    </form>
  );
}
