import createMiddleware from "next-intl/middleware";
import { NextRequest } from "next/server";
import {
  buildContentSecurityPolicy,
  createCspNonce,
  CSP_HEADER_NAME,
  CSP_NONCE_HEADER,
} from "@/infrastructure/security/csp";
import { routing } from "./i18n/routing";

const intlProxy = createMiddleware(routing);
const isDev = process.env.NODE_ENV === "development";

/**
 * Proxy de roteamento de idioma (`PT-BR`/`IT`) e de CSP com nonce por requisição.
 *
 * Gera um nonce único, injeta-o no request (`x-nonce` + `Content-Security-Policy`)
 * para que o Next.js aplique o nonce aos próprios scripts, e devolve a CSP na resposta.
 * Nota de segurança (ADR-0001): esta camada não faz autenticação; toda verificação
 * real de sessão/permissões ocorre nos casos de uso.
 *
 * @param request Requisição de página recebida pelo proxy.
 * @returns Resposta do middleware next-intl com o cabeçalho CSP da requisição.
 * @throws Nunca lança em fluxo normal (erros de i18n retornam resposta de roteamento).
 *
 * @example
 * // GET /pt → 200 com Content-Security-Policy contendo 'nonce-...' e 'strict-dynamic'
 * const response = proxy(new NextRequest("http://localhost:3000/pt"));
 */
export function proxy(request: NextRequest): Response {
  const nonce = createCspNonce();
  const csp = buildContentSecurityPolicy({ nonce, isDev });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(CSP_NONCE_HEADER, nonce);
  requestHeaders.set(CSP_HEADER_NAME, csp);

  const response = intlProxy(new NextRequest(request, { headers: requestHeaders }));
  response.headers.set(CSP_HEADER_NAME, csp);
  return response;
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
