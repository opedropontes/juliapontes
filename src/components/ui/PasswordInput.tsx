"use client";

import { useState, type InputHTMLAttributes } from "react";

export interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  readonly showLabel: string;
  readonly hideLabel: string;
  readonly showAriaLabel: string;
  readonly hideAriaLabel: string;
}

/**
 * Campo de senha acessível com alternância Mostrar/Ocultar (Modern Web Guidance).
 * Permite colagem de senhas geradas por gerenciadores e preserva `autocomplete`.
 */
export function PasswordInput({
  showLabel,
  hideLabel,
  showAriaLabel,
  hideAriaLabel,
  className = "",
  ...rest
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="jp-input-group relative flex items-center">
      <input
        {...rest}
        type={visible ? "text" : "password"}
        className={`jp-input pr-20 ${className}`.trim()}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-pressed={visible}
        aria-label={visible ? hideAriaLabel : showAriaLabel}
        className="absolute right-2 rounded-[var(--radius-sm)] px-2 py-1 text-xs font-medium text-[var(--color-secondary)] hover:bg-[var(--color-subtle)] hover:text-[var(--color-primary)]"
      >
        {visible ? hideLabel : showLabel}
      </button>
    </div>
  );
}
