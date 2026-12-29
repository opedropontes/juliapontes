"use client";

import { CoursesCommentsPanel } from "./CoursesCommentsPanel";
import type { AdminCommentModerationItem } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { useState } from "react";

export interface CoursesCommentsClientProps {
  readonly locale: SupportedLocale;
  readonly initialComments: readonly AdminCommentModerationItem[];
}

/**
 * Cliente de `/admin/ensino/comentarios`: mantém a fila de moderação de dúvidas das aulas
 * ao redor do `CoursesCommentsPanel`.
 *
 * @param props Comentários pré-carregados no servidor e locale.
 * @returns `CoursesCommentsPanel` com estado local.
 * @throws Nunca lança — erros de API viram toasts no painel filho.
 * @example
 * <CoursesCommentsClient locale="pt" initialComments={comments} />
 */
export function CoursesCommentsClient({ locale, initialComments }: CoursesCommentsClientProps) {
  const [comments, setComments] =
    useState<readonly AdminCommentModerationItem[]>(initialComments);

  return (
    <CoursesCommentsPanel locale={locale} comments={comments} setComments={setComments} />
  );
}
