import { z } from "zod";
import { taxonomySlugSchema } from "@/domain/taxonomy/contracts";

/**
 * Contratos Schema-First do Ensino — relações reutilizáveis (Estúdio IA v2, M2, `juliapontes#115`):
 * Formações, Módulos standalone, `content_links` e pré-requisitos. Todos `.strict()`.
 */

/** Enum `teaching_entity_type` (entidades que participam de pré-requisitos). */
export const teachingEntityTypeSchema = z.enum([
  "SUPPORT_MATERIAL",
  "LESSON",
  "QUESTION",
  "ASSESSMENT",
  "MODULE",
  "COURSE",
  "FORMATION",
]);

/** Enum `content_link_parent` (entidades-pai de `content_links`). */
export const contentLinkParentTypeSchema = z.enum(["LESSON", "MODULE", "COURSE", "FORMATION"]);

/** Enum `content_link_child` (entidades-filho de `content_links`). */
export const contentLinkChildTypeSchema = z.enum(["SUPPORT_MATERIAL", "ASSESSMENT"]);

/** Enum `content_status` aplicado a Formações e Módulos. */
export const teachingContentStatusSchema = z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]);

const formationTranslationSchema = z
  .object({
    title: z.string().trim().min(2).max(180),
    summary: z.string().trim().min(4).max(600),
    description: z.string().trim().max(8000).default(""),
  })
  .strict();

/**
 * Criação/edição de Formação (`POST /api/admin/formations` — com `id` atualiza). O status
 * inicial é sempre `DRAFT`: publicar é ação própria (`PATCH [formationId]` → `action: "publish"`).
 *
 * @example
 * upsertFormationSchema.parse({ slug: "formacao-a1", pt: { title: "Formação A1", summary: "Do zero ao A1." } });
 */
export const upsertFormationSchema = z
  .object({
    id: z.string().uuid().optional(),
    slug: taxonomySlugSchema,
    position: z.coerce.number().int().min(0).max(999).default(0),
    pt: formationTranslationSchema.optional(),
    it: formationTranslationSchema.optional(),
  })
  .strict()
  .refine((data) => Boolean(data.pt || data.it), {
    message: "Informe pelo menos a versão em Português ou Italiano.",
  });

/**
 * Ações de `PATCH /api/admin/formations/[formationId]`: publicar (≥ 2 cursos), vincular,
 * desvincular e reordenar cursos da Formação.
 *
 * @example
 * formationActionSchema.parse({ action: "add_course", courseId: "0195…", position: 1 });
 */
export const formationActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("publish") }).strict(),
  z
    .object({
      action: z.literal("add_course"),
      courseId: z.string().uuid(),
      position: z.coerce.number().int().min(1).max(200).optional(),
    })
    .strict(),
  z.object({ action: z.literal("remove_course"), courseId: z.string().uuid() }).strict(),
  z
    .object({
      action: z.literal("reorder_courses"),
      courseIds: z.array(z.string().uuid()).min(1).max(100),
    })
    .strict(),
]);

/**
 * Criação/edição de Módulo standalone (`POST /api/admin/modules` — com `id` atualiza).
 *
 * @example
 * upsertModuleSchema.parse({ titlePt: "Módulo 1", titleIt: "Modulo 1", slug: "modulo-1" });
 */
export const upsertModuleSchema = z
  .object({
    id: z.string().uuid().optional(),
    titlePt: z.string().trim().min(2).max(180),
    titleIt: z.string().trim().min(2).max(180),
    slug: taxonomySlugSchema.optional().nullable(),
    status: teachingContentStatusSchema.default("DRAFT"),
    position: z.coerce.number().int().min(1).max(200).default(1),
  })
  .strict();

/** Ações de `PATCH /api/admin/modules/[moduleId]`: vincular/desvincular o módulo a um curso. */
export const moduleActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("link_course"),
      courseId: z.string().uuid(),
      position: z.coerce.number().int().min(1).max(200).optional(),
    })
    .strict(),
  z.object({ action: z.literal("unlink_course"), courseId: z.string().uuid() }).strict(),
]);

/** Corpo de `POST /api/admin/modules/[moduleId]/lessons`: vincula uma aula ao módulo. */
export const linkModuleLessonSchema = z
  .object({
    lessonId: z.string().uuid(),
    position: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();

/** Corpo de `POST /api/admin/content-links`: anexa Material/Avaliação a Aula/Módulo/Curso/Formação. */
export const linkContentSchema = z
  .object({
    parentType: contentLinkParentTypeSchema,
    parentId: z.string().uuid(),
    childType: contentLinkChildTypeSchema,
    childId: z.string().uuid(),
    position: z.coerce.number().int().min(1).max(200).default(1),
  })
  .strict();

/** Query string de `GET /api/admin/content-links?parentType=…&parentId=…`. */
export const contentLinksQuerySchema = z
  .object({
    parentType: contentLinkParentTypeSchema,
    parentId: z.string().uuid(),
  })
  .strict();

/** Corpo de `POST /api/admin/prerequisites`: adiciona um pré-requisito a uma entidade de Ensino. */
export const addPrerequisiteSchema = z
  .object({
    entityType: teachingEntityTypeSchema,
    entityId: z.string().uuid(),
    prerequisiteType: teachingEntityTypeSchema,
    prerequisiteId: z.string().uuid(),
    blocksAccess: z.boolean().default(false),
  })
  .strict();

/** Query string de `GET /api/admin/prerequisites?entityType=…&entityId=…`. */
export const prerequisitesQuerySchema = z
  .object({
    entityType: teachingEntityTypeSchema,
    entityId: z.string().uuid(),
  })
  .strict();

export type UpsertFormationInput = z.infer<typeof upsertFormationSchema>;
export type FormationActionInput = z.infer<typeof formationActionSchema>;
export type UpsertModuleInput = z.infer<typeof upsertModuleSchema>;
export type ModuleActionInput = z.infer<typeof moduleActionSchema>;
export type LinkModuleLessonInput = z.infer<typeof linkModuleLessonSchema>;
export type LinkContentInput = z.infer<typeof linkContentSchema>;
export type ContentLinksQueryInput = z.infer<typeof contentLinksQuerySchema>;
export type AddPrerequisiteInput = z.infer<typeof addPrerequisiteSchema>;
export type PrerequisitesQueryInput = z.infer<typeof prerequisitesQuerySchema>;
