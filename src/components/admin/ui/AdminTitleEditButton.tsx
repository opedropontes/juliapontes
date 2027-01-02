"use client";

export interface AdminTitleEditButtonProps {
  /** Texto do título (também usado no `title` do botão e como rótulo acessível). */
  readonly label: string;
  /** Prefixo do tooltip de edição (ex.: `"Editar"` → `title="Editar: <label>"`). */
  readonly editTooltipPrefix: string;
  /** Na Lixeira, renderiza texto estático sem ação (padrão `false`). */
  readonly disabled?: boolean;
  /** Chamado ao clicar/ativar o título para abrir a edição do item. */
  readonly onClick: () => void;
  /** Classes extras aplicadas ao botão (ou ao texto estático quando `disabled`). */
  readonly className?: string;
}

/**
 * Título clicável padronizado para listas de cadastro do Estúdio Administrativo.
 * Ao clicar (ou ativar via teclado), abre a edição do item; na Lixeira (`disabled`),
 * renderiza texto estático sem ação de edição. Tem alvo mínimo de 24×24px
 * (`inline-flex min-h-6 min-w-6`, WCAG 2.2 SC 2.5.8 — UX-11) e `max-w-full`: nomes longos
 * quebram linha em vez de estourar a coluna.
 *
 * @param props - Rótulo do título, prefixo do tooltip, estado desabilitado, callback de clique e classes extras.
 * @returns `<button type="button">` com `title` de edição, hover e foco visível (ou `<span>` estático quando `disabled`).
 * @throws Nunca lança.
 * @example
 * <AdminTitleEditButton label={coupon.code} editTooltipPrefix={t("adminStudio.editCta")} onClick={() => openEditCoupon(coupon)} />;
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
      className={`inline-flex min-h-6 min-w-6 max-w-full cursor-pointer items-center text-left font-semibold text-[var(--admin-text)] transition-colors hover:text-[var(--admin-accent)] hover:underline hover:underline-offset-4 focus-visible:rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-accent)] ${className}`.trim()}
    >
      {label}
    </button>
  );
}
