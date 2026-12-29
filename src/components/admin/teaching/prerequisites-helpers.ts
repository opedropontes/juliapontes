import type { AdminLibraryLessonRecord, AdminProductCourseSummary } from "@/domain/admin/types";
import type { AssessmentRecord, QuestionBankItemRecord } from "@/domain/assessments/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type {
  FormationRecord,
  ModuleRecord,
  PrerequisiteRecord,
  TeachingEntityType,
} from "@/domain/teaching/types";
import type { SupportMaterialRecord } from "@/domain/taxonomy/types";
import { taxonomyLabel } from "@/components/admin/taxonomy-multi-helpers";

/**
 * Tipos de entidade que podem ser escolhidos como pré-requisito no Estúdio (Estúdio IA v2,
 * Fase 6b — `juliapontes#117`), na ordem exibida no filtro do seletor.
 */
export const PREREQUISITE_ENTITY_TYPES: readonly TeachingEntityType[] = [
  "LESSON",
  "MODULE",
  "COURSE",
  "FORMATION",
  "SUPPORT_MATERIAL",
  "ASSESSMENT",
  "QUESTION",
];

/** Endpoint administrativo que devolve as entidades de cada tipo para o catálogo de pré-requisitos. */
const CATALOG_URLS: Readonly<Record<TeachingEntityType, string>> = {
  LESSON: "/api/admin/lessons?page=1&pageSize=100",
  MODULE: "/api/admin/modules",
  COURSE: "/api/admin/courses",
  FORMATION: "/api/admin/formations",
  SUPPORT_MATERIAL: "/api/admin/materials",
  ASSESSMENT: "/api/admin/assessments",
  QUESTION: "/api/admin/questions",
};

/**
 * Candidato a pré-requisito normalizado a partir de qualquer entidade de Ensino.
 * Títulos PT/IT permitem exibir o nome no idioma da interface (fallback para o outro idioma).
 */
export interface PrerequisiteCandidate {
  readonly type: TeachingEntityType;
  readonly id: string;
  readonly titlePt: string;
  readonly titleIt: string;
}

/** Candidato filtrado para o seletor, já com a marcação de vínculo existente. */
export interface PrerequisitePickerItem extends PrerequisiteCandidate {
  readonly alreadyLinked: boolean;
}

/** Filtro aplicado ao catálogo de candidatos do seletor de pré-requisitos. */
export interface PrerequisiteFilterOptions {
  readonly type: TeachingEntityType;
  readonly query: string;
  /** Entidade-alvo do formulário — nunca pode ser pré-requisito de si mesma. */
  readonly self?: { readonly type: TeachingEntityType; readonly id: string } | null;
  /** Chaves (`TIPO:id`) dos pré-requisitos já configurados. */
  readonly existingKeys?: ReadonlySet<string>;
}

/** Rascunho de pré-requisito pronto para `POST /api/admin/prerequisites`. */
export interface AddPrerequisiteDraft {
  readonly entityType: TeachingEntityType;
  readonly entityId: string;
  readonly prerequisiteType: TeachingEntityType;
  readonly prerequisiteId: string;
  readonly blocksAccess: boolean;
}

/** Resultado da validação local do payload de adicionar pré-requisito. */
export type AddPrerequisitePayloadResult =
  | { readonly ok: true; readonly payload: AddPrerequisiteDraft }
  | { readonly ok: false; readonly reason: "missingPrerequisite" | "self" };

/**
 * Chave estável de um candidato/pré-requisito no catálogo (`TIPO:id`).
 *
 * @param type Tipo da entidade de Ensino.
 * @param id Id da entidade.
 * @returns Chave no formato `LESSON:0195…`.
 * @throws Nunca lança.
 * @example
 * prerequisiteKey("LESSON", "01950000-0000-7000-8000-000000001001"); // => "LESSON:01950000-…"
 */
export function prerequisiteKey(type: TeachingEntityType, id: string): string {
  return `${type}:${id}`;
}

/**
 * URL do endpoint administrativo que lista as entidades de um tipo para o catálogo de pré-requisitos.
 *
 * @param type Tipo da entidade de Ensino.
 * @returns Caminho relativo da API admin correspondente.
 * @throws Nunca lança.
 * @example
 * prerequisiteCatalogUrl("LESSON"); // => "/api/admin/lessons?page=1&pageSize=100"
 */
