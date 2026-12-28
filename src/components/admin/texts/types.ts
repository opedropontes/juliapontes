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

/** Áreas do menu público (`navigation_items.area`). */
export type NavigationAreaValue = "HEADER" | "FOOTER";

/** Corpo do `POST /api/admin/navigation` (com `id` atualiza; sem `id` cria). */
export interface NavigationItemPayload {
  readonly id?: string;
  readonly area: NavigationAreaValue;
  readonly href: string;
  readonly labelPt: string;
  readonly labelIt: string;
  readonly position: number;
  readonly isVisible: boolean;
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
}

/**
 * Converte um item persistido em linha editável do painel de menu.
 *
 * @param record Item de `navigation_items` (com `id`).
 * @returns Rascunho com `uid = id` para servir de chave estável na lista.
 * @throws Nunca lança.
 * @example
 * rowDraftFromRecord(item); // { uid: item.id, id: item.id, href: "/cursos", … }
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
  };
}

/**
 * Validação de cliente de uma linha de menu antes do POST (o servidor revalida com Zod).
 * Exige os dois rótulos, destino seguro (`/…` ou `https://…`) e posição inteira em 1..999.
 *
 * @param row Rascunho da linha.
 * @returns `true` quando a linha pode ser enviada ao `POST /api/admin/navigation`.
 * @throws Nunca lança.
 * @example
 * isNavigationRowValid({ ...row, href: "javascript:alert(1)" }); // false
 */
export function isNavigationRowValid(row: NavigationRowDraft): boolean {
  if (row.labelPt.trim().length === 0 || row.labelIt.trim().length === 0) return false;
  if (!isSafeNavigationHref(row.href.trim())) return false;
  return Number.isInteger(row.position) && row.position >= 1 && row.position <= 999;
}
