import type { AdminSellableOption } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { ModuleRecord, TeachingContentStatus } from "@/domain/teaching/types";
import {
  freeAreaFormFieldsFrom,
  freeAreaUpsertFields,
} from "@/components/admin/ui/free-area-fields";
import type { EntityDetailTab } from "./EntityDetailTabs";
import { courseOptionLabel } from "./formations-helpers";

/**
 * Módulo serializável usado pelo painel `/admin/ensino/modulos` (Estúdio IA v2, Fase 6b — `juliapontes#117`).
 *
 * Os campos de data (`createdAt`, `deletedAt`) ficam de fora para o mesmo tipo valer no Server
 * Component e nas respostas JSON de `/api/admin/modules`: a listagem já ignora módulos excluídos
 * (`listModules` filtra `isNull(deletedAt)`) e o soft delete é feito por
 * `DELETE /api/admin/modules/[moduleId]`.
 *
 * @example
 * const record: ModulePanelRecord = { id, slug: "modulo-1", status: "DRAFT", position: 1, titlePt: "Módulo 1", titleIt: "Modulo 1", lessons: [], courses: [] };
 */
export type ModulePanelRecord = Pick<
  ModuleRecord,
  | "id"
  | "slug"
  | "status"
  | "position"
  | "titlePt"
  | "titleIt"
  | "lessons"
  | "courses"
  | "isFreeArea"
  | "freeAreaUntil"
>;

/**
 * Valores crus (strings dos inputs) do formulário de criação/edição de Módulo.
 *
 * @example
 * const values: ModuleFormValues = { ...EMPTY_MODULE_FORM, titlePt: "Módulo 1", titleIt: "Modulo 1" };
 */
export interface ModuleFormValues {
  readonly titlePt: string;
  readonly titleIt: string;
  readonly slug: string;
  readonly status: TeachingContentStatus;
  readonly position: string;
  readonly isFreeArea: boolean;
  readonly freeAreaUntil: string;
}

/**
 * Erros de validação do formulário de Módulo: campo → chave i18n (namespace `adminStudio.modules.validation`).
 *
 * @example
 * const errors: ModuleFormErrors = { slug: "adminStudio.modules.validation.slug" };
 */
export type ModuleFormErrors = Partial<
  Record<"titlePt" | "titleIt" | "slug" | "position", string>
>;

/**
 * Corpo de `POST /api/admin/modules` (com `id` atualiza; sem `id` cria em `DRAFT`).
 *
 * @example
 * const payload: ModuleUpsertPayload = { titlePt: "Módulo 1", titleIt: "Modulo 1", slug: "modulo-1", status: "DRAFT", position: 1 };
 */
export interface ModuleUpsertPayload {
  readonly id?: string;
  readonly titlePt: string;
  readonly titleIt: string;
  readonly slug: string | null;
  readonly status: TeachingContentStatus;
  readonly position: number;
  readonly isFreeArea: boolean;
  readonly freeAreaUntil: string | null;
}

/** Resultado da validação do formulário: payload pronto ou mapa de erros por campo. */
export type ModulePayloadResult =
  | { readonly ok: true; readonly payload: ModuleUpsertPayload }
  | { readonly ok: false; readonly errors: ModuleFormErrors };

/** Valores iniciais de um novo Módulo (campos vazios, `DRAFT`, posição `1`). */
export const EMPTY_MODULE_FORM: ModuleFormValues = Object.freeze({
  titlePt: "",
  titleIt: "",
  slug: "",
  status: "DRAFT",
  position: "1",
  isFreeArea: false,
  freeAreaUntil: "",
});

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const TITLE_PT_ERROR = "adminStudio.modules.validation.titlePt";
const TITLE_IT_ERROR = "adminStudio.modules.validation.titleIt";
const SLUG_ERROR = "adminStudio.modules.validation.slug";
const POSITION_ERROR = "adminStudio.modules.validation.position";

