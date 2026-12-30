/**
 * Slugs das abas da Aparência aceitos em `?tab=` (Estúdio IA v3, Fase F — `juliapontes#126`).
 * Ordem de exibição: Preview · Cores · Fontes · Marca · Menu · Textos.
 */
export const APPEARANCE_TAB_IDS = [
  "preview",
  "cores",
  "fontes",
  "marca",
  "menu",
  "textos",
] as const;

/** Id estável de uma aba da Aparência (o slug de `?tab=`). */
export type AppearanceTabId = (typeof APPEARANCE_TAB_IDS)[number];

/** Abas que editam o tema (`UiThemeConfig`) — compartilham o mesmo rascunho de `AdminAppearanceClient`. */
export const APPEARANCE_THEME_TAB_IDS = ["preview", "cores", "fontes", "marca"] as const;

/** Aba do tema (recorte de `AppearanceTabId`). */
export type AppearanceThemeTabId = (typeof APPEARANCE_THEME_TAB_IDS)[number];

/** Aba padrão quando `?tab=` está ausente ou inválido. */
export const DEFAULT_APPEARANCE_TAB: AppearanceTabId = "preview";

/**
 * Guarda de tipo para slugs de aba da Aparência (rejeita qualquer valor arbitrário de `?tab=`).
 *
 * @param value Valor bruto recebido do `searchParams`.
 * @returns `true` quando `value` é um slug de aba conhecido.
 * @throws Nunca lança.
 * @example
 * isAppearanceTabId("cores"); // => true
 * isAppearanceTabId("invalido"); // => false
 */
export function isAppearanceTabId(value: string): value is AppearanceTabId {
  return (APPEARANCE_TAB_IDS as readonly string[]).includes(value);
}

/**
 * Resolve o `searchParams.tab` do servidor para uma aba válida, com fallback para `preview`
 * quando ausente, repetido (`string[]`) ou desconhecido.
 *
 * @param raw Valor bruto de `searchParams.tab`.
 * @returns O slug da aba a exibir.
 * @throws Nunca lança.
 * @example
 * resolveAppearanceTab("menu"); // => "menu"
 * resolveAppearanceTab(["cores", "fontes"]); // => "preview"
 */
export function resolveAppearanceTab(raw: string | string[] | undefined | null): AppearanceTabId {
  return typeof raw === "string" && isAppearanceTabId(raw) ? raw : DEFAULT_APPEARANCE_TAB;
}

/**
 * Indica se a aba edita o tema (Preview · Cores · Fontes · Marca).
 *
 * @param tab Slug da aba ativa.
 * @returns `true` para as abas que renderizam painéis do `AdminAppearanceClient`.
 * @throws Nunca lança.
 * @example
 * isAppearanceThemeTab("cores"); // => true
 * isAppearanceThemeTab("menu"); // => false
 */
export function isAppearanceThemeTab(tab: AppearanceTabId): tab is AppearanceThemeTabId {
  return (APPEARANCE_THEME_TAB_IDS as readonly string[]).includes(tab);
}

/**
 * Href canônico da aba (sem locale) para o `router.replace` do client.
 *
 * @param tab Slug da aba.
 * @returns Caminho da página de Aparência com `?tab=<slug>`.
 * @throws Nunca lança.
 * @example
 * appearanceTabHref("textos"); // => "/admin/site/aparencia?tab=textos"
 */
export function appearanceTabHref(tab: AppearanceTabId): string {
  return `/admin/site/aparencia?tab=${tab}`;
}