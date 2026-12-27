"use client";

import { useMemo } from "react";
import { useTranslateKey } from "@/i18n/translate-key";
import { useAdminToast } from "./AdminToast";

/**
 * Resultado normalizado de uma chamada `fetch` à API administrativa.
 * Nunca contém exceção: falhas de rede/HTTP viram `ok: false`.
 */
export interface AdminApiResult<T> {
  readonly ok: boolean;
  readonly status: number;
  readonly data: T | null;
  readonly messageKey: string | null;
}

/**
 * Opções mínimas de uma requisição administrativa JSON.
 */
export interface AdminApiRequestOptions {
  readonly method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  readonly body?: unknown;
  readonly cache?: RequestCache;
  readonly signal?: AbortSignal;
}

function extractErrorMessageKey(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const error = (payload as { readonly error?: unknown }).error;
  if (typeof error !== "object" || error === null) return null;
  const messageKey = (error as { readonly messageKey?: unknown }).messageKey;
  return typeof messageKey === "string" && messageKey.length > 0 ? messageKey : null;
}

async function readJsonBody(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

/**
 * Executa uma chamada HTTP JSON à API administrativa no formato do envelope de erro do projeto.
 *
 * Serializa `body` em JSON (injetando `Content-Type: application/json`) e devolve sempre um
 * `AdminApiResult` — erros HTTP preservam `error.messageKey`, falhas de rede/parse viram `status: 0`.
 *
 * @param url URL relativa do endpoint (ex.: `/api/admin/questions`).
 * @param options Método HTTP (padrão `GET`), corpo JSON, `cache` e `signal` opcionais.
 * @returns `{ ok, status, data, messageKey }` — `data` é o JSON da resposta em sucesso.
 * @throws Nunca lança — qualquer falha é convertida em `{ ok: false, status: 0, data: null, messageKey: null }`.
 * @example
 * const res = await adminApiFetch<{ providers: MediaProviderKeyStatus[] }>("/api/admin/media-providers/UNSPLASH", {
 *   method: "PUT",
 *   body: { apiKey: "chave" },
 * });
 * if (!res.ok) return res.messageKey;
 */
export async function adminApiFetch<T = unknown>(
  url: string,
  options: AdminApiRequestOptions = {},
): Promise<AdminApiResult<T>> {
  const { method = "GET", body, cache, signal } = options;
  const init: RequestInit = { method };
  if (cache !== undefined) init.cache = cache;
  if (signal !== undefined) init.signal = signal;
  if (body !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(body);
  }

  try {
    const response = await fetch(url, init);
    const payload = await readJsonBody(response);
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        data: null,
        messageKey: extractErrorMessageKey(payload),
      };
    }
    return { ok: true, status: response.status, data: payload as T, messageKey: null };
  } catch {
    return { ok: false, status: 0, data: null, messageKey: null };
  }
}

/**
 * Resolve a chave de mensagem de erro de uma resposta da API, com fallback para `errors.generic`.
 *
 * @param result Resultado de `adminApiFetch` (ou qualquer objeto com `messageKey`).
 * @returns A `messageKey` informada pela API ou `errors.generic`.
 * @throws Nunca lança.
 * @example
 * adminApiErrorKey({ messageKey: null }); // => "errors.generic"
 */
export function adminApiErrorKey(
  result: AdminApiResult<unknown> | { readonly messageKey?: string | null },
): string {
  return result.messageKey ?? "errors.generic";
}

/**
 * API administrativa comum (cliente HTTP + tradução/toast de erros), compartilhada pelos painéis do Estúdio.
 */
export interface AdminApi {
  readonly request: <T = unknown>(
    url: string,
    options?: AdminApiRequestOptions,
  ) => Promise<AdminApiResult<T>>;
  readonly errorTitle: (messageKey?: string | null) => string;
  readonly errorToast: (result: { readonly messageKey?: string | null }) => void;
}

/**
 * Hook que amarra `adminApiFetch` ao tradutor e ao toast do Estúdio Administrativo.
 *
 * Substitui o bloco repetido `data.error?.messageKey ?? "errors.generic"` + `pushToast` dos clientes admin.
 *
 * @returns `{ request, errorTitle, errorToast }` memoizado por tradutor/toast.
 * @throws Nunca lança.
 * @example
 * const api = useAdminApi();
 * const res = await api.request("/api/admin/settings", { method: "PUT", body: payload });
 * if (!res.ok) return api.errorToast(res);
 */
export function useAdminApi(): AdminApi {
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();
  return useMemo(
    () => ({
      request: adminApiFetch,
      errorTitle: (messageKey) => translateKey(adminApiErrorKey({ messageKey })),
      errorToast: (result) =>
        pushToast({ tone: "error", title: translateKey(adminApiErrorKey(result)) }),
    }),
    [pushToast, translateKey],
  );
}
