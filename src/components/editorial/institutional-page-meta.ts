import type { Metadata } from "next";
import type { InstitutionalPageView } from "@/domain/content/types";

/**
 * Monta o `Metadata` (title/description/alternates PT-BR, IT e x-default) de uma página
 * institucional, preferindo `seoTitle`/`seoDescription` e caindo em título/resumo.
 *
 * @param page Página institucional resolvida (publicada).
 * @param paths Caminhos relativos por idioma (`pt`/`it`) para os `hreflang` alternates.
 * @returns Objeto `Metadata` pronto para retorno de `generateMetadata`.
 * @throws Nunca lança.
 * @example
 * buildInstitutionalPageMetadata(page, { pt: "/pt/paginas/imprensa", it: "/it/paginas/imprensa" });
 */
export function buildInstitutionalPageMetadata(
  page: InstitutionalPageView,
  paths: { readonly pt: string; readonly it: string },
): Metadata {
  return {
    title: page.seoTitle ?? `${page.title} — Júlia Pontes`,
    description: page.seoDescription ?? page.summary,
    alternates: {
      languages: {
        "pt-BR": paths.pt,
        it: paths.it,
        "x-default": paths.pt,
      },
    },
  };
}
