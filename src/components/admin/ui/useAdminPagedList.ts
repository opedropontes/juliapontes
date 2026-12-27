"use client";

import { useEffect, useRef, useState } from "react";
import type { AdminPagedResult } from "@/domain/admin/types";

/**
 * Monta a URL de uma listagem administrativa paginada, omitindo parâmetros vazios/indefinidos
 * e codificando os valores para a query string.
 *
 * @param basePath Caminho do endpoint (ex.: `/api/admin/students`).
 * @param params Parâmetros `page`, `pageSize`, `q`, filtros etc.
 * @returns URL absoluta relativa pronta para `fetch`.
 * @throws Nunca lança.
 * @example
 * buildPagedListUrl("/api/admin/students", { page: 2, pageSize: 10, q: "Zuleica" });
 * // => "/api/admin/students?page=2&pageSize=10&q=Zuleica"
 */
export function buildPagedListUrl(
  basePath: string,
  params: Readonly<Record<string, string | number | undefined>>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    const serialized = String(value).trim();
    if (serialized.length === 0) continue;
    search.set(key, serialized);
  }
  const query = search.toString();
  return query.length > 0 ? `${basePath}?${query}` : basePath;
}

/**
 * Atrasa a propagação de um valor (ex.: termo de busca digitado) por `delayMs`.
 *
 * @param value Valor reativo a ser debounced.
 * @param delayMs Tempo de espera em milissegundos (padrão 250 ms).
 * @returns Valor estabilizado após o intervalo sem mudanças.
 * @throws Nunca lança.
 * @example
 * const debouncedSearch = useDebouncedValue(search, 250);
 */
export function useDebouncedValue<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export interface AdminPagedListHook<T> {
  readonly data: AdminPagedResult<T>;
  readonly loading: boolean;
  readonly error: boolean;
  readonly reload: () => void;
}

/**
 * Consome uma listagem administrativa paginada da API (`{ items, total, page, pageSize }`),
 * refazendo a consulta sempre que a URL muda (busca, filtro, página ou tamanho de página).
 * A primeira renderização reaproveita os dados iniciais vindos do Server Component.
 *
 * @param initialData Página inicial pré-carregada no servidor.
 * @param url URL da API montada com `buildPagedListUrl`.
 * @returns Dados atuais, estados de carregamento/erro e `reload()` para reconsultar a página atual.
 * @throws Nunca lança — falhas de rede/HTTP viram `error: true` preservando os dados anteriores.
 * @example
 * const students = useAdminPagedList(initialStudentsPage, "/api/admin/students?page=1&pageSize=10");
 * if (students.loading) return null;
 */
export function useAdminPagedList<T>(
  initialData: AdminPagedResult<T>,
  url: string,
): AdminPagedListHook<T> {
  const [data, setData] = useState<AdminPagedResult<T>>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const initialUrlRef = useRef(url);
  const hasFetchedRef = useRef(false);

  useEffect(() => {
    if (reloadTick === 0 && !hasFetchedRef.current && url === initialUrlRef.current) {
      return;
    }
    hasFetchedRef.current = true;
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    fetch(url, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = (await res.json()) as Partial<AdminPagedResult<T>>;
        if (!Array.isArray(payload.items) || typeof payload.total !== "number") {
          throw new Error("Contrato de paginação inválido");
        }
        setData({
          items: payload.items as readonly T[],
          total: payload.total,
          page: typeof payload.page === "number" ? payload.page : 1,
          pageSize:
            typeof payload.pageSize === "number"
              ? payload.pageSize
              : (payload.items as readonly T[]).length,
        });
      })
      .catch((cause: unknown) => {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [url, reloadTick]);

  return {
    data,
    loading,
    error,
    reload: () => setReloadTick((tick) => tick + 1),
  };
}
