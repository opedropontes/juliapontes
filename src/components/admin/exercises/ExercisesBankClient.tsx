"use client";

import { ExercisesBankPanel } from "./ExercisesBankPanel";
import type { QuestionBankItemRecord } from "@/domain/assessments/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import { useState } from "react";

export interface ExercisesBankClientProps {
  readonly initialQuestions: readonly QuestionBankItemRecord[];
  readonly initialTaxonomy: TaxonomySnapshot;
}

/**
 * Cliente de `/admin/ensino/perguntas`: mantém o banco de perguntas e a taxonomia inline
 * ao redor do `ExercisesBankPanel`.
 *
 * @param props Perguntas e snapshot de taxonomia pré-carregados no servidor.
 * @returns `ExercisesBankPanel` com estado local.
 * @throws Nunca lança — erros de API viram toasts no painel filho.
 * @example
 * <ExercisesBankClient initialQuestions={q} initialTaxonomy={tax} />
 */
export function ExercisesBankClient({
  initialQuestions,
  initialTaxonomy,
}: ExercisesBankClientProps) {
  const [questions, setQuestions] =
    useState<readonly QuestionBankItemRecord[]>(initialQuestions);
  const [taxonomy, setTaxonomy] = useState<TaxonomySnapshot>(initialTaxonomy);

  return (
    <ExercisesBankPanel
      questions={questions}
      setQuestions={setQuestions}
      taxonomy={taxonomy}
      setTaxonomy={setTaxonomy}
    />
  );
}