export function prerequisiteCatalogUrl(type: TeachingEntityType): string {
  return CATALOG_URLS[type];
}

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
 * Normaliza a resposta de listagem de um tipo de entidade em candidatos a pré-requisito.
 *
 * Aceita o envelope real de cada endpoint (`items` de aulas, `modules`, `products` de cursos,
 * `formations`, `materials`, `assessments`, `questions`), ignora registros excluídos,
 * deduplica cursos pelo `courseId` e cai no slug/id curto quando não há título.
 *
 * @param type Tipo das entidades contidas na resposta.
 * @param payload JSON devolvido pelo endpoint de listagem (formato desconhecido em runtime).
 * @returns Candidatos normalizados (lista vazia para payload inválido).
 * @throws Nunca lança.
 * @example
 * extractPrerequisiteCandidates("LESSON", { items: [{ id: "l1", titlePt: "Aula 1", titleIt: "Lezione 1" }] });
 * // => [{ type: "LESSON", id: "l1", titlePt: "Aula 1", titleIt: "Lezione 1" }]
 */
export function extractPrerequisiteCandidates(
  type: TeachingEntityType,
  payload: unknown,
): readonly PrerequisiteCandidate[] {
  if (typeof payload !== "object" || payload === null) return [];
  const data = payload as Record<string, unknown>;

  switch (type) {
    case "LESSON": {
      const items = Array.isArray(data.items) ? (data.items as readonly AdminLibraryLessonRecord[]) : [];
      return items.map((lesson) => ({
        type,
        id: lesson.id,
        ...pickBilingual(lesson.titlePt, lesson.titleIt, lesson.id.slice(0, 8)),
      }));
    }
    case "MODULE": {
      const modules = Array.isArray(data.modules) ? (data.modules as readonly ModuleRecord[]) : [];
      return modules
        .filter((record) => !record.deletedAt)
        .map((record) => ({
          type,
          id: record.id,
          ...pickBilingual(record.titlePt, record.titleIt, record.id.slice(0, 8)),
        }));
    }
    case "COURSE": {
      const products = Array.isArray(data.products)
        ? (data.products as readonly AdminProductCourseSummary[])
        : [];
      const byCourse = new Map<string, PrerequisiteCandidate>();
      for (const product of products) {
        if (!product.courseId || byCourse.has(product.courseId)) continue;
        byCourse.set(product.courseId, {
          type,
          id: product.courseId,
          ...pickBilingual(product.titlePt, product.titleIt, product.slugPt || product.courseId.slice(0, 8)),
        });
      }
      return [...byCourse.values()];
    }
    case "FORMATION": {
      const formations = Array.isArray(data.formations)
        ? (data.formations as readonly FormationRecord[])
        : [];
      return formations
        .filter((record) => !record.deletedAt)
        .map((record) => ({
          type,
          id: record.id,
          ...pickBilingual(
            record.translations.pt?.title,
            record.translations.it?.title,
            record.slug || record.id.slice(0, 8),
          ),
        }));
    }
    case "SUPPORT_MATERIAL": {
      const materials = Array.isArray(data.materials)
        ? (data.materials as readonly SupportMaterialRecord[])
        : [];
      return materials
        .filter((record) => !record.deletedAt)
        .map((record) => ({
          type,
          id: record.id,
          ...pickBilingual(
            record.translations?.pt?.title,
            record.translations?.it?.title,
            record.id.slice(0, 8),
          ),
        }));
    }
    case "ASSESSMENT": {
      const assessments = Array.isArray(data.assessments)
        ? (data.assessments as readonly AssessmentRecord[])
        : [];
      return assessments
        .filter((record) => !record.deletedAt)
        .map((record) => ({
          type,
          id: record.id,
          ...pickBilingual(record.titlePt, record.titleIt, record.slug || record.id.slice(0, 8)),
        }));
    }
    case "QUESTION": {
      const questions = Array.isArray(data.questions)
        ? (data.questions as readonly QuestionBankItemRecord[])
        : [];
      return questions
        .filter((record) => !record.deletedAt)
        .map((record) => ({
          type,
          id: record.id,
          ...pickBilingual(record.promptPt, record.promptIt, record.id.slice(0, 8)),
        }));
    }
  }
}

/**
 * Filtra o catálogo de pré-requisitos pelo tipo selecionado e termo de busca (títulos PT/IT e id),
 * excluindo a própria entidade-alvo e marcando os vínculos já configurados.
 *
 * @param candidates Catálogo completo (todos os tipos).
 * @param options Tipo selecionado, busca, entidade-alvo (`self`) e chaves já vinculadas.
 * @returns Candidatos do tipo escolhido, na ordem original, com `alreadyLinked`.
 * @throws Nunca lança.
 * @example
 * filterPrerequisiteCandidates(catalog, { type: "LESSON", query: "aula", self: { type: "LESSON", id: lessonA } });
 */
