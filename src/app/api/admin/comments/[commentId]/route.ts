import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { moderateCommentContractSchema } from "@/application/contracts/admin.contracts";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const PATCH = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ commentId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { commentId } = await context.params;
  const parsed = await parseJsonBody(request, moderateCommentContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.moderateComment(
    actor,
    commentId,
    parsed.data,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
