import { z } from "zod";
import { freeAreaUntilSchema } from "@/domain/content/free-area-contract";
import { cefrLevelSchema, questionDifficultySchema, taxonomySlugSchema } from "@/domain/taxonomy/contracts";

export const bankQuestionTypeSchema = z.enum([
  "MULTIPLE_CHOICE",
  "TRUE_FALSE",
  "ESSAY",
  "FILL_BLANK",
]);

export const assessmentKindSchema = z.enum(["QUIZ", "EXERCISE_LIST"]);

/**
 * Query string de `GET /api/admin/questions`: valida os filtros contra os enums reais do
 * domínio (nenhum cast de string de query sem Zod) e converte `includeDeleted` (`"1"` → `true`).
 *
 * @example
 * listQuestionsQuerySchema.parse({ cefrLevel: "B2", includeDeleted: "1" });
 * // { cefrLevel: "B2", includeDeleted: true }
 */
export const listQuestionsQuerySchema = z
  .object({
    disciplineId: z.string().uuid().optional(),
    cefrLevel: cefrLevelSchema.optional(),
    difficulty: questionDifficultySchema.optional(),
    questionType: bankQuestionTypeSchema.optional(),
    includeDeleted: z
      .enum(["0", "1"])
      .default("0")
      .transform((value) => value === "1"),
  })
  .strict();

export type ListQuestionsQueryInput = z.infer<typeof listQuestionsQuerySchema>;
export const assessmentSelectionModeSchema = z.enum([
  "MANUAL",
  "RANDOM_FIXED",
  "RANDOM_PER_ATTEMPT",
]);

const questionOptionSchema = z
  .object({
    key: z.string().trim().min(1).max(16),
    labelPt: z.string().trim().max(400).optional(),
    labelIt: z.string().trim().max(400).optional(),
  })
  .strict()
  .refine((o) => Boolean(o.labelPt?.trim() || o.labelIt?.trim()), {
    message: "Cada opção precisa de texto em Português ou Italiano.",
  });

export const questionMediaInputSchema = z
  .object({
    mediaKind: z.enum(["AUDIO", "IMAGE", "VIDEO"]),
    mediaAssetId: z.string().uuid().optional().nullable(),
    videoProvider: z.enum(["YOUTUBE", "BUNNY_STREAM", "CLOUDFLARE_STREAM"]).optional().nullable(),
    videoExternalId: z.string().trim().max(120).optional().nullable(),
    captionPt: z.string().trim().max(240).optional().nullable(),
    captionIt: z.string().trim().max(240).optional().nullable(),
    position: z.coerce.number().int().min(1).max(20).default(1),
  })
  .strict()
  .refine(
    (m) => Boolean(m.mediaAssetId || (m.mediaKind === "VIDEO" && m.videoExternalId?.trim())),
    { message: "Vincule um arquivo da biblioteca ou ID de vídeo." },
  );

export const upsertQuestionSchema = z
  .object({
    id: z.string().uuid().optional(),
    disciplineId: z.string().uuid().optional().nullable(),
    questionType: bankQuestionTypeSchema,
    cefrLevel: cefrLevelSchema.default("A1"),
    difficulty: questionDifficultySchema.default("MEDIUM"),
    promptPt: z.string().trim().max(2000).optional().nullable(),
    promptIt: z.string().trim().max(2000).optional().nullable(),
    options: z.array(questionOptionSchema).max(26).default([]),
    correctAnswer: z.string().trim().max(400).optional().nullable(),
    explanationPt: z.string().trim().max(2000).optional().nullable(),
    explanationIt: z.string().trim().max(2000).optional().nullable(),
    isActive: z.boolean().default(true),
    media: z.array(questionMediaInputSchema).max(6).default([]),
    categoryIds: z.array(z.string().uuid()).max(20).default([]),
    tagIds: z.array(z.string().uuid()).max(30).default([]),
    disciplineIds: z.array(z.string().uuid()).max(30).default([]),
  })
  .strict()
  .superRefine((q, ctx) => {
    if (!q.promptPt?.trim() && !q.promptIt?.trim()) {
      ctx.addIssue({
        code: "custom",
        path: ["promptPt"],
        message: "Informe o enunciado em Português ou Italiano.",
      });
    }
    if (q.questionType === "MULTIPLE_CHOICE") {
      if (q.options.length < 2) {
        ctx.addIssue({
          code: "custom",
          path: ["options"],
          message: "Múltipla escolha exige pelo menos 2 opções.",
        });
      }
      if (!q.correctAnswer?.trim() || !q.options.some((o) => o.key === q.correctAnswer?.trim())) {
        ctx.addIssue({
          code: "custom",
          path: ["correctAnswer"],
          message: "Selecione uma opção correta válida.",
        });
      }
    } else if (q.questionType === "TRUE_FALSE") {
      if (q.correctAnswer !== "TRUE" && q.correctAnswer !== "FALSE") {
        ctx.addIssue({
          code: "custom",
          path: ["correctAnswer"],
          message: "Informe Verdadeiro (TRUE) ou Falso (FALSE).",
        });
      }
    } else if (q.questionType === "FILL_BLANK") {
      if (!q.correctAnswer?.trim()) {
        ctx.addIssue({
          code: "custom",
          path: ["correctAnswer"],
          message: "Informe a resposta esperada para a lacuna.",
        });
      }
    }
  });

