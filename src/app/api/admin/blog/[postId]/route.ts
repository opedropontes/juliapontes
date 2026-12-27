import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/application/admin/container";
import { upsertBlogPostContractSchema } from "@/application/contracts/admin.contracts";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";

export async function PUT(
  request: NextRequest,
  context: { readonly params: Promise<{ postId: string }> },
) {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { postId } = await context.params;
  const parsed = await parseJsonBody(request, upsertBlogPostContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.upsertBlogPost(
    actor,
    { ...parsed.data, id: postId },
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ post: res.data }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(
  request: NextRequest,
  context: { readonly params: Promise<{ postId: string }> },
) {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { postId } = await context.params;
  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.deleteBlogPost(
    actor,
    postId,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
