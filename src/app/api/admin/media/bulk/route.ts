import type { NextRequest } from "next/server";
import { bulkMediaSchema } from "@/application/contracts/bulk.contracts";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { executeAdminBulk } from "@/infrastructure/http/admin-bulk-route";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Exclui em lote (1..200 ids) arquivos da Biblioteca de Mídias: `action: "delete"` chama
 * `adminService.deleteMediaAsset` por id (soft delete com `deleted_at`, preservando o objeto
 * físico no R2 e auditando `MEDIA_ASSET_DELETED`). Id inexistente ou já excluído volta em `failed`.
 *
 * @param request Corpo JSON `{ ids: string[] (uuid, 1..200), action: "delete" }`.
 * @returns `200 { updated, failed }` (`Cache-Control: no-store`); `400 VALIDATION_ERROR` para
 *   corpo inválido; erro canônico do primeiro item se todos falharem por RBAC/2FA/sessão;
 *   `500 INTERNAL_ERROR` se o container/serviço falhar.
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/media/bulk  { "ids": ["01950820-0000-7000-8000-000000000001"], "action": "delete" }
 * // => 200 { "updated": 1, "failed": [] }
 */
export const POST = withRouteHandler(async (request: NextRequest) =>
  executeAdminBulk(
    request,
    bulkMediaSchema,
    createAdminContainer,
    ({ id, actor, reqCtx, container }) =>
      container.adminService.deleteMediaAsset(actor, id, reqCtx),
  ),
);
