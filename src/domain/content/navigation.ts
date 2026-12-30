import type {
  PublicNavigation,
  PublicNavigationLink,
  StoredNavigationRow,
} from "@/domain/content/types";

/**
 * Links padrão do cabeçalho e do rodapé (fallback quando o menu correspondente não tem
 * itens configurados em `navigation_items`). `labelKey` é resolvido em `nav.*` pelo
 * componente servidor — nenhum rótulo fixo em JSX.
 */
export const DEFAULT_NAVIGATION_LINKS: readonly { readonly href: string; readonly labelKey: string }[] =
  Object.freeze([
    { href: "/sobre", labelKey: "about" },
    { href: "/cursos", labelKey: "catalog" },
    { href: "/gratis", labelKey: "freeArea" },
    { href: "/blog", labelKey: "blog" },
    { href: "/contato", labelKey: "contact" },
  ]);

const INTERNAL_HREF = /^\/(?!\/)[\w\-./?=&%#]*$/u;
const EXTERNAL_HTTPS_HREF = /^https:\/\/[^\s]+$/u;

/**
 * Valida um destino de item de menu: caminho interno (`/…`, sem `//`) ou URL `https://`.
 * Rejeita `javascript:`, `http://`, espaços e qualquer scheme perigoso (ADR-0011 §3).
 *
 * @param href Destino persistido em `navigation_items.href` ou enviado pelo admin.
 * @returns `true` quando o destino é seguro para renderizar em `<Link>`/`<a>`.
 * @throws Nunca lança.
 * @example
 * isSafeNavigationHref("/cursos"); // true
 * isSafeNavigationHref("javascript:alert(1)"); // false
 */
export function isSafeNavigationHref(href: string): boolean {
  const value = href.trim();
  if (value !== href) return false;
  if (INTERNAL_HREF.test(value)) return true;
  if (!EXTERNAL_HTTPS_HREF.test(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function fallbackLinks(): readonly PublicNavigationLink[] {
  return DEFAULT_NAVIGATION_LINKS.map((link) => ({
    source: "default" as const,
    href: link.href,
    labelKey: link.labelKey,
  }));
}

/**
 * Monta os menus públicos (cabeçalho e rodapé) pelas flags de exibição das linhas de
 * `navigation_items`: `showInHeader && isVisible` alimenta o cabeçalho, `showInFooter &&
 * isVisible` alimenta o rodapé, ambos ordenados por `position`. Um menu sem itens válidos
 * (ou cujos itens tenham href inseguro) cai no fallback `DEFAULT_NAVIGATION_LINKS`.
 *
 * @param rows Linhas de `navigation_items` com o rótulo resolvido no locale.
 * @returns `{ header, footer }` prontos para `SiteHeader`/`SiteFooter`.
 * @throws Nunca lança.
 * @example
 * buildPublicNavigation([
 *   { id: "1", href: "/cursos", label: "Corsi", showInHeader: true, showInFooter: false, isVisible: true, position: 1 },
 * ]).header;
 * // => [{ source: "db", id: "1", href: "/cursos", label: "Corsi" }]
 */
export function buildPublicNavigation(
  rows: readonly StoredNavigationRow[],
): PublicNavigation {
  const linksFor = (include: (row: StoredNavigationRow) => boolean): readonly PublicNavigationLink[] => {
    const links = rows
      .filter((row) => row.isVisible && include(row) && isSafeNavigationHref(row.href))
      .sort((left, right) => left.position - right.position)
      .map((row) => ({
        source: "db" as const,
        id: row.id,
        href: row.href,
        label: row.label,
      }));
    return links.length > 0 ? Object.freeze(links) : Object.freeze(fallbackLinks());
  };

  return Object.freeze({
    header: linksFor((row) => row.showInHeader),
    footer: linksFor((row) => row.showInFooter),
  });
}