import type { AdminSellableOption } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import {
  MIN_FORMATION_COURSES,
  type FormationRecord,
  type TeachingContentStatus,
} from "@/domain/teaching/types";
import {
  freeAreaFormFieldsFrom,
  freeAreaUpsertFields,
} from "@/components/admin/ui/free-area-fields";
import type { EntityDetailTab } from "./EntityDetailTabs";

/**
 * Formação serializável usada pelo painel `/admin/ensino/formacoes` (Estúdio IA v2, Fase 6b — `juliapontes#117`):
 * os campos de data (`Date` no domínio, ISO no JSON da API) ficam de fora para o mesmo tipo
 * valer tanto no Server Component quanto nas respostas de `GET/POST/PATCH /api/admin/formations`.
 *
 * @example
 * const record: FormationPanelRecord = { id, slug: "formacao-a1", status: "DRAFT", position: 0, translations: {}, courses: [] };
 */
export type FormationPanelRecord = Pick<
  FormationRecord,
  "id" | "slug" | "status" | "position" | "translations" | "courses" | "isFreeArea" | "freeAreaUntil"
>;

/**
 * Valores crus (strings dos inputs) do formulário de criação/edição de Formação.
 *
 * @example
 * const values: FormationFormValues = { ...EMPTY_FORMATION_FORM, slug: "formacao-a1" };
 */
export interface FormationFormValues {
  readonly slug: string;
  readonly position: string;
  readonly titlePt: string;
  readonly summaryPt: string;
  readonly descriptionPt: string;
  readonly titleIt: string;
  readonly summaryIt: string;
  readonly descriptionIt: string;
  readonly isFreeArea: boolean;
  readonly freeAreaUntil: string;
}

/**
 * Erros de validação do formulário de Formação: campo → chave i18n (namespace `adminStudio.formations.validation`).
 *
 * @example
 * const errors: FormationFormErrors = { slug: "adminStudio.formations.validation.slug" };
 */
export type FormationFormErrors = Partial<
  Record<"slug" | "position" | "translations" | "pt" | "it", string>
>;

/** Tradução PT/IT pronta para o contrato `upsertFormationSchema`. */
export interface FormationTranslationPayload {
  readonly title: string;
  readonly summary: string;
  readonly description: string;
}

/**
 * Corpo de `POST /api/admin/formations` (com `id` atualiza; sem `id` cria em `DRAFT`).
 *
 * @example
 * const payload: FormationUpsertPayload = { slug: "formacao-a1", position: 0, pt: { title: "Formação A1", summary: "Do zero ao A1.", description: "" } };
 */
export interface FormationUpsertPayload {
  readonly id?: string;
  readonly slug: string;
  readonly position: number;
  readonly pt?: FormationTranslationPayload;
  readonly it?: FormationTranslationPayload;
  readonly isFreeArea: boolean;
  readonly freeAreaUntil: string | null;
}

/** Resultado da validação do formulário: payload pronto ou mapa de erros por campo. */
export type FormationPayloadResult =
  | { readonly ok: true; readonly payload: FormationUpsertPayload }
  | { readonly ok: false; readonly errors: FormationFormErrors };

/** Valores iniciais de uma nova Formação (todos os campos vazios, posição `0`). */
export const EMPTY_FORMATION_FORM: FormationFormValues = Object.freeze({
  slug: "",
  position: "0",
  titlePt: "",
  summaryPt: "",
  descriptionPt: "",
  titleIt: "",
  summaryIt: "",
  descriptionIt: "",
  isFreeArea: false,
  freeAreaUntil: "",
});

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const SLUG_ERROR = "adminStudio.formations.validation.slug";
const POSITION_ERROR = "adminStudio.formations.validation.position";
const TRANSLATION_ERROR = "adminStudio.formations.validation.translation";
const TRANSLATIONS_REQUIRED_ERROR = "adminStudio.formations.validation.translationsRequired";

/**
 * Extrai os valores do formulário a partir de uma Formação existente (ou zera para criação).
 *
 * @param formation Formação em edição ou `null` para abrir o formulário de criação.
 * @returns Valores prontos para os inputs (`position` como string; traduções ausentes viram `""`).
 * @throws Nunca lança.
 * @example
 * const values = formationFormValuesFrom(null); // => EMPTY_FORMATION_FORM
 */
