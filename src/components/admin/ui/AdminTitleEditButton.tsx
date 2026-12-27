"use client";

export interface AdminTitleEditButtonProps {
  readonly label: string;
  readonly editTooltipPrefix: string;
  readonly disabled?: boolean;
  readonly onClick: () => void;
  readonly className?: string;
}

/**
 * Título clicável padronizado para listas de cadastro do Estúdio Administrativo.
 * Ao clicar (ou ativar via teclado), abre a edição do item; na Lixeira (`disabled`),
 * renderiza texto estático sem ação de edição.
 */
export function AdminTitleEditButton({
  label,
  editTooltipPrefix,
  disabled = false,
  onClick,
  className = "",
}: AdminTitleEditButtonProps) {
  if (disabled) {
    return <span className={className}>{label}</span>;
  }

  return (
    <button
      type="button"
      title={`${editTooltipPrefix}: ${label}`}
      onClick={onClick}
      className={`cursor-pointer text-left font-semibold text-[var(--admin-text)] transition-colors hover:text-[var(--admin-accent)] hover:underline hover:underline-offset-4 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-accent)] ${className}`.trim()}
    >
      {label}
    </button>
  );
}
