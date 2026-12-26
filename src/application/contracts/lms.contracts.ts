import { z } from "zod";

/**
 * Contrato Schema-First para atualização de progresso de aula.
 */
export const updateLessonProgressSchema = z
  .object({
    completed: z.boolean(),
    lastPositionSeconds: z.coerce.number().int().min(0).max(86_400).default(0),
  })
  .strict();

/**
 * Contrato Schema-First para publicação de dúvida/comentário em aula (texto plano).
 */
export const createLessonCommentSchema = z
  .object({
    body: z.string().trim().min(2).max(2000),
    parentCommentId: z.string().uuid().optional().nullable(),
  })
  .strict();

/**
 * Contrato Schema-First para submissão de quiz interativo.
 * `.strict()` impede que o cliente tente enviar `scorePct` ou `passed`.
 */
export const submitQuizAttemptSchema = z
  .object({
    answers: z.record(z.string().uuid(), z.string().trim().max(300)),
  })
  .strict();

/**
 * Contrato Schema-First para correção de tarefa pela professora (`ADMIN`/`EDITOR`).
 */
export const gradeAssignmentSubmissionSchema = z
  .object({
    status: z.enum(["GRADED", "RESUBMISSION_REQUESTED"]),
    teacherFeedbackText: z.string().trim().min(3).max(4000),
    grade: z.string().trim().max(32).optional().nullable(),
  })
  .strict();

export type UpdateLessonProgressInput = Readonly<z.infer<typeof updateLessonProgressSchema>>;
export type CreateLessonCommentInput = Readonly<z.infer<typeof createLessonCommentSchema>>;
export type SubmitQuizAttemptInput = Readonly<z.infer<typeof submitQuizAttemptSchema>>;
export type GradeAssignmentSubmissionInput = Readonly<
  z.infer<typeof gradeAssignmentSubmissionSchema>
>;
