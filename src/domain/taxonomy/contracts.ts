import { z } from "zod";
import { freeAreaUntilSchema } from "@/domain/content/free-area-contract";
import { richTextDocSchema } from "@/domain/content/rich-doc";
import {
  isSafeExternalResourceUrl,
  parseAudioEmbedUrl,
} from "@/domain/media/media-embed";

export const taxonomySlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(96)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);

export const cefrLevelSchema = z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]);
export const questionDifficultySchema = z.enum(["EASY", "MEDIUM", "HARD"]);
export const taxonomyEntityTypeSchema = z.enum([
  "BLOG_POST",
  "SUPPORT_MATERIAL",
  "PRODUCT",
  "QUESTION",
  "ASSESSMENT",
  "LESSON",
  "MODULE",
  "COURSE",
  "FORMATION",
]);

export const upsertDisciplineSchema = z
  .object({
    id: z.string().uuid().optional(),
    slug: taxonomySlugSchema.optional(),
    namePt: z.string().trim().min(2).max(100),
    nameIt: z.string().trim().min(2).max(100),
    descriptionPt: z.string().trim().max(300).optional().nullable(),
    descriptionIt: z.string().trim().max(300).optional().nullable(),
    position: z.coerce.number().int().min(0).max(999).default(0),
    isActive: z.boolean().default(true),
  })
  .strict();

export const upsertCategorySchema = z
  .object({
    id: z.string().uuid().optional(),
    parentId: z.string().uuid().optional().nullable(),
    disciplineId: z.string().uuid().optional().nullable(),
    slug: taxonomySlugSchema.optional(),
    namePt: z.string().trim().min(2).max(100),
    nameIt: z.string().trim().min(2).max(100),
    descriptionPt: z.string().trim().max(300).optional().nullable(),
    descriptionIt: z.string().trim().max(300).optional().nullable(),
    position: z.coerce.number().int().min(0).max(999).default(0),
  })
  .strict();

/** Payload de `PATCH /api/admin/taxonomy/categories/[categoryId]`: move a categoria na árvore. */
export const setCategoryParentSchema = z
  .object({
    parentId: z.string().uuid().nullable(),
  })
  .strict();

/** Payload N-N de disciplinas de uma entidade (substitui o conjunto inteiro). */
export const setEntityDisciplinesSchema = z
  .object({
    entityType: taxonomyEntityTypeSchema,
    entityId: z.string().uuid(),
    disciplineIds: z.array(z.string().uuid()).max(30),
  })
  .strict();

export const createTagSchema = z
  .object({
    slug: taxonomySlugSchema.optional(),
    namePt: z.string().trim().min(1).max(60),
    nameIt: z.string().trim().min(1).max(60).optional(),
  })
  .strict();

const safeCoverPathSchema = z
  .string()
  .trim()
  .max(300)
  .refine(
    (v) => v === "" || v.startsWith("/images/") || v.startsWith("/api/media/"),
    "A imagem deve vir da biblioteca interna.",
  )
  .optional()
  .nullable();

const supportMaterialTranslationSchema = z
  .object({
    slug: taxonomySlugSchema.optional(),
    title: z.string().trim().min(2).max(180),
    summary: z.string().trim().min(4).max(600),
    richContent: richTextDocSchema.optional().nullable(),
  })
  .strict();

export const upsertSupportMaterialSchema = z
  .object({
    id: z.string().uuid().optional(),
    disciplineId: z.string().uuid().optional().nullable(),
    legacyDiscipline: z.enum(["ITALIAN", "PORTUGUESE", "CULTURE"]).default("ITALIAN"),
    cefrLevel: cefrLevelSchema.optional().nullable(),
    levelLabel: z.string().trim().min(2).max(40).default("A1–A2"),
    resourceType: z.enum(["VIDEO_LESSON", "PDF_GUIDE", "AUDIO", "EXERCISE_SHEET", "EXTERNAL_LINK"]),
    isFreeArea: z.boolean().default(false),
    /** Validade da Área Gratuita (`YYYY-MM-DD`, inclusiva) — Fase G, `#127`. */
    freeAreaUntil: freeAreaUntilSchema,
    freeAccessGate: z.enum(["PUBLIC", "FREE_ACCOUNT"]).default("PUBLIC"),
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).default("PUBLISHED"),
    coverImagePath: safeCoverPathSchema,
    mediaAssetId: z.string().uuid().optional().nullable(),
    videoProvider: z.enum(["YOUTUBE", "BUNNY_STREAM", "CLOUDFLARE_STREAM"]).optional().nullable(),
    videoExternalId: z.string().trim().max(120).optional().nullable(),
    externalUrl: z
      .string()
      .trim()
      .max(600)
      .refine((v) => v === "" || isSafeExternalResourceUrl(v), "Informe um endereço HTTPS válido.")
      .optional()
      .nullable(),
    durationLabel: z.string().trim().max(40).optional().nullable(),
    categoryIds: z.array(z.string().uuid()).max(20).default([]),
    tagIds: z.array(z.string().uuid()).max(30).default([]),
    disciplineIds: z.array(z.string().uuid()).max(30).default([]),
    pt: supportMaterialTranslationSchema.optional(),
    it: supportMaterialTranslationSchema.optional(),
  })
  .strict()
  .refine((data) => Boolean(data.pt || data.it), {
    message: "Informe pelo menos a versão em Português ou Italiano.",
  })
  .refine(
    (data) =>
      data.resourceType !== "AUDIO" ||
      !data.externalUrl ||
      Boolean(parseAudioEmbedUrl(data.externalUrl)),
    {
      path: ["externalUrl"],
      message: "Use um link oficial do Spotify, SoundCloud ou Deezer.",
    },
  )
  .refine(
    (data) =>
      data.resourceType !== "EXTERNAL_LINK" ||
      Boolean(data.externalUrl && isSafeExternalResourceUrl(data.externalUrl)),
    {
      path: ["externalUrl"],
      message: "Informe o link externo (https://...) do material.",
    },
  );

export type UpsertDisciplineInput = z.infer<typeof upsertDisciplineSchema>;
export type UpsertCategoryInput = z.infer<typeof upsertCategorySchema>;
export type CreateTagInput = z.infer<typeof createTagSchema>;
export type UpsertSupportMaterialInput = z.infer<typeof upsertSupportMaterialSchema>;
export type SetCategoryParentInput = z.infer<typeof setCategoryParentSchema>;
export type SetEntityDisciplinesInput = z.infer<typeof setEntityDisciplinesSchema>;
