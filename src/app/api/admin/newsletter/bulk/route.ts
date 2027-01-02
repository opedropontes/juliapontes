import type { NextRequest } from "next/server";
import { bulkNewsletterSchema } from "@/application/contracts/bulk.contracts";
import { createNewsletterContainer } from "@/infrastructure/bootstrap/newsletter.container";
import { executeAdminBulk } from "@/infrastructure/http/admin-bulk-route";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Aplica em lote (1..200 ids) ações administrativas nos inscritos da Newsletter:
 * `unsubscribe` (status `UNSUBSCRIBED` + `unsubscribed_at`, idempotente) e `delete` (remoção
 * definitiva — a Newsletter não tem Lixeira). Reusa `newsletterService.unsubscribeAdmin`/
 * `deleteAdmin` por item (RBAC `content:manage_newsletter` + 2FA no serviço, com auditoria);
 * id inexistente volta em `failed`.
 *
 * @param request Corpo JSON `{ ids: string[] (uuid, 1..200), action: "unsubscribe" | "delete" }`.
 * @returns `200 { updated, failed }` (`Cache-Control: no-store`); `400 VALIDATION_ERROR` para
 *   corpo inválido; erro canônico do primeiro item se todos falharem por RBAC/2FA/sessão;
 *   `500 INTERNAL_ERROR` se o container/serviço falhar.
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/newsletter/bulk  { "ids": ["01950830-0000-7000-8000-000000000001"], "action": "unsubscribe" }
 * // => 200 { "updated": 1, "failed": [] }
 */
export const POST = withRouteHandler(async (request: NextRequest) =>
  executeAdminBulk(
    request,
    bulkNewsletterSchema,
    createNewsletterContainer,
    ({ id, body, actor, reqCtx, container }) =>
      body.action === "unsubscribe"
        ? container.newsletterService.unsubscribeAdmin(actor, id, reqCtx)
        : container.newsletterService.deleteAdmin(actor, id, reqCtx),
  ),
);
