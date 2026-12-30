import type { EntityDetailTab } from "@/components/admin/teaching/EntityDetailTabs";
import type { AdminLibraryLessonRecord, AdminProductCourseSummary } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";

/** Ids, na ordem exibida, das abas de detalhe do Curso (Estúdio IA v3, Fase E — `juliapontes#125`). */
export const COURSE_DETAIL_TAB_IDS = [
  "data",
  "prerequisites",
  "modules",
  "materials",
  "lists",
  "quizzes",
] as const;

/** Id estável de uma aba de detalhe do Curso. */
export type CourseDetailTabId = (typeof COURSE_DETAIL_TAB_IDS)[number];

/**
 * Guarda de tipo para ids de aba de detalhe do Curso (rejeita valores arbitrários do onChange).
 *
 * @param value Id recebido (ex.: do `SegmentedControl`).
 * @returns `true` quando `value` é um id conhecido de aba do Curso.
 * @throws Nunca lança.
 * @example
 * isCourseDetailTabId("modules"); // => true
 * isCourseDetailTabId("courses"); // => false
 */
export function isCourseDetailTabId(value: string): value is CourseDetailTabId {
  return (COURSE_DETAIL_TAB_IDS as readonly string[]).includes(value);
}

/** Entrada de `courseDetailTabs`: modo edição/criação, rótulos traduzidos e dica de salvar. */
export interface CourseDetailTabsInput {
  /** `true` quando o formulário edita um item já salvo com entidade de curso (habilita as abas de relação). */
  readonly editing: boolean;
  /** Resolve o rótulo traduzido de cada aba (namespace `adminStudio.entityTabs.*`). */
  readonly labelFor: (id: CourseDetailTabId) => string;
  /** Dica exibida nas abas de relação quando o item ainda não foi salvo. */
  readonly saveFirstHint: string;
}

/**
 * Monta as abas de detalhe do formulário de Curso: na edição as 6 abas ficam habilitadas
 * (`Dados`, `Pré-requisitos`, `Módulos`, `Materiais de Apoio`, `Listas de Exercícios`,
 * `Quizzes`); na criação só `Dados` fica ativa e as abas de relação ficam desabilitadas com a
 * dica de salvar o item.
 *
 * @param input Modo edição/criação, resolvedor de rótulos e dica de salvar primeiro.
 * @returns Lista de abas pronta para `EntityDetailTabs`.
 * @throws Nunca lança.
 * @example
 * courseDetailTabs({ editing: false, labelFor: (id) => t(`adminStudio.entityTabs.${id}`), saveFirstHint: hint });
 * // => [{ id: "data", label: "Dados" }, { id: "prerequisites", label: "Pré-requisitos", disabled: true, tooltip: hint }, …]
 */
export function courseDetailTabs(input: CourseDetailTabsInput): readonly EntityDetailTab[] {
  return COURSE_DETAIL_TAB_IDS.map((id) => {
    const locked = !input.editing && id !== "data";
    return {
      id,
      label: input.labelFor(id),
      ...(locked ? { disabled: true, tooltip: input.saveFirstHint } : {}),
    };
  });
}

/** Ids, na ordem exibida, das abas de detalhe da Aula (Estúdio IA v3, Fase E — `juliapontes#125`). */
export const LESSON_DETAIL_TAB_IDS = [
  "data",
  "prerequisites",
  "materials",
  "lists",
  "quizzes",
] as const;

/** Id estável de uma aba de detalhe da Aula. */
export type LessonDetailTabId = (typeof LESSON_DETAIL_TAB_IDS)[number];

/**
 * Guarda de tipo para ids de aba de detalhe da Aula (rejeita valores arbitrários do onChange).
 *
 * @param value Id recebido (ex.: do `SegmentedControl`).
 * @returns `true` quando `value` é um id conhecido de aba da Aula.
 * @throws Nunca lança.
 * @example
 * isLessonDetailTabId("prerequisites"); // => true
 * isLessonDetailTabId("lessons"); // => false
 */