/**
 * Extrai os valores do formulário a partir de um Módulo existente (ou zera para criação).
 *
 * @param module Módulo em edição ou `null` para abrir o formulário de criação.
 * @returns Valores prontos para os inputs (`position` como string; `slug` ausente vira `""`).
 * @throws Nunca lança.
 * @example
 * const values = moduleFormValuesFrom(null); // => EMPTY_MODULE_FORM
 */
export function moduleFormValuesFrom(module: ModulePanelRecord | null): ModuleFormValues {
  if (!module) return EMPTY_MODULE_FORM;
  return {
    titlePt: module.titlePt,
    titleIt: module.titleIt,
    slug: module.slug ?? "",
    status: module.status,
    position: String(module.position),
    ...freeAreaFormFieldsFrom(module),
  };
}

/**
 * Valida os valores do formulário e monta o corpo de `POST /api/admin/modules`.
 *
 * Replica no cliente as regras de `upsertModuleSchema` (títulos PT/IT 2–180, slug opcional
 * `a-z0-9-` 2–96, status editorial, posição 1–200) para dar retorno imediato antes da API — o
 * servidor continua sendo a validação autoritativa. Slug em branco vira `null` (limpa o endereço).
 *
 * @param input `id` do módulo em edição (`null` ao criar) e valores crus do formulário.
 * @returns `{ ok: true, payload }` ou `{ ok: false, errors }` com chaves i18n por campo.
 * @throws Nunca lança.
 * @example
 * const res = buildModuleUpsertPayload({ id: null, values: { ...EMPTY_MODULE_FORM, titlePt: "Módulo 1", titleIt: "Modulo 1" } });
 * if (res.ok) await fetch("/api/admin/modules", { method: "POST", body: JSON.stringify(res.payload) });
 */
export function buildModuleUpsertPayload(input: {
  readonly id: string | null;
  readonly values: ModuleFormValues;
}): ModulePayloadResult {
  const { values } = input;
  const errors: ModuleFormErrors = {};

  const titlePt = values.titlePt.trim();
  if (titlePt.length < 2 || titlePt.length > 180) errors.titlePt = TITLE_PT_ERROR;

  const titleIt = values.titleIt.trim();
  if (titleIt.length < 2 || titleIt.length > 180) errors.titleIt = TITLE_IT_ERROR;

  const slug = values.slug.trim();
  if (slug.length > 0 && (slug.length < 2 || slug.length > 96 || !SLUG_PATTERN.test(slug))) {
    errors.slug = SLUG_ERROR;
  }

  const rawPosition = values.position.trim();
  const position = rawPosition === "" ? 1 : Number(rawPosition);
  if (!Number.isInteger(position) || position < 1 || position > 200) {
    errors.position = POSITION_ERROR;
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    payload: {
      ...(input.id ? { id: input.id } : {}),
      titlePt,
      titleIt,
      slug: slug.length > 0 ? slug : null,
      status: values.status,
      position,
      ...freeAreaUpsertFields({
        isFreeArea: values.isFreeArea,
        freeAreaUntil: values.freeAreaUntil,
      }),
    },
  };
}

/**
 * Título exibido para o Módulo no locale atual, com fallbacks `locale → outro idioma → slug → prefixo do id`.
 *
 * @param module Módulo alvo.
 * @param locale Idioma da interface (`pt` | `it`).
 * @returns Título traduzido ou, sem tradução, o slug / os 8 primeiros caracteres do id.
 * @throws Nunca lança.
 * @example
 * moduleTitle({ ...module, titlePt: "Módulo 1", titleIt: "Modulo 1" }, "it"); // => "Modulo 1"
 */
export function moduleTitle(module: ModulePanelRecord, locale: SupportedLocale): string {
  const primary = (locale === "it" ? module.titleIt : module.titlePt).trim();
  const fallback = (locale === "it" ? module.titlePt : module.titleIt).trim();
  const title = primary || fallback;
  if (title.length > 0) return title;
  return module.slug ?? module.id.slice(0, 8);
}

