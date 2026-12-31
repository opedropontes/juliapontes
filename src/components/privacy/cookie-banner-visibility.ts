import { shouldShowConsentBanner, type CookieConsentDecision } from "@/domain/content/consent";

/** Raiz do Estúdio Administrativo (caminho sem prefixo de locale). */
const ADMIN_STUDIO_PATH = "/admin";

/** Prefixo das subrotas do Estúdio Administrativo. */
const ADMIN_STUDIO_PREFIX = `${ADMIN_STUDIO_PATH}/`;

/** Entrada da decisão de visibilidade do banner de consentimento. */
export interface CookieBannerVisibilityInput {
  /** `true` após a hidratação no cliente (evita banner no HTML do SSR). */
  readonly hydrated: boolean;
  /** Decisão persistida no cookie `jp_consent` (ou `null` — nunca decidiu/expirou). */
  readonly decision: CookieConsentDecision | null;
  /** Caminho sem prefixo de locale (ex.: `/admin/site/artigos`), como devolvido pelo `usePathname`. */
  readonly pathname: string | null | undefined;
  /** Relógio injetável para testes (default: `new Date()`). */
  readonly now?: Date;
}

/**
 * Informa se o caminho pertence ao Estúdio Administrativo (`/admin` ou `/admin/…`).
 *
 * O Estúdio é ferramenta interna autenticada com apenas cookies essenciais (sessão e
 * `jp_consent`), por isso o banner de consentimento não é renderizado lá (UX-13). A comparação
 * exige o segmento inteiro: `/administracao`, `/admin-x` e `/aluno/admin` não são Estúdio.
 *
 * @param pathname Caminho sem prefixo de locale (ex.: `/admin/site/artigos`).
 * @returns `true` para `/admin` e subrotas; `false` para o site público, vizinhos e caminho vazio/nulo.
 * @throws Nunca lança.
 * @example
 * isAdminStudioPath("/admin/site/artigos"); // => true
 * isAdminStudioPath("/administracao");      // => false
 */
export function isAdminStudioPath(pathname: string | null | undefined): boolean {
  if (!pathname) {
    return false;
  }
  return pathname === ADMIN_STUDIO_PATH || pathname.startsWith(ADMIN_STUDIO_PREFIX);
}

/**
 * Decide se o banner de consentimento deve ser renderizado na rota atual.
 *
 * Suprime no Estúdio (`/admin/**`, UX-13) e antes da hidratação (SSR/primeira pintura); fora do
 * Estúdio segue a regra ANPD/GDPR (`shouldShowConsentBanner`: sem decisão, política nova ou
 * decisão com mais de 180 dias).
 *
 * @param input Hidratação, decisão de consentimento, caminho e relógio de referência.
 * @returns `true` quando o banner deve aparecer (site público sem decisão válida); `false` no
 *   Estúdio (`/admin/**`), no SSR e quando a decisão vigente já cobre a política.
 * @throws Nunca lança.
 * @example
 * shouldRenderCookieBanner({ hydrated: true, decision: null, pathname: "/" }); // => true
 * shouldRenderCookieBanner({ hydrated: true, decision: null, pathname: "/admin" }); // => false
 */
export function shouldRenderCookieBanner(input: CookieBannerVisibilityInput): boolean {
  if (!input.hydrated || isAdminStudioPath(input.pathname)) {
    return false;
  }
  return shouldShowConsentBanner(input.decision, input.now);
}
