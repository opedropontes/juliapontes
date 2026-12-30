import type { AdminNavigationItemRecord } from "@/domain/admin/types";
import { isSafeNavigationHref } from "@/domain/content/navigation";

/** Locales editáveis de `site_texts` (paridade garantida pelo contrato bilíngue). */
export type SiteTextLocale = "pt" | "it";

/** Alteração individual enviada ao `PUT /api/admin/site-texts` (`null` remove o override). */
export interface SiteTextUpdatePayload {
  readonly key: string;
  readonly locale: SiteTextLocale;
  readonly value: string | null;
}

/** Corpo do `POST /api/admin/navigation` (com `id` atualiza; sem `id` cria). */
export interface NavigationItemPayload {
  readonly id?: string;
  readonly href: string;
  readonly labelPt: string;
  readonly labelIt: string;
  readonly position: number;
  readonly isVisible: boolean;
  readonly showInHeader: boolean;
  readonly showInFooter: boolean;
}

/** Linha editável de `NavItemsPanel`: item persistido (`id`) ou rascunho novo (`id: null`). */
export interface NavigationRowDraft {
  readonly uid: string;
  readonly id: string | null;
  readonly href: string;
  readonly labelPt: string;
  readonly labelIt: string;
  readonly position: number;
  readonly isVisible: boolean;
  readonly showInHeader: boolean;
  readonly showInFooter: boolean;
}

/**
 * Converte um item persistido em linha editável do painel de menu.
 *
 * @param record Item de `navigation_items` (com `id`).
 * @returns Rascunho com `uid = id` para servir de chave estável na lista.
 * @throws Nunca lança.
 * @example
 * rowDraftFromRecord(item); // { uid: item.id, id: item.id, href: "/cursos", showInHeader: true, … }
 */
export function rowDraftFromRecord(record: AdminNavigationItemRecord): NavigationRowDraft {
  return {
    uid: record.id,
    id: record.id,
    href: record.href,
    labelPt: record.labelPt,
    labelIt: record.labelIt,
    position: record.position,
    isVisible: record.isVisible,
    showInHeader: record.showInHeader,
    showInFooter: record.showInFooter,
  };
}

/**
 * Validação de cliente de uma linha de menu antes do POST (o servidor revalida com Zod).
 * Exige os dois rótulos, destino seguro (`/…` ou `https://…`), posição inteira em 1..999 e ao
 * menos uma flag de exibição ligada (Cabeçalho ou Rodapé — FR-003).
 *
 * @param row Rascunho da linha.
 * @returns `true` quando a linha pode ser enviada ao `POST /api/admin/navigation`.
 * @throws Nunca lança.
 * @example
 * isNavigationRowValid({ ...row, showInHeader: false, showInFooter: false }); // false
 */
export function isNavigationRowValid(row: NavigationRowDraft): boolean {
  if (row.labelPt.trim().length === 0 || row.labelIt.trim().length === 0) return false;
  if (!isSafeNavigationHref(row.href.trim())) return false;
  if (!row.showInHeader && !row.showInFooter) return false;
  return Number.isInteger(row.position) && row.position >= 1 && row.position <= 999;
}