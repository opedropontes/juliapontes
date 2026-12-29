"use client";

import { ExercisesListsPanel } from "./ExercisesListsPanel";
import type {
  AssessmentKind,
  AssessmentRecord,
  QuestionBankItemRecord,
} from "@/domain/assessments/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import { useState } from "react";

export interface ExercisesListsClientProps {
  readonly initialQuestions: readonly QuestionBankItemRecord[];
  readonly initialAssessments: readonly AssessmentRecord[];
  readonly initialTaxonomy: TaxonomySnapshot;
  /** Restringe a página a Listas de Exercício (`EXERCISE_LIST`) ou Quizzes (`QUIZ`). */
  readonly fixedKind: AssessmentKind;
}

/**
 * Cliente de `/admin/ensino/listas` e `/admin/ensino/quizzes`: mantém avaliações e taxonomia
 * ao redor do `ExercisesListsPanel` com o tipo fixado (as perguntas são somente leitura aqui).
 *
 * @param props Perguntas, avaliações, taxonomia e o tipo fixado da página.
 * @returns `ExercisesListsPanel` filtrado por tipo.
 * @throws Nunca lança — erros de API viram toasts no painel filho.
 * @example
 * <ExercisesListsClient initialQuestions={q} initialAssessments={a} initialTaxonomy={tax} fixedKind="QUIZ" />
 */
export function ExercisesListsClient({
  initialQuestions,
  initialAssessments,
  initialTaxonomy,
  fixedKind,
}: ExercisesListsClientProps) {
  const [assessments, setAssessments] = useState<readonly AssessmentRecord[]>(initialAssessments);
  const [taxonomy, setTaxonomy] = useState<TaxonomySnapshot>(initialTaxonomy);

  return (
    <ExercisesListsPanel
      fixedKind={fixedKind}
      questions={initialQuestions}
      assessments={assessments}
      setAssessments={setAssessments}
      taxonomy={taxonomy}
      setTaxonomy={setTaxonomy}
    />
  );
}