export const randomRuleSchema = z
  .object({
    disciplineId: z.string().uuid().optional().nullable(),
    cefrLevels: z.array(cefrLevelSchema).max(6).default([]),
    difficulties: z.array(questionDifficultySchema).max(3).default([]),
    questionTypes: z.array(bankQuestionTypeSchema).max(4).default([]),
    categoryIds: z.array(z.string().uuid()).max(20).default([]),
    tagIds: z.array(z.string().uuid()).max(30).default([]),
    questionCount: z.coerce.number().int().min(1).max(100).default(5),
  })
  .strict();

export const drawQuestionsSchema = z
  .object({
    rules: z.array(randomRuleSchema).min(1).max(12),
    excludeQuestionIds: z.array(z.string().uuid()).max(200).default([]),
  })
  .strict();

export const upsertAssessmentSchema = z
  .object({
    id: z.string().uuid().optional(),
    kind: assessmentKindSchema,
    selectionMode: assessmentSelectionModeSchema.default("MANUAL"),
    disciplineId: z.string().uuid().optional().nullable(),
    cefrLevel: cefrLevelSchema.optional().nullable(),
    difficulty: questionDifficultySchema.optional().nullable(),
    slug: taxonomySlugSchema.optional(),
    titlePt: z.string().trim().max(180).optional().nullable(),
    titleIt: z.string().trim().max(180).optional().nullable(),
    descriptionPt: z.string().trim().max(1000).optional().nullable(),
    descriptionIt: z.string().trim().max(1000).optional().nullable(),
    passingScorePct: z.coerce.number().int().min(0).max(100).default(70),
    showModelAnswerImmediately: z.boolean().default(true),
    isFreeArea: z.boolean().default(false),
    /** Validade da Área Gratuita (`YYYY-MM-DD`, inclusiva) — Fase G, `#127`. */
    freeAreaUntil: freeAreaUntilSchema,
    freeAccessGate: z.enum(["PUBLIC", "FREE_ACCOUNT"]).default("PUBLIC"),
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).default("PUBLISHED"),
    categoryIds: z.array(z.string().uuid()).max(20).default([]),
    tagIds: z.array(z.string().uuid()).max(30).default([]),
    disciplineIds: z.array(z.string().uuid()).max(30).default([]),
    items: z
      .array(
        z
          .object({
            questionId: z.string().uuid(),
            position: z.coerce.number().int().min(1).max(200).default(1),
            points: z.coerce.number().int().min(1).max(100).default(1),
          })
          .strict(),
      )
      .max(200)
      .default([]),
    randomRules: z.array(randomRuleSchema).max(12).default([]),
  })
  .strict()
  .refine((a) => Boolean(a.titlePt?.trim() || a.titleIt?.trim()), {
    message: "Informe o título em Português ou Italiano.",
  });

export const startAssessmentSchema = z
  .object({
    courseId: z.string().uuid().optional().nullable(),
  })
  .strict();

export const submitAssessmentSchema = z
  .object({
    attemptId: z.string().uuid().optional().nullable(),
    courseId: z.string().uuid().optional().nullable(),
    questionIds: z.array(z.string().uuid()).max(200).optional(),
    answers: z.record(z.string(), z.string().max(4000)),
  })
  .strict();

export const gradeEssayAnswerSchema = z
  .object({
    grade: z.string().trim().max(40).optional().nullable(),
    teacherFeedbackText: z.string().trim().min(2).max(2000),
  })
  .strict();

export type UpsertQuestionInput = z.infer<typeof upsertQuestionSchema>;
export type RandomRuleInput = z.infer<typeof randomRuleSchema>;
export type UpsertAssessmentInput = z.infer<typeof upsertAssessmentSchema>;
export type SubmitAssessmentInput = z.infer<typeof submitAssessmentSchema>;
