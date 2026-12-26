import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

/**
 * Proxy de roteamento de idioma (`PT-BR` e `IT`).
 * Nota de segurança (ADR-0001): esta camada cuida apenas de idioma;
 * toda verificação real de autenticação e permissões ocorre nos casos de uso.
 */
export const proxy = createMiddleware(routing);

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
