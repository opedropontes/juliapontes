/**
 * Helpers puros do accordion de grupos da sidebar do Estúdio (spec 0017 · T-B):
 * regra de abertura por rota ativa, preferências explícitas em
 * `localStorage["jp_admin_nav_groups_v2"]` (`Record<groupId, boolean>`, `true` = aberto e
 * `false` = colapsado) e migração na leitura do formato legado v1 (`{groupId: true}` =
 * colapsado). Tudo sem efeitos colaterais: o frame fala com o `localStorage`.
 */

/** Chave de `localStorage` que guarda as preferências explícitas de abertura dos grupos. */
export const NAV_GROUPS_STORAGE_KEY = "jp_admin_nav_groups_v2";

/** Chave legada (`{groupId: true}` = colapsado) lida apenas na migração para o formato v2. */
export const LEGACY_NAV_GROUPS_STORAGE_KEY = "jp_admin_nav_groups_v1";

/** Mapa `groupId → aberto?` das preferências explícitas (ausência = default pela rota ativa). */
export type NavGroupPreferences = Readonly<Record<string, boolean>>;

/** Recolhimento em memória do grupo ativo: vale só enquanto `activeGroupId` não mudar. */
export interface ActiveGroupCollapseOverride {
  readonly groupId: string;
  readonly activeGroupId: string | null;
}

/** Entrada da regra pura de abertura de um grupo. */
export interface NavGroupExpansionInput {
  readonly groupId: string;
  readonly activeGroupId: string | null;
  readonly preferences: NavGroupPreferences;
  readonly collapseOverride?: ActiveGroupCollapseOverride | null;
}

/** Subitem mínimo de navegação (para casar `currentSection` com o grupo). */
export interface AccordionNavChild {
  readonly key: string;
  readonly href: string;
}

/** Item mínimo de navegação (para casar seção/href com o grupo). */
export interface AccordionNavItem {
  readonly key: string;
  readonly href: string;
  readonly children?: readonly AccordionNavChild[];
}

/** Grupo mínimo de navegação (compatível estruturalmente com `AdminNavGroup`). */
export interface AccordionNavGroup {
  readonly id: string;
  readonly items: readonly AccordionNavItem[];
}

/**
 * Lê um JSON de objeto e mantém apenas entradas com valor booleano (descarta listas, `null`,
 * primitivos, JSON inválido e valores não booleanos).
 *
 * @param raw Texto bruto lido do `localStorage` (ou `null`/`undefined` quando ausente).
 * @returns Mapa `chave → boolean` ou `null` quando o conteúdo não é um objeto JSON válido.
 * @throws Nunca lança — JSON inválido retorna `null`.
 * @example
 * parseBooleanRecord('{"site":true,"overview":1}'); // => { site: true }
 * parseBooleanRecord("{oops"); // => null
 */
function parseBooleanRecord(raw: string | null | undefined): Record<string, boolean> | null {
  if (typeof raw !== "string") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const result: Record<string, boolean> = {};
  for (const [groupId, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof value === "boolean") result[groupId] = value;
  }
  return result;
}

/**
 * Converte o JSON salvo no `localStorage` em preferências v2 (`true` aberto / `false`
 * colapsado). Se o v2 existir, ele manda (lixo → `{}`, v1 ignorado); sem v2, migra o formato
 * legado v1 (`{groupId: true}` = colapsado → `{groupId: false}`), descartando o resto.
 *
 * @param rawV2 Valor bruto de `jp_admin_nav_groups_v2` (ou `null` quando a chave não existe).
 * @param rawV1 Valor bruto de `jp_admin_nav_groups_v1` (lido só quando não há v2).
 * @returns Novo mapa `Record<groupId, boolean>` com apenas entradas válidas.
 * @throws Nunca lança — JSON inválido, lista, `null` e valores não booleanos degradam para `{}`.
 * @example
 * parseNavGroupPreferences('{"settings":true}', null); // => { settings: true }
 * parseNavGroupPreferences(null, '{"teachingContent":true,"site":false}'); // => { teachingContent: false }
 */
export function parseNavGroupPreferences(
  rawV2: string | null,
  rawV1?: string | null,
): Record<string, boolean> {
  if (rawV2 !== null && rawV2 !== undefined) {
    return parseBooleanRecord(rawV2) ?? {};
  }
  const legacy = parseBooleanRecord(rawV1 ?? null);
  if (legacy === null) return {};
  const migrated: Record<string, boolean> = {};
  for (const [groupId, value] of Object.entries(legacy)) {
    if (value === true) migrated[groupId] = false;
  }
  return migrated;
}

/**
 * Lê as preferências de abertura dos grupos de um storage (v2 com migração v1) sem nunca
 * lançar: storage nulo/indisponível ou `getItem` que lança degrada para `{}` (default).
 *
 * @param storage Objeto estilo `Storage` (só `getItem` é usado), `null` ou `undefined`.
 * @returns Novo mapa de preferências (`{}` = só o grupo ativo aberto).
 * @throws Nunca lança — qualquer exceção do storage vira `{}`.
 * @example
 * readNavGroupPreferences({ getItem: (k) => (k === "jp_admin_nav_groups_v2" ? '{"site":true}' : null) });
 * // => { site: true }
 */