/**
 * Chave i18n do rótulo de status editorial do Módulo (reutiliza as chaves do Estúdio).
 *
 * @param status Status editorial (`DRAFT` | `PUBLISHED` | `ARCHIVED`).
 * @returns Chave de mensagem em `adminStudio.status*`.
 * @throws Nunca lança.
 * @example
 * moduleStatusLabelKey("PUBLISHED"); // => "adminStudio.statusPublished"
 */
export function moduleStatusLabelKey(status: TeachingContentStatus): string {
  if (status === "PUBLISHED") return "adminStudio.statusPublished";
  if (status === "ARCHIVED") return "adminStudio.statusArchived";
  return "adminStudio.statusDraft";
}

/**
 * Classes do badge de status do Módulo (tokens do Estúdio Administrativo).
 *
 * @param status Status editorial do Módulo.
 * @returns Classes utilitárias Tailwind do badge.
 * @throws Nunca lança.
 * @example
 * moduleStatusBadgeClasses("DRAFT"); // => "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]"
 */
export function moduleStatusBadgeClasses(status: TeachingContentStatus): string {
  if (status === "PUBLISHED") return "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]";
  if (status === "DRAFT") return "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]";
  return "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]";
}

/**
 * Aulas da biblioteca que ainda não estão vinculadas ao Módulo (seletor "Vincular aula").
 *
 * @param module Módulo alvo.
 * @param lessons Catálogo completo de aulas (`listSellableOptions().lessons`).
 * @returns Aulas disponíveis preservando a ordem do catálogo.
 * @throws Nunca lança.
 * @example
 * availableLessonsForModule(moduleWithL1, lessonOptions); // => [{ id: "l-2", … }, …]
 */
export function availableLessonsForModule(
  module: ModulePanelRecord,
  lessons: readonly AdminSellableOption[],
): readonly AdminSellableOption[] {
  const linked = new Set(module.lessons.map((lesson) => lesson.lessonId));
  return lessons.filter((option) => !linked.has(option.id));
}

/**
 * Cursos do catálogo que ainda não têm o Módulo vinculado (seletor "Vincular curso").
 *
 * @param module Módulo alvo.
 * @param courses Catálogo completo de cursos (`listSellableOptions().courses`).
 * @returns Cursos disponíveis preservando a ordem do catálogo.
 * @throws Nunca lança.
 * @example
 * availableCoursesForModule(moduleWithC1, courseOptions); // => [{ id: "c-2", … }, …]
 */
export function availableCoursesForModule(
  module: ModulePanelRecord,
  courses: readonly AdminSellableOption[],
): readonly AdminSellableOption[] {
  const linked = new Set(module.courses.map((course) => course.courseId));
  return courses.filter((option) => !linked.has(option.id));
}

/**
 * Ids das aulas vinculadas na ordem atual (`module_lessons.position`).
 *
 * @param module Módulo alvo.
 * @returns Lista de ids na ordem exibida.
 * @throws Nunca lança.
 * @example
 * moduleLessonIds(module); // => ["l-1", "l-2"]
 */
export function moduleLessonIds(module: ModulePanelRecord): readonly string[] {
  return module.lessons.map((lesson) => lesson.lessonId);
}

/**
 * Ids dos cursos vinculados na ordem atual (`course_modules.position`) — campo `courseIds[]` do painel.
 *
 * @param module Módulo alvo.
 * @returns Lista de ids na ordem exibida.
 * @throws Nunca lança.
 * @example
 * moduleCourseIds(module); // => ["c-1", "c-2"]
 */
export function moduleCourseIds(module: ModulePanelRecord): readonly string[] {
  return module.courses.map((course) => course.courseId);
}

