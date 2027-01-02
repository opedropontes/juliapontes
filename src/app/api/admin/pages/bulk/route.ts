import type { NextRequest } from "next/server";
import { bulkPagesSchema } from "@/application/contracts/bulk.contracts";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { executeAdminBulk } from "@/infrastructure/http/admin-bulk-route";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Aplica em lote (1..200 ids) ações nas páginas institucionais: `publish`/`unpublish` (status
 * `PUBLISHED`/`DRAFT` em página ativa), `trash` (Lixeira via `deleteInstitutionalPage`, com
 * tombstone de slug) e `restore` (Lixeira → ativa). Reusa os métodos existentes do `AdminService`
 * por item (RBAC/2FA no serviço); id inexistente ou na Lixeira volta em `failed`.
 *
 * @param request Corpo JSON `{ ids: string[] (uuid, 1..200), action: "publish" | "unpublish" | "trash" | "restore" }`.
 * @returns `200 { updated, failed }` (`Cache-Control: no-store`); `400 VALIDATION_ERROR` para
 *   corpo inválido; erro canônico do primeiro item se todos falharem por RBAC/2FA/sessão;
 *   `500 INTERNAL_ERROR` se o container/serviço falhar.
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/pages/bulk  { "ids": ["01950810-0000-7000-8000-000000000001"], "action": "restore" }
 * // => 200 { "updated": 1, "failed": [] }
 */
export const POST = withRouteHandler(async (request: NextRequest) =>
  executeAdminBulk(
    request,
    bulkPagesSchema,
    createAdminContainer,
    ({ id, body, actor, reqCtx, container }) => {
      const service = container.adminService;
      if (body.action === "publish") {
        return service.setInstitutionalPageStatus(actor, id, "PUBLISHED", reqCtx);
      }
      if (body.action === "unpublish") {
        return service.setInstitutionalPageStatus(actor, id, "DRAFT", reqCtx);
      }
      if (body.action === "trash") {
        return service.deleteInstitutionalPage(actor, id, reqCtx);
      }
      return service.restoreInstitutionalPage(actor, id, reqCtx);
    },
  ),
);
