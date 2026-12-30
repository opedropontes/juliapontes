"use client";

import { SegmentedControl, type SegmentedOption } from "@/components/admin/ui";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type {
  AssessmentKind,
  AssessmentRecord,
  QuestionBankItemRecord,
} from "@/domain/assessments/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import { ExercisesListsPanel } from "./ExercisesListsPanel";
import { assessmentKindHref } from "./assessment-kind";

export interface ExercisesListsClientProps {
  readonly initialQuestions: readonly QuestionBankItemRecord[];
  readonly initialAssessments: readonly AssessmentRecord[];
  readonly initialTaxonomy: TaxonomySnapshot;
  /** Tipo ativo da página (`QUIZ` ou `EXERCISE_LIST`), resolvido pelo Server Component em `?kind=`. */
  readonly fixedKind: AssessmentKind;
}

/**
 * Cliente da página única `/admin/ensino/quizzes?kind=` (Estúdio IA v3, Fase E8): mantém
 * avaliações e taxonomia ao redor de um `SegmentedControl` Quiz | Listas de Exercício que troca
 * `?kind=` via `router.replace`; a listagem e o formulário ficam fixados no tipo ativo.
 *
 * @param props Perguntas (leitura), avaliações, taxonomia e o tipo inicial vindo de `?kind=`.
 * @returns Toggle de tipo + `ExercisesListsPanel` filtrado pelo tipo ativo.
 * @throws Nunca lança — erros de API viram toasts no painel filho.
 * @example
 * <ExercisesListsClient initialQuestions={q} initialAssessments={a} initialTaxonomy={tax} fixedKind="QUIZ" />
 */
export function ExercisesListsClient(props: ExercisesListsClientProps) {
  // `key` remonta a visão quando o servidor muda `?kind=` (voltar/avançar no histórico),
  // mantendo o tipo local em sincronia sem efeito de sincronização.
  return <ExercisesListsView key={props.fixedKind} {...props} />;
}

/**
 * Visão interna com o estado local do tipo ativo, das avaliações e da taxonomia
 * (remontada quando `fixedKind` muda no servidor).
 */
function ExercisesListsView({
  initialQuestions,
  initialAssessments,
  initialTaxonomy,
  fixedKind,
}: ExercisesListsClientProps) {
  const tStudio = useTranslations("adminStudio");
  const tEx = useTranslations("adminStudio.exercises");
  const router = useRouter();
  const [kind, setKind] = useState<AssessmentKind>(fixedKind);
  const [assessments, setAssessments] = useState<readonly AssessmentRecord[]>(initialAssessments);
  const [taxonomy, setTaxonomy] = useState<TaxonomySnapshot>(initialTaxonomy);

  const options: readonly SegmentedOption<AssessmentKind>[] = [
    { value: "QUIZ", label: tStudio("navQuizzes") },
    { value: "EXERCISE_LIST", label: tStudio("navExerciseLists") },
  ];

  function handleKindChange(next: AssessmentKind) {
    if (next === kind) return;
    setKind(next);
    router.replace(assessmentKindHref(next));
  }

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        label={tEx("kindToggleAriaLabel")}
        options={options}
        value={kind}
        onChange={handleKindChange}
      />
      <ExercisesListsPanel
        key={kind}
        fixedKind={kind}
        questions={initialQuestions}
        assessments={assessments}
        setAssessments={setAssessments}
        taxonomy={taxonomy}
        setTaxonomy={setTaxonomy}
      />
    </div>
  );
}
