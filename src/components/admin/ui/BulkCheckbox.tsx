"use client";

import { useEffect, useRef } from "react";

export interface BulkCheckboxProps {
  /** Estado marcado do checkbox. */
  readonly checked: boolean;
  /** Exibe o traço de "parcialmente selecionado" (só quando não está `checked`). */
  readonly indeterminate?: boolean;
  /** Rótulo acessível (`aria-label`) — ex.: "Selecionar item" ou "Selecionar todos da página". */
  readonly label: string;
  /** Recebe o novo estado marcado ao alternar. */
  readonly onChange: (checked: boolean) => void;
  /** Desabilita o controle (ex.: durante uma requisição em lote). */
  readonly disabled?: boolean;
}

/**
 * Checkbox de linha (ou "selecionar todos") com estado indeterminado acessível —
 * `indeterminate` é propriedade DOM, aplicada via ref no cliente. O alvo é de 24×24px
 * (`h-6 w-6`, WCAG 2.2 SC 2.5.8 — UX-11).
 *
 * @param props - Estado, rótulo acessível e callback de mudança.
 * @returns `<input type="checkbox">` de 24×24px estilizado com o acento do Estúdio.
 * @throws Nunca lança.
 * @example
 * <BulkCheckbox checked={sel.isSelected(row.id)} label={t("selectRow")} onChange={() => sel.toggle(row.id)} />;
 */
export function BulkCheckbox({
  checked,
  indeterminate = false,
  label,
  onChange,
  disabled,
}: BulkCheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate && !checked;
  }, [indeterminate, checked]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
      className="h-6 w-6 cursor-pointer accent-[var(--admin-accent)]"
    />
  );
}