export function formationFormValuesFrom(
  formation: FormationPanelRecord | null,
): FormationFormValues {
  if (!formation) return EMPTY_FORMATION_FORM;
  const pt = formation.translations.pt;
  const it = formation.translations.it;
  return {
    slug: formation.slug,
    position: String(formation.position),
    titlePt: pt?.title ?? "",
    summaryPt: pt?.summary ?? "",
    descriptionPt: pt?.description ?? "",
    titleIt: it?.title ?? "",
    summaryIt: it?.summary ?? "",
    descriptionIt: it?.description ?? "",
    ...freeAreaFormFieldsFrom(formation),
  };
}

/**
 * Monta bloco de tradução a partir dos inputs crus, espelhando `formationTranslationSchema`
 * (título 2–180, resumo 4–600, descrição ≤ 8000). Campos todos vazios → bloco omitido.
 *
 * @param title Título digitado.
 * @param summary Resumo digitado.
 * @param description Descrição digitada.
 * @returns `{ block }` válido, `{ error }` quando parcial/inválido ou `{}` quando em branco.
 * @throws Nunca lança.
 * @example
 * buildTranslationBlock("Formação A1", "Do zero ao A1.", ""); // => { block: { title: "Formação A1", summary: "Do zero ao A1.", description: "" } }
 */
function buildTranslationBlock(
  title: string,
  summary: string,
  description: string,
): { readonly block?: FormationTranslationPayload; readonly error?: string } {
  const t = title.trim();
  const s = summary.trim();
  const d = description.trim();
  if (!t && !s && !d) return {};
  if (t.length < 2 || t.length > 180 || s.length < 4 || s.length > 600 || d.length > 8000) {
    return { error: TRANSLATION_ERROR };
  }
  return { block: { title: t, summary: s, description: d } };
}

/**
 * Valida os valores do formulário e monta o corpo de `POST /api/admin/formations`.
 *
 * Replica no cliente as regras de `upsertFormationSchema` (slug `a-z0-9-`, posição 0–999,
 * pelo menos uma tradução PT/IT completa) para dar retorno imediato antes da API — o
 * servidor continua sendo a validação autoritativa.
 *
 * @param input `id` da formação em edição (`null` ao criar) e valores crus do formulário.
 * @returns `{ ok: true, payload }` ou `{ ok: false, errors }` com chaves i18n por campo.
 * @throws Nunca lança.
 * @example
 * const res = buildFormationUpsertPayload({ id: null, values: { ...EMPTY_FORMATION_FORM, slug: "formacao-a1", titlePt: "Formação A1", summaryPt: "Do zero ao A1." } });
 * if (res.ok) await fetch("/api/admin/formations", { method: "POST", body: JSON.stringify(res.payload) });
 */
export function buildFormationUpsertPayload(input: {
  readonly id: string | null;
  readonly values: FormationFormValues;
}): FormationPayloadResult {
  const { values } = input;
  const errors: FormationFormErrors = {};

  const slug = values.slug.trim();
  if (slug.length < 2 || slug.length > 96 || !SLUG_PATTERN.test(slug)) errors.slug = SLUG_ERROR;

  const rawPosition = values.position.trim();
  const position = rawPosition === "" ? 0 : Number(rawPosition);
  if (!Number.isInteger(position) || position < 0 || position > 999) errors.position = POSITION_ERROR;

  const pt = buildTranslationBlock(values.titlePt, values.summaryPt, values.descriptionPt);
  const it = buildTranslationBlock(values.titleIt, values.summaryIt, values.descriptionIt);
  if (pt.error) errors.pt = pt.error;
  if (it.error) errors.it = it.error;
  if (!pt.block && !it.block && !errors.pt && !errors.it) {
    errors.translations = TRANSLATIONS_REQUIRED_ERROR;
  }

  if (Object.keys(errors).length > 0 || (pt.block === undefined && it.block === undefined)) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    payload: {
      ...(input.id ? { id: input.id } : {}),
      slug,
      position,
      ...(pt.block ? { pt: pt.block } : {}),
      ...(it.block ? { it: it.block } : {}),
      ...freeAreaUpsertFields({
        isFreeArea: values.isFreeArea,
        freeAreaUntil: values.freeAreaUntil,
      }),
    },
  };
}

