import { taxonomyLabel } from "@/components/admin/taxonomy-multi-helpers";
import type { AssessmentKind, AssessmentRecord } from "@/domain/assessments/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { SupportMaterialRecord } from "@/domain/taxonomy/types";
import type {
  ContentLinkChildType,
  ContentLinkParentType,
  ContentLinkRecord,
} from "@/domain/teaching/types";

/**
 * Tipos de conteúdo vinculáveis pelo `ContentLinksEditor` (Estúdio IA v3, Fase E — `juliapontes#125`):
 * Material de Apoio (`SUPPORT_MATERIAL`) e Avaliações filtradas por `kind` (`QUIZ` | `EXERCISE_LIST`).
 */
export type ContentLinkKind = "MATERIAL" | "EXERCISE_LIST" | "QUIZ";

/** Candidato do catálogo (material ou avaliação do kind do editor) normalizado para o seletor. */
export interface ContentLinkCandidate {
  readonly id: string;
  readonly titlePt: string;
  readonly titleIt: string;
  /** `kind` da avaliação (`QUIZ`/`EXERCISE_LIST`) ou `null` para Materiais de Apoio. */
  readonly kind: AssessmentKind | null;
}

/** Candidato já marcado como vinculado (ou não) ao pai no seletor de busca. */
export interface ContentLinkPickerItem extends ContentLinkCandidate {
  readonly alreadyLinked: boolean;
}

/** Vínculo existente do kind do editor com os títulos bilíngues do filho resolvidos. */
export interface ContentLinkDisplayItem {
  readonly linkId: string;
  readonly childId: string;
  readonly titlePt: string;
  readonly titleIt: string;
}

/** Opções de filtro do seletor de candidatos (`query` + ids já vinculados). */
export interface ContentLinkFilterOptions {
  readonly query: string;
  readonly existingChildIds: ReadonlySet<string>;
}

/** Rascunho de vínculo montado pelo editor a partir das props do componente. */
export interface AddContentLinkDraft {
  readonly parentType: ContentLinkParentType;
  readonly parentId: string;
  readonly kind: ContentLinkKind;
  readonly childId: string;
}

/** Corpo de `POST /api/admin/content-links` validado localmente (contrato `linkContentSchema`). */
export interface AddContentLinkBody {
  readonly parentType: ContentLinkParentType;
  readonly parentId: string;
  readonly childType: ContentLinkChildType;
  readonly childId: string;
}

/** Resultado da validação local do payload de adicionar vínculo. */
export type AddContentLinkPayloadResult =
  | { readonly ok: true; readonly payload: AddContentLinkBody }
  | { readonly ok: false; readonly reason: "missingChild" };

function pickBilingual(
  pt: string | null | undefined,
  it: string | null | undefined,
  fallback: string,
): { readonly titlePt: string; readonly titleIt: string } {
  const titlePt = (pt ?? "").trim();
  const titleIt = (it ?? "").trim();
  if (!titlePt && !titleIt) return { titlePt: fallback, titleIt: fallback };
  return { titlePt, titleIt };
}

/**
 * Mapeia o `kind` do editor para o `childType` aceito por `/api/admin/content-links`.
 *
 * @param kind `MATERIAL`, `EXERCISE_LIST` ou `QUIZ`.
 * @returns `SUPPORT_MATERIAL` para material; `ASSESSMENT` para Quiz e Lista de Exercícios.
 * @throws Nunca lança — o `switch` cobre todos os casos do union.
 * @example
 * contentLinkChildType("QUIZ"); // => "ASSESSMENT"
 */
export function contentLinkChildType(kind: ContentLinkKind): ContentLinkChildType {
  switch (kind) {
    case "MATERIAL":
      return "SUPPORT_MATERIAL";
    case "EXERCISE_LIST":
    case "QUIZ":
      return "ASSESSMENT";
  }
}