export function readNavGroupPreferences(
  storage: { getItem(key: string): string | null } | null | undefined,
): Record<string, boolean> {
  if (!storage) return {};
  try {
    const rawV2 = storage.getItem(NAV_GROUPS_STORAGE_KEY);
    const rawV1 = rawV2 === null ? storage.getItem(LEGACY_NAV_GROUPS_STORAGE_KEY) : null;
    return parseNavGroupPreferences(rawV2, rawV1);
  } catch {
    return {};
  }
}

/**
 * Regra pura de abertura de um grupo: o grupo ativo está aberto salvo recolhimento em memória
 * da mesma rota ativa; grupos não-ativos só abrem com preferência explícita `true`.
 *
 * @param input Grupo, grupo ativo (ou `null`), preferências salvas e override em memória.
 * @returns `true` quando o grupo deve renderizar expandido.
 * @throws Nunca lança.
 * @example
 * isNavGroupExpanded({ groupId: "overview", activeGroupId: "overview", preferences: {} }); // => true
 * isNavGroupExpanded({ groupId: "site", activeGroupId: "overview", preferences: {} }); // => false
 */
export function isNavGroupExpanded({
  groupId,
  activeGroupId,
  preferences,
  collapseOverride = null,
}: NavGroupExpansionInput): boolean {
  if (activeGroupId !== null && groupId === activeGroupId) {
    const collapsedHere =
      collapseOverride !== null &&
      collapseOverride.groupId === groupId &&
      collapseOverride.activeGroupId === activeGroupId;
    return !collapsedHere;
  }
  return preferences[groupId] === true;
}

/**
 * Descarta o recolhimento em memória do grupo ativo quando a rota ativa muda (ao voltar para
 * o grupo, ele reabre); mantém o override enquanto o grupo ativo for o mesmo.
 *
 * @param override Override atual ou `null`.
 * @param activeGroupId Grupo ativo da rota atual (ou `null`).
 * @returns O mesmo override quando pertence à rota ativa atual, senão `null`.
 * @throws Nunca lança.
 * @example
 * reconcileActiveCollapseOverride({ groupId: "site", activeGroupId: "site" }, "overview"); // => null
 */
export function reconcileActiveCollapseOverride(
  override: ActiveGroupCollapseOverride | null,
  activeGroupId: string | null,
): ActiveGroupCollapseOverride | null {
  if (override === null) return null;
  return override.activeGroupId === activeGroupId ? override : null;
}

/**
 * Define explicitamente a preferência de um grupo (`true` aberto / `false` colapsado),
 * preservando as demais entradas e sem mutar o mapa recebido.
 *
 * @param current Preferências atuais.
 * @param groupId Id do grupo alterado.
 * @param open `true` grava aberto; `false` grava colapsado.
 * @returns Novo mapa de preferências.
 * @throws Nunca lança.
 * @example
 * setNavGroupPreference({ site: true }, "settings", true); // => { site: true, settings: true }
 */
export function setNavGroupPreference(
  current: NavGroupPreferences,
  groupId: string,
  open: boolean,
): Record<string, boolean> {
  return { ...current, [groupId]: open };
}

/**
 * Alterna a preferência de um grupo a partir do estado efetivo atual (`expanded`), gravando
 * explicitamente o oposto (`true` ou `false`), sem mutar o mapa recebido.
 *
 * @param current Preferências atuais.
 * @param groupId Id do grupo clicado.
 * @param expanded Estado efetivo antes do clique.
 * @returns Novo mapa com a preferência oposta à atual.
 * @throws Nunca lança.
 * @example
 * toggleNavGroup({}, "settings", false); // => { settings: true }
 * toggleNavGroup({ settings: true }, "settings", true); // => { settings: false }
 */
export function toggleNavGroup(
  current: NavGroupPreferences,
  groupId: string,
  expanded: boolean,
): Record<string, boolean> {
  return setNavGroupPreference(current, groupId, !expanded);
}

/**
 * Verifica se um href de item corresponde à rota atual (exata, filha ou com query string),
 * sem tratar `/admin` como prefixo universal das demais rotas do Estúdio.
 *
 * @param href Href canônico do item de navegação (sem locale).
 * @param currentPath Rota atual do Estúdio (sem locale).
 * @returns `true` quando a rota pertence ao item.
 * @throws Nunca lança.
 * @example
 * matchesNavHref("/admin/ensino/cursos", "/admin/ensino/cursos/0195"); // => true
 * matchesNavHref("/admin", "/admin/mensagens"); // => false
 */
function matchesNavHref(href: string, currentPath: string): boolean {
  if (href === currentPath) return true;
  if (href === "/admin") return false;
  return currentPath.startsWith(`${href}/`) || currentPath.startsWith(`${href}?`);
}

/**
 * Descobre o grupo de navegação que contém a seção/rota ativa (para abri-lo ao montar).
 *
 * @param groups Grupos renderizados na sidebar (ordem de exibição).
 * @param currentSection Chave da seção ativa (`AdminStudioSection`).
 * @param currentPath Rota atual do Estúdio (sem locale).
 * @returns Id do grupo ativo ou `null` quando nenhum item casa.
 * @throws Nunca lança.
 * @example
 * activeNavGroupId(groups, "materials", "/admin/ensino/materiais"); // => "teachingContent"
 */
export function activeNavGroupId(
  groups: readonly AccordionNavGroup[],
  currentSection: string,
  currentPath: string,
): string | null {
  for (const group of groups) {
    for (const item of group.items) {
      if (item.key === currentSection) return group.id;
      if (item.children?.some((child) => child.key === currentSection)) return group.id;
      if (matchesNavHref(item.href, currentPath)) return group.id;
    }
  }
  return null;
}