export function filterPrerequisiteCandidates(
  candidates: readonly PrerequisiteCandidate[],
  options: PrerequisiteFilterOptions,
): readonly PrerequisitePickerItem[] {
  const term = options.query.trim().toLowerCase();
  const selfKey =
    options.self != null ? prerequisiteKey(options.self.type, options.self.id) : null;
  const existing = options.existingKeys;

  return candidates
    .filter((candidate) => candidate.type === options.type)
    .filter((candidate) => prerequisiteKey(candidate.type, candidate.id) !== selfKey)
    .filter((candidate) => {
      if (!term) return true;
      const haystack = `${candidate.titlePt} ${candidate.titleIt} ${candidate.id}`.toLowerCase();
      return haystack.includes(term);
    })
    .map((candidate) => ({
      ...candidate,
      alreadyLinked: existing?.has(prerequisiteKey(candidate.type, candidate.id)) ?? false,
    }));
}

/**
 * Valida e monta o corpo de `POST /api/admin/prerequisites` (contrato `addPrerequisiteSchema`).
 *
 * @param draft Dados do formulário (entidade-alvo, pré-requisito escolhido e flag de bloqueio).
 * @returns `{ ok: true, payload }` ou `{ ok: false, reason }` quando falta o pré-requisito ou há auto-referência.
 * @throws Nunca lança.
 * @example
 * buildAddPrerequisitePayload({ entityType: "LESSON", entityId: a, prerequisiteType: "LESSON", prerequisiteId: b, blocksAccess: true });
 * // => { ok: true, payload: { entityType: "LESSON", entityId: a, … } }
 */
export function buildAddPrerequisitePayload(
  draft: AddPrerequisiteDraft,
): AddPrerequisitePayloadResult {
  if (!draft.prerequisiteId.trim()) return { ok: false, reason: "missingPrerequisite" };
  if (
    draft.prerequisiteType === draft.entityType &&
    draft.prerequisiteId === draft.entityId
  ) {
    return { ok: false, reason: "self" };
  }
  return {
    ok: true,
    payload: {
      entityType: draft.entityType,
      entityId: draft.entityId,
      prerequisiteType: draft.prerequisiteType,
      prerequisiteId: draft.prerequisiteId,
      blocksAccess: draft.blocksAccess,
    },
  };
}

/**
 * Índice `TIPO:id → candidato` para resolver o título de pré-requisitos já configurados.
 *
 * @param candidates Catálogo carregado (todos os tipos).
 * @returns Mapa imutável por chave `prerequisiteKey`.
 * @throws Nunca lança.
 * @example
 * buildPrerequisiteIndex(catalog).get("LESSON:0195…")?.titlePt;
 */
export function buildPrerequisiteIndex(
  candidates: readonly PrerequisiteCandidate[],
): ReadonlyMap<string, PrerequisiteCandidate> {
  return new Map(
    candidates.map((candidate) => [prerequisiteKey(candidate.type, candidate.id), candidate]),
  );
}

/**
 * Título exibido de um pré-requisito configurado: nome no locale da interface (via catálogo)
 * ou o início do id quando a entidade não está no catálogo (ex.: excluída).
 *
 * @param record Registro de pré-requisito (`prerequisiteType`/`prerequisiteId`).
 * @param index Índice do catálogo (`buildPrerequisiteIndex`).
 * @param locale Idioma da interface (`pt` | `it`).
 * @returns Título legível ou os 8 primeiros caracteres do id.
 * @throws Nunca lança.
 * @example
 * prerequisiteDisplayTitle(record, index, "it"); // => "Lezione B"
 */
export function prerequisiteDisplayTitle(
  record: Pick<PrerequisiteRecord, "prerequisiteType" | "prerequisiteId">,
  index: ReadonlyMap<string, PrerequisiteCandidate>,
  locale: SupportedLocale,
): string {
  const candidate = index.get(prerequisiteKey(record.prerequisiteType, record.prerequisiteId));
  if (!candidate) return record.prerequisiteId.slice(0, 8);
  const title = taxonomyLabel(candidate.titlePt, candidate.titleIt, locale).trim();
  return title || record.prerequisiteId.slice(0, 8);
}