/**
 * Monta a URL de listagem de vínculos de uma entidade-pai (`GET /api/admin/content-links`).
 *
 * @param parentType Tipo da entidade-pai (`LESSON|MODULE|COURSE|FORMATION`).
 * @param parentId Id da entidade-pai.
 * @returns Caminho relativo com `parentType`/`parentId` codificados.
 * @throws Nunca lança.
 * @example
 * contentLinkQueryUrl("LESSON", "0195…"); // => "/api/admin/content-links?parentType=LESSON&parentId=0195…"
 */
export function contentLinkQueryUrl(parentType: ContentLinkParentType, parentId: string): string {
  const query = new URLSearchParams({ parentType, parentId });
  return `/api/admin/content-links?${query.toString()}`;
}

/**
 * URL do catálogo de candidatos do editor: materiais para `MATERIAL`; avaliações (todas, filtradas
 * no cliente por `kind`) para `QUIZ` e `EXERCISE_LIST`.
 *
 * @param kind `MATERIAL`, `EXERCISE_LIST` ou `QUIZ`.
 * @returns Caminho relativo do endpoint admin correspondente.
 * @throws Nunca lança.
 * @example
 * contentLinkCatalogUrl("MATERIAL"); // => "/api/admin/materials"
 */
export function contentLinkCatalogUrl(kind: ContentLinkKind): string {
  return kind === "MATERIAL" ? "/api/admin/materials" : "/api/admin/assessments";
}

/**
 * Normaliza a resposta do catálogo em candidatos do editor, ignorando itens excluídos e
 * filtrando avaliações pelo `kind` pedido (assim Quiz e Lista de Exercícios não se misturam).
 *
 * Aceita os envelopes reais de cada endpoint (`materials` de `/api/admin/materials` e
 * `assessments` de `/api/admin/assessments`); payload inválido vira lista vazia.
 *
 * @param kind Kind do editor (`MATERIAL`, `EXERCISE_LIST` ou `QUIZ`).
 * @param payload JSON devolvido pelo endpoint do catálogo.
 * @returns Candidatos normalizados com títulos bilíngues.
 * @throws Nunca lança.
 * @example
 * extractContentLinkCandidates("QUIZ", { assessments: [{ id: "a1", kind: "QUIZ", titlePt: "Quiz", deletedAt: null }] });
 * // => [{ id: "a1", titlePt: "Quiz", titleIt: "Quiz", kind: "QUIZ" }]
 */
export function extractContentLinkCandidates(
  kind: ContentLinkKind,
  payload: unknown,
): readonly ContentLinkCandidate[] {
  if (typeof payload !== "object" || payload === null) return [];
  const data = payload as Record<string, unknown>;

  if (kind === "MATERIAL") {
    const materials = Array.isArray(data.materials)
      ? (data.materials as readonly SupportMaterialRecord[])
      : [];
    return materials
      .filter((record) => !record.deletedAt)
      .map((record) => ({
        id: record.id,
        ...pickBilingual(
          record.translations?.pt?.title,
          record.translations?.it?.title,
          record.id.slice(0, 8),
        ),
        kind: null,
      }));
  }

  const assessments = Array.isArray(data.assessments)
    ? (data.assessments as readonly AssessmentRecord[])
    : [];
  return assessments
    .filter((record) => !record.deletedAt && record.kind === kind)
    .map((record) => ({
      id: record.id,
      ...pickBilingual(record.titlePt, record.titleIt, record.slug || record.id.slice(0, 8)),
      kind: record.kind,
    }));
}

/**
 * Seleciona, dentre os vínculos do pai devolvidos pela API, apenas os do kind deste editor e
 * resolve os títulos pelo catálogo. Vínculo de material ausente do catálogo continua listado
 * (fallback para o id) para permitir a remoção; avaliação fora do catálogo/kind é omitida.
 *
 * @param links Todos os vínculos do pai (`GET /api/admin/content-links`).
 * @param candidates Catálogo já filtrado pelo kind do editor.
 * @param kind Kind do editor (`MATERIAL`, `EXERCISE_LIST` ou `QUIZ`).
 * @returns Vínculos visíveis com títulos bilíngues.
 * @throws Nunca lança.
 * @example
 * visibleContentLinks(links, candidates, "QUIZ").map((l) => l.linkId);
 */
