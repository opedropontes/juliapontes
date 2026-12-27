import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminContainer } from "@/application/admin/container";
import { upsertCommercialRuleContractSchema } from "@/application/contracts/admin.contracts";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";

const ruleIdSchema = z.string().uuid();

export async function PUT(
  request: NextRequest,
  context: { readonly params: Promise<{ ruleId: string }> },
) {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { ruleId } = await context.params;
  if (!ruleIdSchema.safeParse(ruleId).success) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"));
  }

  const parsed = await parseJsonBody(request, upsertCommercialRuleContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.upsertCommercialRule(
    actor,
    { ...parsed.data, id: ruleId },
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ rule: res.data }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(
  request: NextRequest,
  context: { readonly params: Promise<{ ruleId: string }> },
) {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { ruleId } = await context.params;
  if (!ruleIdSchema.safeParse(ruleId).success) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"));
  }

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.deleteCommercialRule(
    actor,
    ruleId,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
