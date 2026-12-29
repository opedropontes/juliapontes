"use client";

import { CoursesSubmissionsPanel } from "./CoursesSubmissionsPanel";
import type { AdminSubmissionQueueItem } from "@/domain/admin/types";
import type { AdminEssayQueueItem } from "@/domain/assessments/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { useState } from "react";

export interface CoursesSubmissionsClientProps {
  readonly locale: SupportedLocale;
  readonly initialSubmissions: readonly AdminSubmissionQueueItem[];
  readonly initialEssays: readonly AdminEssayQueueItem[];
}

/**
 * Cliente de `/admin/ensino/correcoes`: mantém as filas de entregas e redações para correção
 * ao redor do `CoursesSubmissionsPanel`.
 *
 * @param props Filas iniciais pré-carregadas no servidor e locale.
 * @returns `CoursesSubmissionsPanel` com estado local.
 * @throws Nunca lança — erros de API viram toasts no painel filho.
 * @example
 * <CoursesSubmissionsClient locale="pt" initialSubmissions={subs} initialEssays={essays} />
 */
export function CoursesSubmissionsClient({
  locale,
  initialSubmissions,
  initialEssays,
}: CoursesSubmissionsClientProps) {
  const [submissions, setSubmissions] =
    useState<readonly AdminSubmissionQueueItem[]>(initialSubmissions);
  const [essays, setEssays] = useState<readonly AdminEssayQueueItem[]>(initialEssays);

  return (
    <CoursesSubmissionsPanel
      locale={locale}
      submissions={submissions}
      setSubmissions={setSubmissions}
      essays={essays}
      setEssays={setEssays}
    />
  );
}
