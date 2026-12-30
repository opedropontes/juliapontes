import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { bulkContactsSchema } from "@/application/contracts/bulk.contracts";
import type { AppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/** Códigos que negam o ator inteiro (RBAC/2FA/sessão): se o lote todo falhar assim, devolve-se o erro em vez de `failed`. */
const ACCESS_DENIED_CODES: ReadonlySet<AppError["code"]> = new Set([
  "UNAUTHORIZED",
  "TWO_FACTOR_REQUIRED",
  "FORBIDDEN",
]);

/**
 * Marca/desmarca em lote (1..200 ids) mensagens de contato como lidas — limpa o chip de não lidas
 * e a Fila de Atenção. Reusa `adminService.markContactMessageRead` por item (RBAC/2FA ficam no serviço);
 * um id inexistente não derruba os demais e volta em `failed`.
 *
 * @param request Corpo JSON `{ ids: string[] (uuid, 1..200), action: "mark_read" | "mark_unread" }`.
 * @returns `{ updated, failed }` (200, `Cache-Control: no-store`); erro canônico se todos os itens
 *   falharem por RBAC/2FA/sessão (`403 FORBIDDEN`, `403 TWO_FACTOR_REQUIRED`, `401 UNAUTHORIZED`),
 *   `400 VALIDATION_ERROR` para corpo inválido e `403` para mutação cross-site.
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/contacts/bulk  { "ids": ["01950700-0000-7000-8000-000000000001"], "action": "mark_read" }
 * // => 200 { "updated": 1, "failed": [] }
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, bulkContactsSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const read = parsed.data.action === "mark_read";
  const reqCtx = extractRequestContext(request);
  const results = await Promise.all(
    parsed.data.ids.map(async (id) => ({
      id,
      res: await container.data.adminService.markContactMessageRead(actor, id, read, reqCtx),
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
  if (updated === 0 && firstError !== null && ACCESS_DENIED_CODES.has(firstError.code)) {
    return errorToJsonResponse(firstError);
  }

  return NextResponse.json({ updated, failed }, { headers: { "Cache-Control": "no-store" } });
});