export function isLessonDetailTabId(value: string): value is LessonDetailTabId {
  return (LESSON_DETAIL_TAB_IDS as readonly string[]).includes(value);
}

/** Entrada de `lessonDetailTabs`: modo edição/criação, rótulos traduzidos e dica de salvar. */
export interface LessonDetailTabsInput {
  /** `true` ao editar uma aula já salva (habilita as abas de relação). */
  readonly editing: boolean;
  /** Resolve o rótulo traduzido de cada aba (namespace `adminStudio.entityTabs.*`). */
  readonly labelFor: (id: LessonDetailTabId) => string;
  /** Dica exibida nas abas de relação quando o item ainda não foi salvo. */
  readonly saveFirstHint: string;
}

/**
 * Monta as abas de detalhe do formulário de Aula: na edição as 5 abas ficam habilitadas
 * (`Dados`, `Pré-requisitos`, `Materiais de Apoio`, `Listas de Exercícios`, `Quizzes`); na
 * criação só `Dados` fica ativa e as abas de relação ficam desabilitadas com a dica de salvar.
 *
 * @param input Modo edição/criação, resolvedor de rótulos e dica de salvar primeiro.
 * @returns Lista de abas pronta para `EntityDetailTabs`.
 * @throws Nunca lança.
 * @example
 * lessonDetailTabs({ editing: false, labelFor: (id) => t(`adminStudio.entityTabs.${id}`), saveFirstHint: hint });
 * // => [{ id: "data", label: "Dados" }, { id: "prerequisites", label: "Pré-requisitos", disabled: true, tooltip: hint }, …]
 */
export function lessonDetailTabs(input: LessonDetailTabsInput): readonly EntityDetailTab[] {
  return LESSON_DETAIL_TAB_IDS.map((id) => {
    const locked = !input.editing && id !== "data";
    return {
      id,
      label: input.labelFor(id),
      ...(locked ? { disabled: true, tooltip: input.saveFirstHint } : {}),
    };
  });
}

/**
 * Título exibido para a Aula no locale atual, com fallbacks `locale → outro idioma → prefixo do id`.
 *
 * @param lesson Aula alvo (títulos PT/IT e id).
 * @param locale Idioma da interface (`pt` | `it`).
 * @returns Título traduzido ou, sem tradução, os 8 primeiros caracteres do id.
 * @throws Nunca lança.
 * @example
 * lessonTitle({ id: "0195…", titlePt: "Aula 1", titleIt: "Lezione 1" }, "it"); // => "Lezione 1"
 */
export function lessonTitle(
  lesson: Pick<AdminLibraryLessonRecord, "id" | "titlePt" | "titleIt">,
  locale: SupportedLocale,
): string {
  const primary = (locale === "it" ? lesson.titleIt : lesson.titlePt).trim();
  const fallback = (locale === "it" ? lesson.titlePt : lesson.titleIt).trim();
  const title = primary || fallback;
  return title.length > 0 ? title : lesson.id.slice(0, 8);
}

/**
 * Resolve o id canônico da entidade `COURSE` usada pelas abas de relação (pré-requisitos,
 * módulos, materiais, listas e quizzes) a partir do produto do catálogo: prefere a linha
 * própria em `courses` (`courseId`) e cai no `sellableId` quando o produto é uma casca
 * comercial que aponta para um curso existente (`sellableType = "COURSE"`).
 *
 * @param product Produto/curso selecionado no catálogo (`null` ao criar).
 * @returns Id do curso (`courses.id`) ou `null` quando o produto não tem entidade de curso.
 * @throws Nunca lança.
 * @example
 * courseEntityIdForProduct({ ...product, courseId: "0195…" }); // => "0195…"
 * courseEntityIdForProduct({ ...product, courseId: null, sellableType: "COURSE", sellableId: "0196…" }); // => "0196…"
 */
export function courseEntityIdForProduct(product: AdminProductCourseSummary | null): string | null {
  if (!product) return null;
  if (product.courseId) return product.courseId;
  if (product.sellableType === "COURSE" && product.sellableId) return product.sellableId;
  return null;
}
