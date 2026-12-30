import type { AssessmentKind } from "@/domain/assessments/types";

/**
 * Tipos de avaliação da página única Quiz / Lista (`/admin/ensino/quizzes?kind=`), na ordem
 * exibida pelo toggle (Estúdio IA v3, Fase E — `juliapontes#125`).
 */
export const ASSESSMENT_KIND_IDS = ["QUIZ", "EXERCISE_LIST"] as const satisfies readonly AssessmentKind[];

/** Tipo padrão quando `?kind=` está ausente, repetido ou inválido. */
export const DEFAULT_ASSESSMENT_KIND: AssessmentKind = "QUIZ";

/**
 * Guarda de tipo para valores de `?kind=` (rejeita qualquer string fora de QUIZ/EXERCISE_LIST).
 *
 * @param value Valor bruto recebido do `searchParams` ou do `SegmentedControl`.
 * @returns `true` quando `value` é um tipo de avaliação conhecido.
 * @throws Nunca lança.
 * @example
 * isAssessmentKind("QUIZ"); // => true
 * isAssessmentKind("LIST"); // => false
 */
export function isAssessmentKind(value: string): value is AssessmentKind {
  return (ASSESSMENT_KIND_IDS as readonly string[]).includes(value);
}

/**
 * Resolve o `searchParams.kind` do servidor para um tipo válido, com fallback para `QUIZ`
 * quando ausente, repetido (`string[]`) ou desconhecido.
 *
 * @param raw Valor bruto de `searchParams.kind`.
 * @returns O tipo de avaliação a exibir na página.
 * @throws Nunca lança.
 * @example
 * resolveAssessmentKind("EXERCISE_LIST"); // => "EXERCISE_LIST"
 * resolveAssessmentKind(["EXERCISE_LIST", "QUIZ"]); // => "QUIZ"
 */
export function resolveAssessmentKind(raw: string | string[] | undefined | null): AssessmentKind {
  return typeof raw === "string" && isAssessmentKind(raw) ? raw : DEFAULT_ASSESSMENT_KIND;
}

/**
 * Href canônico do tipo (sem locale) para o `router.replace` do client.
 *
 * @param kind Tipo de avaliação ativo.
 * @returns Caminho da página única de avaliações com `?kind=<tipo>`.
 * @throws Nunca lança.
 * @example
 * assessmentKindHref("EXERCISE_LIST"); // => "/admin/ensino/quizzes?kind=EXERCISE_LIST"
 */
export function assessmentKindHref(kind: AssessmentKind): string {
  return `/admin/ensino/quizzes?kind=${kind}`;
}
