"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { SegmentedControl } from "@/components/admin/ui";
import type { AssessmentRecord, QuestionBankItemRecord } from "@/domain/assessments/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import { ExercisesBankPanel } from "./exercises/ExercisesBankPanel";
import { ExercisesListsPanel } from "./exercises/ExercisesListsPanel";

export interface AdminExercisesClientProps {
  readonly initialQuestions: readonly QuestionBankItemRecord[];
  readonly initialAssessments: readonly AssessmentRecord[];
  readonly initialTaxonomy: TaxonomySnapshot;
}

/**
 * Estúdio de Exercícios (`/admin/exercicios`): orquestrador das abas "Banco de Perguntas"
 * e "Listas & Quizzes" (DT-07).
 *
 * Mantém no nível superior as listas que precisam persistir ao alternar de aba
 * (perguntas, avaliações e o snapshot de taxonomia, compartilhado pelos pickers inline)
 * e delega cada aba ao seu painel: `ExercisesBankPanel` e `ExercisesListsPanel`.
 *
 * @param props Dados iniciais carregados pelo Server Component (perguntas, avaliações e taxonomia).
 * @returns Seletor de abas + o painel da aba ativa.
 * @throws Nunca lança.
 * @example
 * <AdminExercisesClient initialQuestions={q} initialAssessments={a} initialTaxonomy={tax} />
 */
export function AdminExercisesClient({
  initialQuestions,
  initialAssessments,
  initialTaxonomy,
}: AdminExercisesClientProps) {
  const tEx = useTranslations("adminStudio.exercises");
  const [tab, setTab] = useState<"bank" | "lists">("bank");
  const [questions, setQuestions] = useState<readonly QuestionBankItemRecord[]>(initialQuestions);
  const [assessments, setAssessments] = useState<readonly AssessmentRecord[]>(initialAssessments);
  const [taxonomy, setTaxonomy] = useState<TaxonomySnapshot>(initialTaxonomy);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label={tEx("title")}
          value={tab}
          onChange={setTab}
          options={[
            { value: "bank", label: tEx("tabBank"), badge: questions.length },
            { value: "lists", label: tEx("tabLists"), badge: assessments.length },
          ]}
        />
      </div>

      {tab === "bank" ? (
        <ExercisesBankPanel
          questions={questions}
          setQuestions={setQuestions}
          taxonomy={taxonomy}
          setTaxonomy={setTaxonomy}
        />
      ) : null}

      {tab === "lists" ? (
        <ExercisesListsPanel
          questions={questions}
          assessments={assessments}
          setAssessments={setAssessments}
          taxonomy={taxonomy}
          setTaxonomy={setTaxonomy}
        />
      ) : null}
    </div>
  );
}
