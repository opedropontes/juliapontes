import type { KeyboardEvent } from "react";

/**
 * Remove qualquer caractere não numérico (`0–9`), impedindo letras ou símbolos
 * tanto na digitação quanto ao colar texto em campos inteiros.
 */
export function sanitizeIntegerInput(raw: string): string {
  return raw.replace(/\D+/gu, "");
}

/**
 * Mantém apenas dígitos (`0–9`), vírgula e ponto para valores monetários em Reais (`R$`),
 * impedindo letras ou símbolos inválidos sem bloquear colagem de valores formatados.
 */
export function sanitizeBrlDecimalInput(raw: string): string {
  return raw.replace(/[^\d.,]+/gu, "");
}

/**
 * Bloqueia no `onKeyDown` teclas imprimíveis que não sejam dígitos (`0–9`),
 * preservando atalhos de teclado (`Ctrl/Cmd+C`, `Ctrl/Cmd+V`, `Ctrl/Cmd+A`, `Tab`, `Enter`, setas).
 */
export function handleIntegerKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) {
    return;
  }
  if (event.key.length === 1 && !/^\d$/u.test(event.key)) {
    event.preventDefault();
  }
}

/**
 * Bloqueia no `onKeyDown` teclas imprimíveis que não sejam dígitos (`0–9`), vírgula ou ponto,
 * preservando atalhos de teclado e navegação acessível.
 */
export function handleBrlDecimalKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) {
    return;
  }
  if (event.key.length === 1 && !/^[\d.,]$/u.test(event.key)) {
    event.preventDefault();
  }
}
