import type { NextRequest } from "next/server";
import { bulkBlogSchema } from "@/application/contracts/bulk.contracts";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { executeAdminBulk } from "@/infrastructure/http/admin-bulk-route";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Aplica em lote (1..200 ids) ações editoriais nos artigos do blog: `publish` (status
 * `PUBLISHED` + `published_at` na primeira publicação + documento RAG habilitado), `unpublish`
 * (status `DRAFT`, RAG desabilitado) e `trash` (Lixeira via `deleteBlogPost`, com tombstone de
 * slug). Reusa `adminService.setBlogPostStatus`/`deleteBlogPost` por item (RBAC/2FA no serviço);
 * id inexistente ou na Lixeira volta em `failed` sem derrubar os demais.
 *
 * @param request Corpo JSON `{ ids: string[] (uuid, 1..200), action: "publish" | "unpublish" | "trash" }`.
 * @returns `200 { updated, failed }` (`Cache-Control: no-store`); `400 VALIDATION_ERROR` para
 *   corpo inválido; erro canônico do primeiro item se todos falharem por RBAC/2FA/sessão;
 *   `500 INTERNAL_ERROR` se o container/Serviço falhar.
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * POST /api/admin/blog/bulk  { "ids": ["01950800-0000-7000-8000-000000000001"], "action": "publish" }
 * // => 200 { "updated": 1, "failed": [] }
 */
export const POST = withRouteHandler(async (request: NextRequest) =>
  executeAdminBulk(
    request,
    bulkBlogSchema,
    createAdminContainer,
    ({ id, body, actor, reqCtx, container }) =>
      body.action === "trash"
        ? container.adminService.deleteBlogPost(actor, id, reqCtx)
        : container.adminService.setBlogPostStatus(
            actor,
            id,
            body.action === "publish" ? "PUBLISHED" : "DRAFT",
            reqCtx,
          ),
  ),
);