/**
 * Rótulo de um item vinculado ao Módulo (aula ou curso): usa o título vindo do banco e cai
 * na opção do catálogo no locale atual ou nos 8 primeiros caracteres do id.
 *
 * @param id Id da aula/curso vinculado.
 * @param title Título embutido no vínculo (`ModuleLessonLink.title`/`ModuleCourseLink.title`).
 * @param optionById Catálogo indexado por id (evita busca linear por linha).
 * @param locale Idioma da interface (`pt` | `it`).
 * @returns Rótulo legível do vínculo.
 * @throws Nunca lança.
 * @example
 * moduleLinkLabel("l-2", null, optionById, "it"); // => "Lezione 2"
 */
export function moduleLinkLabel(
  id: string,
  title: string | null,
  optionById: ReadonlyMap<string, AdminSellableOption>,
  locale: SupportedLocale,
): string {
  const trimmed = title?.trim();
  if (trimmed) return trimmed;
  const option = optionById.get(id);
  return option ? courseOptionLabel(option, locale) : id.slice(0, 8);
}

/** Ids, na ordem exibida, das abas de detalhe do Módulo (Estúdio IA v3, Fase E — `juliapontes#125`). */
export const MODULE_DETAIL_TAB_IDS = [
  "data",
  "prerequisites",
  "lessons",
  "materials",
  "lists",
  "quizzes",
] as const;

/** Id estável de uma aba de detalhe do Módulo. */
export type ModuleDetailTabId = (typeof MODULE_DETAIL_TAB_IDS)[number];

/**
 * Guarda de tipo para ids de aba de detalhe do Módulo (rejeita valores arbitrários do onChange).
 *
 * @param value Id recebido (ex.: do `SegmentedControl`).
 * @returns `true` quando `value` é um id conhecido de aba do Módulo.
 * @throws Nunca lança.
 * @example
 * isModuleDetailTabId("lessons"); // => true
 * isModuleDetailTabId("courses"); // => false
 */
export function isModuleDetailTabId(value: string): value is ModuleDetailTabId {
  return (MODULE_DETAIL_TAB_IDS as readonly string[]).includes(value);
}

/** Entrada de `moduleDetailTabs`: modo edição/criação, rótulos traduzidos e dica de salvar. */
export interface ModuleDetailTabsInput {
  /** `true` ao editar um módulo já salvo (habilita todas as abas de relação). */
  readonly editing: boolean;
  /** Resolve o rótulo traduzido de cada aba (namespace `adminStudio.entityTabs.*`). */
  readonly labelFor: (id: ModuleDetailTabId) => string;
  /** Dica exibida nas abas de relação quando o item ainda não foi salvo. */
  readonly saveFirstHint: string;
}

/**
 * Monta as abas de detalhe do formulário de Módulo: na edição as 6 abas ficam habilitadas
 * (`Dados`, `Pré-requisitos`, `Aulas`, `Materiais de Apoio`, `Listas de Exercícios`, `Quizzes`);
 * na criação só `Dados` fica ativa e as abas de relação ficam desabilitadas com a dica de salvar.
 *
 * @param input Modo edição/criação, resolvedor de rótulos e dica de salvar primeiro.
 * @returns Lista de abas pronta para `EntityDetailTabs`.
 * @throws Nunca lança.
 * @example
 * moduleDetailTabs({ editing: false, labelFor: (id) => t(`adminStudio.entityTabs.${id}`), saveFirstHint: hint });
 * // => [{ id: "data", label: "Dados" }, { id: "prerequisites", label: "Pré-requisitos", disabled: true, tooltip: hint }, …]
 */
export function moduleDetailTabs(input: ModuleDetailTabsInput): readonly EntityDetailTab[] {
  return MODULE_DETAIL_TAB_IDS.map((id) => {
    const locked = !input.editing && id !== "data";
    return {
      id,
      label: input.labelFor(id),
      ...(locked ? { disabled: true, tooltip: input.saveFirstHint } : {}),
    };
  });
}
