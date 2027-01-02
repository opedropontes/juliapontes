import type { NextRequest } from "next/server";
import { bulkContactsSchema } from "@/application/contracts/bulk.contracts";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { executeAdminBulk } from "@/infrastructure/http/admin-bulk-route";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Marca/desmarca em lote (1..200 ids) mensagens de contato como lidas — limpa o chip de não lidas
 * e a Fila de Atenção. Reusa `adminService.markContactMessageRead` por item (RBAC/2FA ficam no
 * serviço); um id inexistente não derruba os demais e volta em `failed`.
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
export const POST = withRouteHandler(async (request: NextRequest) =>
  executeAdminBulk(
    request,
    bulkContactsSchema,
    createAdminContainer,
    ({ id, body, actor, reqCtx, container }) =>
      container.adminService.markContactMessageRead(
        actor,
        id,
        body.action === "mark_read",
        reqCtx,
      ),
  ),
);
