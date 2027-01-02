import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import type { RequestContext } from "@/application/identity/identity.service";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { AppError, Result } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";

/**
 * Códigos que negam o ator inteiro (RBAC/2FA/sessão): se o lote todo falhar assim, devolve-se
 * o primeiro erro em vez de `{ updated: 0, failed }`.
 */
export const BULK_ACCESS_DENIED_CODES: ReadonlySet<AppError["code"]> = new Set([
  "UNAUTHORIZED",
  "TWO_FACTOR_REQUIRED",
  "FORBIDDEN",
]);

/** Contexto entregue ao executor de cada id: corpo validado, ator, contexto da requisição e container. */
export interface AdminBulkItemContext<
  TBody extends { readonly ids: readonly string[] },
  TContainer,
> {
  readonly id: string;
  readonly body: TBody;
  readonly actor: AuthenticatedActor | null;
  readonly reqCtx: RequestContext;
  readonly container: TContainer;
}

/**
 * Esqueleto único de `POST /api/admin/<recurso>/bulk`: valida mesma origem (`enforceSameOriginMutation`),
 * faz o parse do contrato `{ ids, action }`, resolve sessão e container, executa `run` por id em
 * paralelo (um id inexistente não derruba os demais) e responde `{ updated, failed }` com
 * `Cache-Control: no-store`. Se **todos** os ids falharem por RBAC/2FA/sessão, devolve o primeiro
 * erro canônico (`403`/`401`) em vez da contagem.
 *
 * @param request Requisição POST recebida pelo Route Handler.
 * @param schema Contrato Zod estrito do lote (base `bulkIdsSchema` + `action`).
 * @param createContainer Fábrica do container do recurso (admin ou newsletter).
 * @param run Operação por id — deve chamar o método de serviço existente (que valida RBAC/2FA).
 * @returns `200 { updated, failed }`, `400 VALIDATION_ERROR`, erro de acesso/container ou
 *   `500 INTERNAL_ERROR` (via `withRouteHandler` quando o serviço lança).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * export const POST = withRouteHandler((request) =>
 *   executeAdminBulk(request, bulkMediaSchema, createAdminContainer, ({ id, actor, reqCtx, container }) =>
 *     container.adminService.deleteMediaAsset(actor, id, reqCtx),
 *   ),
 * );
 */
export async function executeAdminBulk<
  TBody extends { readonly ids: readonly string[] },
  TContainer,
>(
  request: NextRequest,
  schema: z.ZodType<TBody, TBody>,
  createContainer: () => Result<TContainer, AppError>,
  run: (item: AdminBulkItemContext<TBody, TContainer>) => Promise<Result<unknown, AppError>>,
): Promise<NextResponse> {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, schema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const reqCtx = extractRequestContext(request);
  const results = await Promise.all(
    parsed.data.ids.map(async (id) => ({
      id,
      res: await run({ id, body: parsed.data, actor, reqCtx, container: container.data }),
    })),
  );

  const failed: string[] = [];
  let firstError: AppError | null = null;
  let updated = 0;
  for (const { id, res } of results) {
    if (res.ok) {
      updated += 1;
      continue;
    }
    failed.push(id);
    firstError ??= res.error;
  }
  if (updated === 0 && firstError !== null && BULK_ACCESS_DENIED_CODES.has(firstError.code)) {
    return errorToJsonResponse(firstError);
  }

  return NextResponse.json({ updated, failed }, { headers: { "Cache-Control": "no-store" } });
}
