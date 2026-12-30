import type { TaxonomyPanelSection } from "@/components/admin/TaxonomyPanel";

/**
 * Slugs das abas de Taxonomia aceitos em `?tab=` (Estúdio IA v3, Fase E — `juliapontes#125`).
 * Batem com os redirects das subrotas antigas (`.../{disciplinas,categorias,palavras-chave}`).
 */
export const TAXONOMY_TAB_IDS = ["disciplinas", "categorias", "palavras-chave"] as const;

/** Id estável de uma aba de Taxonomia (o slug de `?tab=`). */
export type TaxonomyTabId = (typeof TAXONOMY_TAB_IDS)[number];

/** Aba padrão quando `?tab=` está ausente ou inválido. */
export const DEFAULT_TAXONOMY_TAB: TaxonomyTabId = "disciplinas";

/**
 * Guarda de tipo para slugs de aba de Taxonomia (rejeita qualquer valor arbitrário de `?tab=`).
 *
 * @param value Valor bruto recebido do `searchParams`.
 * @returns `true` quando `value` é um slug de aba conhecido.
 * @throws Nunca lança.
 * @example
 * isTaxonomyTabId("categorias"); // => true
 * isTaxonomyTabId("tags"); // => false
 */
export function isTaxonomyTabId(value: string): value is TaxonomyTabId {
  return (TAXONOMY_TAB_IDS as readonly string[]).includes(value);
}

/**
 * Resolve o `searchParams.tab` do servidor para uma aba válida, com fallback para `disciplinas`
 * quando ausente, repetido (`string[]`) ou desconhecido.
 *
 * @param raw Valor bruto de `searchParams.tab`.
 * @returns O slug da aba a exibir.
 * @throws Nunca lança.
 * @example
 * resolveTaxonomyTab("palavras-chave"); // => "palavras-chave"
 * resolveTaxonomyTab(["categorias", "disciplinas"]); // => "disciplinas"
 */
export function resolveTaxonomyTab(raw: string | string[] | undefined | null): TaxonomyTabId {
  return typeof raw === "string" && isTaxonomyTabId(raw) ? raw : DEFAULT_TAXONOMY_TAB;
}

/**
 * Mapeia o slug da aba para a seção correspondente do `TaxonomyPanel`.
 *
 * @param tab Slug da aba ativa.
 * @returns Seção exibida pelo painel (`disciplines` | `categories` | `keywords`).
 * @throws Nunca lança.
 * @example
 * taxonomyTabSection("categorias"); // => "categories"
 */
export function taxonomyTabSection(tab: TaxonomyTabId): TaxonomyPanelSection {
  switch (tab) {
    case "categorias":
      return "categories";
    case "palavras-chave":
      return "keywords";
    default:
      return "disciplines";
  }
}

/**
 * Href canônico da aba (sem locale) para o `router.replace` do client.
 *
 * @param tab Slug da aba.
 * @returns Caminho da página de Taxonomia com `?tab=<slug>`.
 * @throws Nunca lança.
 * @example
 * taxonomyTabHref("palavras-chave"); // => "/admin/configuracoes/taxonomia?tab=palavras-chave"
 */
export function taxonomyTabHref(tab: TaxonomyTabId): string {
  return `/admin/configuracoes/taxonomia?tab=${tab}`;
}
