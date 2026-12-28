import type { AdminInstitutionalPageRecord } from "@/domain/admin/types";
import type { ContentStatus } from "@/domain/content/types";

/** Tradução em edição de uma página institucional (PT ou IT). */
export interface PageTranslationDraft {
  readonly title: string;
  readonly summary: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
  readonly richContent: Readonly<Record<string, unknown>> | null;
}

/** Estado do editor de página institucional no drawer do Estúdio. */
export interface PageDraft {
  readonly id?: string;
  readonly slug: string;
  readonly status: ContentStatus;
  readonly pt: PageTranslationDraft;
  readonly it: PageTranslationDraft;
}

export type PageFieldKey = "slug" | "ptTitle" | "ptSummary" | "itTitle" | "itSummary" | "translations";

/** Regex do slug único (minúsculas, números e hífens — igual ao `slugSchema` do contrato). */
export const PAGE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

function blankTranslation(): PageTranslationDraft {
  return { title: "", summary: "", seoTitle: "", seoDescription: "", richContent: null };
}

/**
 * Draft vazio para criação de página (status inicial `DRAFT`).
 *
 * @returns Draft com slug vazio e traduções PT/IT em branco.
 * @throws Nunca lança.
 * @example
 * const draft = emptyPageDraft(); // { slug: "", status: "DRAFT", pt: {...}, it: {...} }
 */
export function emptyPageDraft(): PageDraft {
  return { slug: "", status: "DRAFT", pt: blankTranslation(), it: blankTranslation() };
}

/**
 * Converte um registro do Estúdio no draft editável do drawer (SEO nulo vira string vazia).
 *
 * @param record Registro retornado pela API `/api/admin/pages`.
 * @returns Draft pronto para edição.
 * @throws Nunca lança.
 * @example
 * const draft = recordToPageDraft(record); // draft.id === record.id
 */
export function recordToPageDraft(record: AdminInstitutionalPageRecord): PageDraft {
  const toDraft = (
    tr: AdminInstitutionalPageRecord["translations"]["pt"],
  ): PageTranslationDraft => ({
    title: tr?.title ?? "",
    summary: tr?.summary ?? "",
    seoTitle: tr?.seoTitle ?? "",
    seoDescription: tr?.seoDescription ?? "",
    richContent: tr?.richContent ?? null,
  });
  return {
    id: record.id,
    slug: record.slug,
    status: record.status,
    pt: toDraft(record.translations.pt),
    it: toDraft(record.translations.it),
  };
}

/** Tradução enviada no corpo do `POST /api/admin/pages`. */
export interface PageTranslationPayload {
  readonly title: string;
  readonly summary: string;
  readonly richContent?: Readonly<Record<string, unknown>> | null;
  readonly seoTitle?: string | null;
  readonly seoDescription?: string | null;
}

/** Corpo do `POST /api/admin/pages` (contrato `upsertInstitutionalPageContractSchema`). */
export interface UpsertPagePayload {
  readonly id?: string;
  readonly slug: string;
  readonly status: ContentStatus;
  readonly pt?: PageTranslationPayload;
  readonly it?: PageTranslationPayload;
}

function translationToPayload(tr: PageTranslationDraft): PageTranslationPayload | undefined {
  const title = tr.title.trim();
  const summary = tr.summary.trim();
  if (!title && !summary && !tr.richContent) return undefined;
  return {
    title,
    summary,
    richContent: tr.richContent,
    seoTitle: tr.seoTitle.trim() || null,
    seoDescription: tr.seoDescription.trim() || null,
  };
}

/**
 * Monta o payload do contrato a partir do draft: só envia traduções preenchidas
 * (título, resumo ou conteúdo rico) e normaliza SEO vazio para `null`.
 *
 * @param draft Draft atual do editor.
 * @returns Corpo JSON pronto para `POST /api/admin/pages`.
 * @throws Nunca lança.
 * @example
 * buildUpsertPagePayload({ ...emptyPageDraft(), slug: "imprensa", pt: { title: "Imprensa", ... } });
 */
export function buildUpsertPagePayload(draft: PageDraft): UpsertPagePayload {
  const pt = translationToPayload(draft.pt);
  const it = translationToPayload(draft.it);
  return {
    ...(draft.id ? { id: draft.id } : {}),
    slug: draft.slug.trim(),
    status: draft.status,
    ...(pt ? { pt } : {}),
    ...(it ? { it } : {}),
  };
}
