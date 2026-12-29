import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAppError } from "@/domain/shared/result";
import { setCategoryParentSchema, upsertCategorySchema } from "@/domain/taxonomy/contracts";
import { createTaxonomyContainer } from "@/infrastructure/bootstrap/taxonomy.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const categoryIdParamSchema = z.string().uuid();

type CategoryRouteContext = { readonly params: Promise<{ categoryId: string }> };

/**
 * Atualiza a categoria (PUT) com `id` do path, incluindo `parentId` (categoria mãe).
 *
 * @param request Corpo JSON validado por `upsertCategorySchema`.
 * @param context Params com `categoryId` (UUID).
 * @returns JSON `{ category }` ou erro canônico (`400`, `403`, `404`, `422` ciclo).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * PUT /api/admin/taxonomy/categories/01950900-0000-7000-8000-000000000501 { "namePt": "Gramática", "nameIt": "Grammatica", "parentId": null }
 */
export const PUT = withRouteHandler(async (request: NextRequest, context: CategoryRouteContext) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { categoryId } = await context.params;
  const parsed = await parseJsonBody(request, upsertCategorySchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createTaxonomyContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.taxonomyService.upsertCategory(actor, {
    ...parsed.data,
    id: categoryId,
  });
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ category: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Move a categoria na árvore (PATCH parcial): aceita apenas `{ parentId: uuid | null }`.
 * Ciclo (mover para si mesma ou para descendente) → `422 VALIDATION_ERROR`
 * (`adminStudio.errors.categoryCycle`).
 *
 * @param request Corpo JSON validado por `setCategoryParentSchema`.
 * @param context Params com `categoryId` (UUID).
 * @returns JSON `{ category }` com a nova mãe; `400` id/corpo inválido, `403`, `404`, `422`.
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * PATCH /api/admin/taxonomy/categories/01950900-0000-7000-8000-000000000501 { "parentId": null }
 */
export const PATCH = withRouteHandler(async (request: NextRequest, context: CategoryRouteContext) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { categoryId } = await context.params;
  if (!categoryIdParamSchema.safeParse(categoryId).success) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const parsed = await parseJsonBody(request, setCategoryParentSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createTaxonomyContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.taxonomyService.setCategoryParent(
    actor,
    categoryId,
    parsed.data.parentId,
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ category: res.data }, { headers: { "Cache-Control": "no-store" } });
});

/**
 * Exclui logicamente a categoria (soft delete; filhos ficam órfãos e sobem para a raiz na árvore visual).
 *
 * @param context Params com `categoryId` (UUID).
 * @returns JSON `{ ok: true }` ou erro canônico (`400`, `403`, `404`).
 * @throws Nunca lança — falhas viram respostas JSON padronizadas.
 * @example
 * DELETE /api/admin/taxonomy/categories/01950900-0000-7000-8000-000000000501
 */
export const DELETE = withRouteHandler(async (request: NextRequest, context: CategoryRouteContext) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { categoryId } = await context.params;
  if (!categoryIdParamSchema.safeParse(categoryId).success) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const { actor } = await getServerSessionActor();
  const container = createTaxonomyContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.taxonomyService.deleteCategory(actor, categoryId);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
