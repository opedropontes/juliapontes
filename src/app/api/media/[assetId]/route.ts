import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import {
  enforcePublicRateLimit,
  PUBLIC_RATE_LIMITS,
} from "@/application/security/public-rate-limits";
import {
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const SESSION_COOKIE_NAMES = ["jp_session", "__Host-jp_session"] as const;
// Cache curto e privado (issue #40): permite revogar/publicar sem esperar 1 ano de cache imutável.
const PUBLIC_MEDIA_CACHE_CONTROL = "private, max-age=300";

function hasSessionCookie(request: NextRequest): boolean {
  return SESSION_COOKIE_NAMES.some((name) => request.cookies.get(name) !== undefined);
}

export const GET = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ assetId: string }> },
) => {
  const { assetId } = await context.params;
  if (!UUID_REGEX.test(assetId)) {
    return NextResponse.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
  }

  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const rateLimit = await enforcePublicRateLimit(container.data.rateLimiter, {
    rule: PUBLIC_RATE_LIMITS.publicMedia,
    subject: { clientIp: extractRequestContext(request).clientIp },
  });
  if (!rateLimit.ok) return errorToJsonResponse(rateLimit.error);

  let res = await container.data.adminService.getPublicMediaAssetBytes(assetId);
  // Preview do Estúdio Administrativo: gestor de mídia autenticado pode ler asset ainda não publicado.
  // Asset soft-deleted continua 404 dentro de getMediaAssetBytesForManager.
  if (!res.ok && res.error.httpStatus === 404 && hasSessionCookie(request)) {
    const { actor } = await getServerSessionActor();
    if (actor) {
      const managerRes = await container.data.adminService.getMediaAssetBytesForManager(actor, assetId);
      if (managerRes.ok) res = managerRes;
    }
  }
  if (!res.ok) return errorToJsonResponse(res.error);

  const totalLength = res.data.bytes.byteLength;
  const safeFileName = res.data.fileName.replace(/["\\\r\n]/gu, "");
  const baseHeaders: Record<string, string> = {
    "Content-Type": res.data.mimeType,
    "Content-Disposition": `inline; filename="${safeFileName}"`,
    "Cache-Control": PUBLIC_MEDIA_CACHE_CONTROL,
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
  // SVG é documento ativo (logo/favicon configurável — ADR-0011 §4): além do sanitizador no
  // upload, a resposta trafega com CSP própria que bloqueia scripts e recursos externos.
  if (res.data.mimeType === "image/svg+xml") {
    baseHeaders["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'";
  }

  // Suporte a HTTP Range (206 Partial Content) para seeking suave em <audio> e <video>
  const rangeHeader = request.headers.get("range");
  if (rangeHeader && totalLength > 0) {
    const match = /^bytes=(\d*)-(\d*)$/u.exec(rangeHeader.trim());
    if (match) {
      const startStr = match[1] ?? "";
      const endStr = match[2] ?? "";
      let start = startStr ? Number.parseInt(startStr, 10) : 0;
      let end = endStr ? Number.parseInt(endStr, 10) : totalLength - 1;

      if (!startStr && endStr) {
        const suffixLength = Number.parseInt(endStr, 10);
        start = Math.max(0, totalLength - suffixLength);
        end = totalLength - 1;
      }

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        start >= totalLength ||
        end < start
      ) {
        return new NextResponse(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${totalLength}`, "Cache-Control": "no-store" },
        });
      }

      end = Math.min(end, totalLength - 1);
      const slice = res.data.bytes.subarray(start, end + 1);
      return new NextResponse(Buffer.from(slice), {
        status: 206,
        headers: {
          ...baseHeaders,
          "Content-Range": `bytes ${start}-${end}/${totalLength}`,
          "Content-Length": String(slice.byteLength),
        },
      });
    }
  }

  return new NextResponse(Buffer.from(res.data.bytes), {
    status: 200,
    headers: {
      ...baseHeaders,
      "Content-Length": String(totalLength),
    },
  });
});
