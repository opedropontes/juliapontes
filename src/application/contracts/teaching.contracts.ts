import { z } from "zod";
import { freeAreaFlagsShape } from "@/domain/content/free-area-contract";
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
    ...freeAreaFlagsShape,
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
    ...freeAreaFlagsShape,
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

// ---------------------------------------------------------------------------
// Aulas Ao Vivo (M5 — fase 7, `juliapontes#119`)
// ---------------------------------------------------------------------------

/** Enum `live_class_link_type`: entidades que podem ser vinculadas a uma Aula Ao Vivo. */
export const liveClassLinkTypeSchema = z.enum(["COURSE", "FORMATION"]);

/** Enum `meeting_provider` aplicado à Aula Ao Vivo (reutiliza o enum das turmas/agenda). */
export const liveClassMeetingProviderSchema = z.enum(["ZOOM", "GOOGLE_MEET"]);

const liveClassMeetingUrlSchema = z
  .string()
  .trim()
  .url()
  .max(2000)
  .refine((url) => url.startsWith("https://"), {
    message: "A URL da reunião deve usar https://.",
  });

const liveClassWindowRefine = {
  check: (data: { readonly startsAt?: string; readonly endsAt?: string }): boolean =>
    !data.startsAt || !data.endsAt || new Date(data.endsAt) > new Date(data.startsAt),
  message: "A aula ao vivo precisa terminar depois de começar.",
  path: ["endsAt"] as const,
};

/**
 * Criação de Aula Ao Vivo (`POST /api/admin/live-classes`). Defaults: descrições vazias,
 * `meetingProvider: "ZOOM"`, `maxSeats: 0` (vagas ilimitadas) e `status: "DRAFT"`.
 *
 * @example
 * createLiveClassSchema.parse({ titlePt: "Aula aberta", titleIt: "Lezione aperta", startsAt: "2027-02-10T22:30:00.000Z", endsAt: "2027-02-10T23:59:00.000Z" });
 */
export const createLiveClassSchema = z
  .object({
    titlePt: z.string().trim().min(2).max(180),
    titleIt: z.string().trim().min(2).max(180),
    descriptionPt: z.string().trim().max(8000).default(""),
    descriptionIt: z.string().trim().max(8000).default(""),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    meetingProvider: liveClassMeetingProviderSchema.default("ZOOM"),
    meetingUrl: liveClassMeetingUrlSchema.optional().nullable(),
    maxSeats: z.coerce.number().int().min(0).max(100_000).default(0),
    status: teachingContentStatusSchema.default("DRAFT"),
    productId: z.string().uuid().optional().nullable(),
  })
  .strict()
  .refine(liveClassWindowRefine.check, {
    message: liveClassWindowRefine.message,
    path: ["endsAt"],
  });

/**
 * Ações de `PATCH /api/admin/live-classes/[id]`: `update` (campos parciais — `productId` não
 * entra aqui para forçar a validação de `set_product`) e `set_product` (produto avulso,
 * `null` desvincula).
 *
 * @example
 * liveClassActionSchema.parse({ action: "set_product", productId: "0195…" });
 */
export const liveClassActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("update"),
      titlePt: z.string().trim().min(2).max(180).optional(),
      titleIt: z.string().trim().min(2).max(180).optional(),
      descriptionPt: z.string().trim().max(8000).optional(),
      descriptionIt: z.string().trim().max(8000).optional(),
      startsAt: z.string().datetime().optional(),
      endsAt: z.string().datetime().optional(),
      meetingProvider: liveClassMeetingProviderSchema.optional(),
      meetingUrl: liveClassMeetingUrlSchema.optional().nullable(),
      maxSeats: z.coerce.number().int().min(0).max(100_000).optional(),
      status: teachingContentStatusSchema.optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 1, {
      message: "Informe ao menos um campo para atualizar.",
    })
    .refine(liveClassWindowRefine.check, {
      message: liveClassWindowRefine.message,
      path: ["endsAt"],
    }),
  z
    .object({
      action: z.literal("set_product"),
      productId: z.string().uuid().nullable(),
    })
    .strict(),
]);

/** Corpo do `POST` e query do `DELETE` de `/api/admin/live-classes/[id]/links`. */
export const liveClassLinkSchema = z
  .object({
    linkType: liveClassLinkTypeSchema,
    linkId: z.string().uuid(),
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
export type CreateLiveClassInput = z.infer<typeof createLiveClassSchema>;
export type LiveClassActionInput = z.infer<typeof liveClassActionSchema>;
export type LiveClassUpdateInput = Omit<
  Extract<LiveClassActionInput, { readonly action: "update" }>,
  "action"
>;
export type LiveClassLinkInput = z.infer<typeof liveClassLinkSchema>;