/**
 * Título exibido para a Formação no locale atual, com fallbacks `locale → pt → it → slug`.
 *
 * @param formation Formação alvo.
 * @param locale Idioma da interface (`pt` | `it`).
 * @returns Título traduzido ou o slug quando não há tradução preenchida.
 * @throws Nunca lança.
 * @example
 * formationTitle({ ...formation, translations: {} }, "pt"); // => "formacao-a1"
 */
export function formationTitle(formation: FormationPanelRecord, locale: SupportedLocale): string {
  const translated =
    formation.translations[locale] ?? formation.translations.pt ?? formation.translations.it;
  const title = translated?.title.trim();
  return title && title.length > 0 ? title : formation.slug;
}

/**
 * Chave i18n do rótulo de status editorial da Formação (reutiliza as chaves do Estúdio).
 *
 * @param status Status editorial (`DRAFT` | `PUBLISHED` | `ARCHIVED`).
 * @returns Chave de mensagem em `adminStudio.status*`.
 * @throws Nunca lança.
 * @example
 * formationStatusLabelKey("PUBLISHED"); // => "adminStudio.statusPublished"
 */
export function formationStatusLabelKey(status: TeachingContentStatus): string {
  if (status === "PUBLISHED") return "adminStudio.statusPublished";
  if (status === "ARCHIVED") return "adminStudio.statusArchived";
  return "adminStudio.statusDraft";
}

/**
 * Classes do badge de status da Formação (tokens do Estúdio Administrativo).
 *
 * @param status Status editorial da Formação.
 * @returns Classes utilitárias Tailwind do badge.
 * @throws Nunca lança.
 * @example
 * formationStatusBadgeClasses("DRAFT"); // => "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]"
 */
export function formationStatusBadgeClasses(status: TeachingContentStatus): string {
  if (status === "PUBLISHED") return "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]";
  if (status === "DRAFT") return "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]";
  return "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]";
}

/**
 * Cursos do catálogo que ainda não estão vinculados à Formação (para o seletor "Adicionar curso").
 *
 * @param formation Formação alvo.
 * @param courses Catálogo completo de cursos (`listSellableOptions`).
 * @returns Cursos disponíveis preservando a ordem do catálogo.
 * @throws Nunca lança.
 * @example
 * availableCoursesForFormation(formationWithC1, courses); // => [{ id: "c-2", … }, …]
 */
export function availableCoursesForFormation(
  formation: FormationPanelRecord,
  courses: readonly AdminSellableOption[],
): readonly AdminSellableOption[] {
  const linked = new Set(formation.courses.map((course) => course.courseId));
  return courses.filter((option) => !linked.has(option.id));
}

/**
 * Ids dos cursos vinculados na ordem atual (`formation_courses.position`).
 *
 * @param formation Formação alvo.
 * @returns Lista de ids na ordem exibida.
 * @throws Nunca lança.
 * @example
 * formationCourseIds(formation); // => ["c-1", "c-2"]
 */
export function formationCourseIds(formation: FormationPanelRecord): readonly string[] {
  return formation.courses.map((course) => course.courseId);
}

/**
 * Calcula a nova ordem ao mover um curso uma posição para cima (`-1`) ou para baixo (`+1`).
 *
 * @param courseIds Ordem atual completa dos cursos vinculados.
 * @param index Índice do curso selecionado.
 * @param direction `-1` sobe, `+1` desce.
 * @returns Novo array com os dois vizinhos trocados, ou `null` quando o movimento é inválido/está no limite.
 * @throws Nunca lança.
 * @example
 * moveCourseOrder(["a", "b", "c"], 1, -1); // => ["b", "a", "c"]
 * moveCourseOrder(["a", "b"], 0, -1); // => null
 */
export function moveCourseOrder(
  courseIds: readonly string[],
  index: number,
  direction: -1 | 1,
): readonly string[] | null {
  const target = index + direction;
  if (index < 0 || index >= courseIds.length || target < 0 || target >= courseIds.length) {
    return null;
  }
  const next = [...courseIds];
  const current = next[index];
  const neighbor = next[target];
  if (current === undefined || neighbor === undefined) return null;
  next[index] = neighbor;
  next[target] = current;
  return next;
}

