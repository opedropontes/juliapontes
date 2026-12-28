import type { NextRequest } from "next/server";
import { createAppError } from "@/domain/shared/result";
import { errorToJsonResponse } from "@/infrastructure/http/auth-http";
import { logger } from "@/infrastructure/logging/logger";
import { normalizeRouteLabel, recordHttpRequest } from "@/infrastructure/metrics/app-metrics";

/** Cabeçalho HTTP que carrega o identificador de correlação (logs ↔ resposta de erro). */
export const ROUTE_CORRELATION_ID_HEADER = "x-correlation-id";

const SAFE_CORRELATION_ID = /^[A-Za-z0-9._:-]{1,128}$/u;
const MAX_ERROR_MESSAGE_CHARS = 500;
const MAX_ERROR_STACK_CHARS = 4000;

/** Contexto de rota do Next.js: parâmetros dinâmicos chegam como `Promise`. */
export type RouteContext<P extends Record<string, string> = Record<string, string>> = {
  readonly params: Promise<P>;
};

/** Assinatura de um Route Handler do Next.js (síncrono ou assíncrono). */
export type RouteHandler<C = unknown> = (
  request: NextRequest,
  context: C,
) => Response | Promise<Response>;

function safePathname(request: NextRequest): string {
  try {
    return request.nextUrl.pathname;
  } catch {
    return "/";
  }
}

function describeThrown(error: unknown): {
  readonly name: string;
  readonly message: string;
  readonly stack?: string;
} {
  if (error instanceof Error) {
    return {
      name: error.name || "Error",
      message: (error.message || "(sem mensagem)").slice(0, MAX_ERROR_MESSAGE_CHARS),
      ...(error.stack ? { stack: error.stack.slice(0, MAX_ERROR_STACK_CHARS) } : {}),
    };
  }
  let message: string;
  if (typeof error === "string") {
    message = error;
  } else {
    try {
      message = JSON.stringify(error) ?? String(error);
    } catch {
      message = String(error);
    }
  }
  return { name: "NonErrorThrown", message: message.slice(0, MAX_ERROR_MESSAGE_CHARS) };
}

/**
 * Resolve o `correlationId` da requisição: reaproveita `x-correlation-id` quando é um
 * token seguro (evita log injection) ou gera um UUID v4 novo.
 *
 * @param request Requisição HTTP recebida pelo Route Handler.
 * @returns Identificador de correlação seguro para logs e para o header da resposta.
 * @example
 * const correlationId = resolveRouteCorrelationId(request); // "req-abc-123" ou UUID v4
 */
export function resolveRouteCorrelationId(request: NextRequest): string {
  const incoming = request.headers.get(ROUTE_CORRELATION_ID_HEADER)?.trim();
  if (incoming && SAFE_CORRELATION_ID.test(incoming)) return incoming;
  return crypto.randomUUID();
}

/**
 * Envolve um Route Handler do Next.js garantindo o envelope canônico de erro:
 * qualquer exceção inesperada vira `500 INTERNAL_ERROR`
 * (`{ error: { code, messageKey, details: { correlationId } } }`) com log estruturado
 * (correlationId, método, path sem query string e erro) — sem vazar stack/PII ao cliente.
 *
 * Toda requisição (sucesso ou exceção) é instrumentada no registry Prometheus
 * (`http_requests_total{method,route,status}` e `http_request_duration_seconds{method,route}`),
 * com a rota normalizada por `normalizeRouteLabel` (IDs dinâmicos → `:id`) — juliapontes#73.
 *
 * @param handler Implementação do handler, síncrona ou assíncrona, recebendo `(request, context)`.
 * @returns Handler embrulhado que nunca rejeita: sucesso passa intacto; exceção vira o envelope 500.
 * @example
 * // route.ts
 * export const GET = withRouteHandler(async (request) => {
 *   return NextResponse.json({ ok: true });
 * });
 * // Exceção lançada dentro do handler → 500 { error: { code: "INTERNAL_ERROR", messageKey: "errors.generic", ... } }
 * // e http_requests_total{method="GET",route="/api/exemplo",status="500"} incrementado
 */
export function withRouteHandler<C = unknown>(
  handler: RouteHandler<C>,
): (request: NextRequest, context?: C) => Promise<Response> {
  return async (request: NextRequest, context?: C): Promise<Response> => {
    const startedAt = performance.now();
    const route = normalizeRouteLabel(safePathname(request));
    let status = 500;
    try {
      const response = await handler(request, context as C);
      status = response.status;
      return response;
    } catch (error) {
      const correlationId = resolveRouteCorrelationId(request);
      const described = describeThrown(error);
      logger.error("route.handler_unhandled_error", {
        correlationId,
        method: request.method,
        path: safePathname(request),
        errorName: described.name,
        errorMessage: described.message,
        ...(described.stack ? { errorStack: described.stack } : {}),
      });

      const response = errorToJsonResponse(
        createAppError("INTERNAL_ERROR", 500, "errors.generic", { correlationId }),
      );
      response.headers.set(ROUTE_CORRELATION_ID_HEADER, correlationId);
      return response;
    } finally {
      recordHttpRequest({
        method: request.method,
        route,
        status,
        durationSeconds: (performance.now() - startedAt) / 1000,
      });
    }
  };
}
