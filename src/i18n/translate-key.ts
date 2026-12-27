"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";

/**
 * Assinatura estrutural mínima de um tradutor `next-intl` (chave + valores opcionais).
 */
export type MessageTranslator = (key: string, values?: Record<string, unknown>) => string;

/**
 * Resolve uma chave de mensagem pelo tradutor, caindo em `errors.generic` quando a chave não existe.
 *
 * O `next-intl` sinaliza chaves ausentes lançando (ou reportando via `onError`); os clientes
 * administrativos dependem desse fallback para exibir um erro legível em vez de quebrar a tela.
 *
 * @param t Tradutor `next-intl` (ou compatível) já vinculado ao namespace/locale.
 * @param key Chave de mensagem (ex.: `adminStudio.saveCta`).
 * @param values Valores opcionais de interpolação encaminhados ao tradutor.
 * @returns A mensagem traduzida ou o texto de `errors.generic`.
 * @throws Nunca lança — exceções do tradutor são capturadas e viram o fallback.
 * @example
 * const t = (key: string) => (key === "errors.generic" ? "Erro inesperado" : `T:${key}`);
 * translateKey(t, "adminStudio.saveCta"); // => "T:adminStudio.saveCta"
 * translateKey(t, "chave.ausente"); // => "Erro inesperado"
 */
export function translateKey(
  t: MessageTranslator,
  key: string,
  values?: Record<string, unknown>,
): string {
  try {
    return values === undefined ? t(key) : t(key, values);
  } catch {
    return t("errors.generic");
  }
}

/**
 * Hook que devolve uma versão memoizada de `translateKey` para o `useTranslations()` do componente.
 *
 * Ponto único de resolução de chaves dinâmicas (ex.: `messageKey` vindo de respostas de erro da API),
 * substituindo as 17 cópias locais da mesma função (DT-07).
 *
 * @returns Função `(key, values?) => string` estável enquanto o tradutor não muda.
 * @throws Nunca lança.
 * @example
 * const translateKey = useTranslateKey();
 * const title = translateKey(data.error?.messageKey ?? "errors.generic");
 */
export function useTranslateKey(): MessageTranslator {
  const t = useTranslations();
  return useCallback(
    (key, values) => translateKey(t as unknown as MessageTranslator, key, values),
    [t],
  );
}