export function visibleContentLinks(
  links: readonly ContentLinkRecord[],
  candidates: readonly ContentLinkCandidate[],
  kind: ContentLinkKind,
): readonly ContentLinkDisplayItem[] {
  const childType = contentLinkChildType(kind);
  const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const items: ContentLinkDisplayItem[] = [];

  for (const link of links) {
    if (link.childType !== childType) continue;
    const candidate = byId.get(link.childId);
    if (!candidate) {
      // Avaliação de outro kind (ou excluída do catálogo) pertence a outra aba — omite.
      if (childType === "ASSESSMENT") continue;
      const fallback = link.childId.slice(0, 8);
      items.push({ linkId: link.id, childId: link.childId, titlePt: fallback, titleIt: fallback });
      continue;
    }
    items.push({
      linkId: link.id,
      childId: link.childId,
      titlePt: candidate.titlePt,
      titleIt: candidate.titleIt,
    });
  }

  return items;
}

/**
 * Filtra o catálogo pela busca (títulos PT/IT e id) e marca os candidatos já vinculados.
 *
 * @param candidates Catálogo do kind do editor.
 * @param options Termo de busca e conjunto de ids de filhos já vinculados.
 * @returns Candidatos na ordem original, com `alreadyLinked`.
 * @throws Nunca lança.
 * @example
 * filterContentLinkCandidates(candidates, { query: "quiz", existingChildIds: new Set() });
 */
export function filterContentLinkCandidates(
  candidates: readonly ContentLinkCandidate[],
  options: ContentLinkFilterOptions,
): readonly ContentLinkPickerItem[] {
  const term = options.query.trim().toLowerCase();
  return candidates
    .filter((candidate) => {
      if (!term) return true;
      return `${candidate.titlePt} ${candidate.titleIt} ${candidate.id}`.toLowerCase().includes(term);
    })
    .map((candidate) => ({
      ...candidate,
      alreadyLinked: options.existingChildIds.has(candidate.id),
    }));
}

/**
 * Título exibido de um vínculo no idioma da interface, com fallback para o outro idioma e,
 * por fim, para o início do id.
 *
 * @param item Vínculo visível (`contentLinkDisplayTitle`).
 * @param locale Idioma da interface (`pt` | `it`).
 * @returns Título legível ou os 8 primeiros caracteres do `childId`.
 * @throws Nunca lança.
 * @example
 * contentLinkDisplayTitle({ linkId, childId, titlePt: "Quiz", titleIt: "Quiz IT" }, "it"); // => "Quiz IT"
 */
export function contentLinkDisplayTitle(
  item: Pick<ContentLinkDisplayItem, "childId" | "titlePt" | "titleIt">,
  locale: SupportedLocale,
): string {
  return taxonomyLabel(item.titlePt, item.titleIt, locale).trim() || item.childId.slice(0, 8);
}

/**
 * Valida e monta o corpo de `POST /api/admin/content-links` (contrato `linkContentSchema`,
 * `position` omitido para o default 1 do schema).
 *
 * @param draft Entidade-pai, kind do editor e id do filho escolhido.
 * @returns `{ ok: true, payload }` ou `{ ok: false, reason: "missingChild" }` se o id estiver vazio.
 * @throws Nunca lança.
 * @example
 * buildAddContentLinkPayload({ parentType: "COURSE", parentId: c, kind: "MATERIAL", childId: m });
 * // => { ok: true, payload: { parentType: "COURSE", parentId: c, childType: "SUPPORT_MATERIAL", childId: m } }
 */
export function buildAddContentLinkPayload(draft: AddContentLinkDraft): AddContentLinkPayloadResult {
  if (!draft.childId.trim()) return { ok: false, reason: "missingChild" };
  return {
    ok: true,
    payload: {
      parentType: draft.parentType,
      parentId: draft.parentId,
      childType: contentLinkChildType(draft.kind),
      childId: draft.childId,
    },
  };
}
