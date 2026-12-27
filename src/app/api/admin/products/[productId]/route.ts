import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminContainer } from "@/application/admin/container";
import {
  updateProductStatusContractSchema,
  upsertProductContractSchema,
} from "@/application/contracts/admin.contracts";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";

const productIdSchema = z.string().uuid();

/**
 * Atualiza um curso/produto existente (`PUT`), altera seu ciclo de vida — pausar, reativar ou arquivar (`PATCH`) —
 * ou exclui permanentemente quando não há pedidos, matrículas ou certificados vinculados (`DELETE`).
 */
export async function PUT(
  request: NextRequest,
  context: { readonly params: Promise<{ productId: string }> },
) {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { productId } = await context.params;
  if (!productIdSchema.safeParse(productId).success) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"));
  }

  const parsed = await parseJsonBody(request, upsertProductContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.upsertProductAndCourse(
    actor,
    { ...parsed.data, id: productId },
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ productId: res.data }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(
  request: NextRequest,
  context: { readonly params: Promise<{ productId: string }> },
) {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { productId } = await context.params;
  if (!productIdSchema.safeParse(productId).success) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"));
  }

  const parsed = await parseJsonBody(request, updateProductStatusContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.updateProductStatus(
    actor,
    productId,
    parsed.data.status,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(
  request: NextRequest,
  context: { readonly params: Promise<{ productId: string }> },
) {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { productId } = await context.params;
  if (!productIdSchema.safeParse(productId).success) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"));
  }

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.deleteProductAndCourse(
    actor,
    productId,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
