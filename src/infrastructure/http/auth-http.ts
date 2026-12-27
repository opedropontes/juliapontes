import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import {
  createIdentityContainer,
  type IdentityRuntimeContainer,
} from "@/infrastructure/bootstrap/identity.container";
import type { RequestContext } from "@/application/identity/identity.service";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { MAX_JSON_BODY_BYTES, readJsonWithLimit } from "@/infrastructure/http/body-limit";

/**
 * Prefixo `__Host-` obrigatório em produção HTTPS (Modern Web Guidance §1.3):
 * garante `Secure`, `Path=/` e ausência de `Domain`. Em HTTP local usa nome sem prefixo.
 */
export function getSessionCookieName(isProductionHttps: boolean): string {
  return isProductionHttps ? "__Host-jp_session" : "jp_session";
}

export function getOAuthStateCookieName(isProductionHttps: boolean): string {
  return isProductionHttps ? "__Host-jp_oauth_state" : "jp_oauth_state";
}

/**
 * Anexa cookie opaco de sessão (`HttpOnly; SameSite=Lax; Path=/` + `Secure` em HTTPS).
 */
export function attachSessionCookie(
  response: NextResponse,
  rawSessionToken: string,
  expiresAt: Date,
  isProductionHttps: boolean,
): void {
  response.cookies.set(getSessionCookieName(isProductionHttps), rawSessionToken, {
    httpOnly: true,
    secure: isProductionHttps,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/**
 * Expira imediatamente o cookie de sessão.
 */
export function clearSessionCookie(response: NextResponse, isProductionHttps: boolean): void {
  response.cookies.set(getSessionCookieName(isProductionHttps), "", {
    httpOnly: true,
    secure: isProductionHttps,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Extrai IP do cliente e User-Agent para hashing (nunca persistir IP bruto).
 */
export function extractRequestContext(request: NextRequest): RequestContext {
  const cfIp = request.headers.get("cf-connecting-ip");
  const forwarded = request.headers.get("x-forwarded-for");
  const firstForwarded = forwarded?.split(",")[0]?.trim();
  const clientIp = cfIp?.trim() || firstForwarded || "127.0.0.1";
  const userAgent = request.headers.get("user-agent");

  return Object.freeze({
    clientIp,
    userAgent,
  });
}

/**
 * Defesa em profundidade contra CSRF em endpoints mutáveis usando Fetch Metadata (`Sec-Fetch-Site`)
 * e verificação de `Origin` antes de acessar sessão ou banco (Modern Web Guidance §3.7).
 */
export function enforceSameOriginMutation(request: NextRequest): Result<void, AppError> {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden"));
  }

  const origin = request.headers.get("origin");
  if (origin) {
    const requestOrigin = request.nextUrl.origin;
    const hostHeader = request.headers.get("host");
    const allowedOrigins = new Set<string>([requestOrigin]);
    if (hostHeader) {
      allowedOrigins.add(`http://${hostHeader}`);
      allowedOrigins.add(`https://${hostHeader}`);
    }
    if (!allowedOrigins.has(origin)) {
      return err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden"));
    }
  }

  return ok(undefined);
}

/**
 * Converte `AppError` em `NextResponse` JSON sanitizado (sempre `Cache-Control: no-store`).
 */
export function errorToJsonResponse(error: AppError): NextResponse {
  const headers: Record<string, string> = {
    "Cache-Control": "no-store",
    Vary: "Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site",
  };
  if (error.code === "RATE_LIMITED" && typeof error.details?.retryAfterSeconds === "number") {
    headers["Retry-After"] = String(error.details.retryAfterSeconds);
  }

  return NextResponse.json(
    {
      error: {
        code: error.code,
        messageKey: error.messageKey,
        ...(error.details ? { details: error.details } : {}),
      },
    },
    { status: error.httpStatus, headers },
  );
}

/**
 * Lê e valida JSON de corpo de requisição com Zod na fronteira HTTP.
 * O teto de bytes (`options.maxBytes`, padrão 1 MB) é checado ANTES do parse/leitura:
 * `Content-Length` acima do limite → `413 PAYLOAD_TOO_LARGE` sem consumir o corpo.
 *
 * @param request Requisição HTTP de entrada.
 * @param schema Schema Zod do contrato do endpoint.
 * @param options Opcional: `maxBytes` para endpoints com teto próprio.
 * @returns Dados validados, `413 PAYLOAD_TOO_LARGE` acima do teto ou `400 VALIDATION_ERROR` (JSON inválido/schema).
 * @example
 * const body = await parseJsonBody(request, contactFormSchema);
 * if (!body.ok) return errorToJsonResponse(body.error);
 */
export async function parseJsonBody<T>(
  request: NextRequest,
  schema: z.ZodType<T>,
  options?: { readonly maxBytes?: number },
): Promise<Result<T, AppError>> {
  const rawRes = await readJsonWithLimit(request, options?.maxBytes ?? MAX_JSON_BODY_BYTES);
  if (!rawRes.ok) {
    return err(rawRes.error);
  }

  const parsed = schema.safeParse(rawRes.data);
  if (!parsed.success) {
    return err(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed", {
        fields: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          code: issue.code,
        })),
      }),
    );
  }

  return ok(parsed.data);
}

/**
 * Resolve o ator autenticado atual lendo o cookie `HttpOnly` e validando no PostgreSQL.
 * Usado por Route Handlers e Server Components (nunca confia somente em middleware).
 */
export async function resolveAuthenticatedActorFromCookies(
  container: IdentityRuntimeContainer,
): Promise<{ readonly actor: AuthenticatedActor | null; readonly rawToken: string | undefined }> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(getSessionCookieName(container.isProductionHttps))?.value;
  const actor = await container.identityService.resolveSession(rawToken);
  return { actor, rawToken };
}

/**
 * Helper conveniente para Server Components obterem o container e o ator atual sem lançar exceções.
 */
export async function getServerSessionActor(): Promise<{
  readonly container: IdentityRuntimeContainer | null;
  readonly actor: AuthenticatedActor | null;
}> {
  const containerResult = createIdentityContainer();
  if (!containerResult.ok) {
    return { container: null, actor: null };
  }

  const { actor } = await resolveAuthenticatedActorFromCookies(containerResult.data);
  return { container: containerResult.data, actor };
}