/**
 * Indica se a Formação ainda não tem cursos suficientes para ser publicada
 * (`FORMATION_MIN_COURSES`: mínimo de 2 cursos; `PUBLISHED` já está publicada).
 *
 * @param formation Formação alvo.
 * @returns `true` quando falta curso para atender à regra de publicação.
 * @throws Nunca lança.
 * @example
 * needsMoreCoursesToPublish({ ...formation, status: "DRAFT", courses: [] }); // => true
 */
export function needsMoreCoursesToPublish(formation: FormationPanelRecord): boolean {
  return formation.status !== "PUBLISHED" && formation.courses.length < MIN_FORMATION_COURSES;
}

/**
 * Rótulo de um curso no locale atual, com fallback PT/IT e por fim os 8 primeiros caracteres do id.
 *
 * @param option Opção de curso (`labelPt`/`labelIt`).
 * @param locale Idioma da interface.
 * @returns Rótulo legível do curso.
 * @throws Nunca lança.
 * @example
 * courseOptionLabel({ id: "0195…", labelPt: "Curso A1", labelIt: "Corso A1" }, "it"); // => "Corso A1"
 */
export function courseOptionLabel(option: AdminSellableOption, locale: SupportedLocale): string {
  const primary = locale === "it" ? option.labelIt : option.labelPt;
  const fallback = locale === "it" ? option.labelPt : option.labelIt;
  const label = primary.trim() || fallback.trim();
  return label.length > 0 ? label : option.id.slice(0, 8);
}

/** Ids, na ordem exibida, das abas de detalhe da Formação (Estúdio IA v3, Fase E — `juliapontes#125`). */
export const FORMATION_DETAIL_TAB_IDS = [
  "data",
  "prerequisites",
  "courses",
  "materials",
  "lists",
  "quizzes",
] as const;

/** Id estável de uma aba de detalhe da Formação. */
export type FormationDetailTabId = (typeof FORMATION_DETAIL_TAB_IDS)[number];

/**
 * Guarda de tipo para ids de aba de detalhe da Formação (rejeita valores arbritários do onChange).
 *
 * @param value Id recebido (ex.: do `SegmentedControl`).
 * @returns `true` quando `value` é um id conhecido de aba da Formação.
 * @throws Nunca lança.
 * @example
 * isFormationDetailTabId("courses"); // => true
 * isFormationDetailTabId("bogus"); // => false
 */
export function isFormationDetailTabId(value: string): value is FormationDetailTabId {
  return (FORMATION_DETAIL_TAB_IDS as readonly string[]).includes(value);
}

/** Entrada de `formationDetailTabs`: modo edição/criação, rótulos traduzidos e dica de salvar. */
export interface FormationDetailTabsInput {
  /** `true` ao editar uma formação existente (habilita todas as abas de relação). */
  readonly editing: boolean;
  /** Resolve o rótulo traduzido de cada aba (namespace `adminStudio.entityTabs.*`). */
  readonly labelFor: (id: FormationDetailTabId) => string;
  /** Dica exibida nas abas de relação quando o item ainda não foi salvo. */
  readonly saveFirstHint: string;
}

/**
 * Monta as abas de detalhe do formulário de Formação: na edição as 6 abas ficam habilitadas
 * (`Dados`, `Pré-requisitos`, `Cursos`, `Materiais de Apoio`, `Listas de Exercícios`, `Quizzes`);
 * na criação só `Dados` fica ativa e as abas de relação ficam desabilitadas com a dica de salvar.
 *
 * @param input Modo edição/criação, resolvedor de rótulos e dica de salvar primeiro.
 * @returns Lista de abas pronta para `EntityDetailTabs`.
 * @throws Nunca lança.
 * @example
 * formationDetailTabs({ editing: false, labelFor: (id) => t(`adminStudio.entityTabs.${id}`), saveFirstHint: hint });
 * // => [{ id: "data", label: "Dados" }, { id: "prerequisites", label: "Pré-requisitos", disabled: true, tooltip: hint }, …]
 */
export function formationDetailTabs(input: FormationDetailTabsInput): readonly EntityDetailTab[] {
  return FORMATION_DETAIL_TAB_IDS.map((id) => {
    const locked = !input.editing && id !== "data";
    return {
      id,
      label: input.labelFor(id),
      ...(locked ? { disabled: true, tooltip: input.saveFirstHint } : {}),
    };
  });
}
