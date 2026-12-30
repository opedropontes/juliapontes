/**
 * Helpers puros do accordion de grupos da sidebar do Estúdio: estado de grupos colapsados
 * persistido em `localStorage["jp_admin_nav_groups_v1"]` (apenas `true` é guardado) e
 * detecção do grupo que contém a rota ativa (para abri-lo ao montar).
 */

/** Chave de `localStorage` que guarda os grupos colapsados da sidebar. */
export const NAV_GROUPS_STORAGE_KEY = "jp_admin_nav_groups_v1";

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

/** Mapa `groupId → true` dos grupos colapsados (ausência da chave = grupo aberto). */
export type CollapsedNavGroups = Readonly<Record<string, boolean>>;

/**
 * Converte o JSON salvo no `localStorage` em um mapa de grupos colapsados, descartando
 * conteúdo inválido, listas, valores não booleanos e chaves `false`.
 *
 * @param raw Valor bruto lido de `localStorage` (ou `null` quando ausente).
 * @returns Novo mapa `{ [groupId]: true }` apenas com grupos colapsados.
 * @throws Nunca lança — JSON inválido retorna `{}`.
 * @example
 * parseCollapsedGroups('{"teaching":true,"site":false}'); // => { teaching: true }
 */
export function parseCollapsedGroups(raw: string | null): Record<string, boolean> {
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  const result: Record<string, boolean> = {};
  for (const [groupId, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (value === true) result[groupId] = true;
  }
  return result;
}

/**
 * Define explicitamente se um grupo está colapsado, sem mutar o mapa recebido e guardando
 * apenas entradas `true` (o estado expandido é a ausência da chave).
 *
 * @param current Mapa atual de grupos colapsados.
 * @param groupId Id do grupo a alterar.
 * @param collapsed `true` colapsa o grupo; `false` o expande.
 * @returns Novo mapa de grupos colapsados.
 * @throws Nunca lança.
 * @example
 * setNavGroupCollapsed({}, "teaching", true); // => { teaching: true }
 * setNavGroupCollapsed({ teaching: true }, "teaching", false); // => {}
 */
export function setNavGroupCollapsed(
  current: CollapsedNavGroups,
  groupId: string,
  collapsed: boolean,
): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  for (const [id, value] of Object.entries(current)) {
    if (value === true && id !== groupId) next[id] = true;
  }
  if (collapsed) next[groupId] = true;
  return next;
}

/**
 * Alterna o estado colapsado de um grupo sem mutar o mapa recebido.
 *
 * @param current Mapa atual de grupos colapsados.
 * @param groupId Id do grupo a alternar.
 * @returns Novo mapa com o grupo colapsado ou removido (expandido).
 * @throws Nunca lança.
 * @example
 * toggleNavGroup({}, "teaching"); // => { teaching: true }
 * toggleNavGroup({ teaching: true }, "teaching"); // => {}
 */
export function toggleNavGroup(
  current: CollapsedNavGroups,
  groupId: string,
): Record<string, boolean> {
  return setNavGroupCollapsed(current, groupId, current[groupId] !== true);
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
 * activeNavGroupId(groups, "materials", "/admin/ensino/materiais"); // => "teaching"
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
