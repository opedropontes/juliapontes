"use client";

import { useTranslations } from "next-intl";

export interface AdminLoadingStatusProps {
  /** Indica que a região de lista está consultando a API (busca, filtro ou paginação). */
  readonly loading: boolean;
  /** Rótulo acessível opcional; o padrão é `adminStudio.listLoading`. */
  readonly label?: string;
}

/**
 * Anúncio acessível de carregamento das listas do Estúdio (UX-12): um `role="status"`
 * sempre presente no DOM (fora da região `aria-busy`), que só ganha texto quando a
 * busca/filtro/paginação está em andamento.
 *
 * @param props Estado `loading` e rótulo traduzido opcional.
 * @returns `<span role="status" aria-live="polite" class="sr-only">` com o rótulo quando ocupado.
 * @throws Nunca lança em render normal (erro de tradução segue o provider `next-intl`).
 *
 * @example
 * // Ao lado da tabela paginada, com o estado do hook:
 * <AdminLoadingStatus loading={list.loading} />
 * // => anuncia "Carregando resultados…" enquanto a API responde.
 */
export function AdminLoadingStatus({ loading, label }: AdminLoadingStatusProps) {
  const t = useTranslations("adminStudio");

  return (
    <span role="status" aria-live="polite" className="sr-only">
      {loading ? (label ?? t("listLoading")) : ""}
    </span>
  );
}
