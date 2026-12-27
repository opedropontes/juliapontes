import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { MAX_VIDEO_CLIP_BYTES } from "@/domain/media/media-security";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import {
  MAX_MULTIPART_OVERHEAD_BYTES,
  checkContentLength,
  readMultipartFormDataWithLimit,
} from "@/infrastructure/http/body-limit";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Teto do corpo multipart do upload: maior arquivo aceito pelo domínio (vídeo curto 20 MB)
 * + folga para fronteiras e campos de texto do envelope `multipart/form-data`.
 */
const MAX_MEDIA_UPLOAD_REQUEST_BYTES = MAX_VIDEO_CLIP_BYTES + MAX_MULTIPART_OVERHEAD_BYTES;

/**
 * `POST /api/admin/media/upload` — Upload de mídia (imagem 10 MB / áudio 15 MB / vídeo curto 20 MB).
 * Ordem defensiva: CSRF → autenticação → `Content-Length` → leitura com teto → parse do multipart.
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  // Autenticação ANTES de ler o corpo: POST anônimo gigante é recusado sem consumir memória/CPU.
  const identityRes = createIdentityContainer();
  if (!identityRes.ok) return errorToJsonResponse(identityRes.error);
  const { actor } = await resolveAuthenticatedActorFromCookies(identityRes.data);
  if (!actor) {
    return errorToJsonResponse(createAppError("UNAUTHORIZED", 401, "auth.errors.unauthenticated"));
  }

  const lengthCheck = checkContentLength(request, MAX_MEDIA_UPLOAD_REQUEST_BYTES);
  if (!lengthCheck.ok) return errorToJsonResponse(lengthCheck.error);

  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const formRes = await readMultipartFormDataWithLimit(request, MAX_MEDIA_UPLOAD_REQUEST_BYTES);
  if (!formRes.ok) return errorToJsonResponse(formRes.error);
  const formData = formRes.data;

  const file = formData.get("file");
  const altPt = String(formData.get("altPt") ?? "").trim();
  const altIt = String(formData.get("altIt") ?? "").trim();

  if (!(file instanceof File) || !altPt) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "adminStudio.errors.emptyMediaFile"),
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const res = await container.data.adminService.uploadMediaAsset(
    actor,
    {
      bytes,
      altPt,
      altIt: altIt || null,
      originalName: file.name,
    },
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { asset: res.data },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
});
