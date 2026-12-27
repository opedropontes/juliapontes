import { NextResponse, type NextRequest } from "next/server";
import { assertPermission } from "@/domain/identity/rbac";
import { validateStockMediaUrl } from "@/domain/media/media-security";
import { createAppError } from "@/domain/shared/result";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Proxy autenticado de miniatura para o modal de bancos royalty-free, mantendo a CSP
 * estrita (`img-src 'self'`) mesmo durante a busca administrativa (ADR-0008).
 */
export const GET = withRouteHandler(async (request: NextRequest) => {
  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "content:manage_media");
  if (!auth.ok) return errorToJsonResponse(auth.error);

  const target = request.nextUrl.searchParams.get("url") ?? "";
  const checked = validateStockMediaUrl(target);
  if (!checked.ok) return errorToJsonResponse(checked.error);

  try {
    const response = await fetch(checked.data.toString(), {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      return errorToJsonResponse(
        createAppError("EXTERNAL_PROVIDER_ERROR", 502, "adminStudio.errors.mediaDownloadFailed"),
      );
    }
    const contentType = response.headers.get("content-type") ?? "image/jpeg";
    if (!contentType.startsWith("image/")) {
      return errorToJsonResponse(
        createAppError("VALIDATION_ERROR", 400, "adminStudio.errors.unsupportedMediaFormat"),
      );
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return errorToJsonResponse(
      createAppError("EXTERNAL_PROVIDER_ERROR", 502, "adminStudio.errors.mediaDownloadFailed"),
    );
  }
});
