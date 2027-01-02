import { z } from "zod";
import { isValidCpfOrCnpj } from "@/domain/billing/cpf-cnpj";
import { isConfigOnlySellableType } from "@/domain/catalog/sellable";
import { freeAreaFlagsShape } from "@/domain/content/free-area-contract";
import { isSafeNavigationHref } from "@/domain/content/navigation";
import { richTextDocSchema } from "@/domain/content/rich-doc";

const slugSchema = z
  .string()
  .trim()
  .min(2)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u);

const safeLocalOrEmptyImageSchema = z
  .string()
  .trim()
  .max(300)
  .refine(
    (v) => v === "" || v.startsWith("/images/") || v.startsWith("/api/media/"),
    "A imagem deve vir da biblioteca interna.",
  )
  .optional()
  .nullable();

export const editorialBlockSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("paragraph"),
      text: z.string().min(1).max(4000),
      marginalNote: z
        .object({
          label: z.string().min(1).max(80),
          text: z.string().min(1).max(600),
        })
        .strict()
        .optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("heading"),
      level: z.union([z.literal(2), z.literal(3)]),
      text: z.string().min(1).max(200),
    })
    .strict(),
  z
    .object({
      type: z.literal("quote"),
      text: z.string().min(1).max(1500),
      attribution: z.string().max(160).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("callout"),
      tone: z.enum(["grammar", "culture"]),
      title: z.string().min(1).max(120),
      text: z.string().min(1).max(1500),
    })
    .strict(),
  z
    .object({
      type: z.literal("comparisonTable"),
      caption: z.string().min(1).max(200),
      leftHeader: z.string().min(1).max(80),
      rightHeader: z.string().min(1).max(80),
      rows: z
        .array(
          z
            .object({
              left: z.string().min(1).max(240),
              right: z.string().min(1).max(240),
              note: z.string().max(240).optional(),
            })
            .strict(),
        )
        .min(1)
        .max(40),
    })
    .strict(),
  z
    .object({
      type: z.literal("media"),
      assetId: z.string().uuid().optional(),
      src: z
        .string()
        .trim()
        .refine((v) => v.startsWith("/api/media/") || v.startsWith("/images/")),
      kind: z.enum(["IMAGE", "VIDEO_CLIP"]),
      alt: z.string().min(1).max(240),
      caption: z.string().max(300).optional(),
      credit: z.string().max(200).optional(),
    })
    .strict(),
]);

const blogTranslationInputSchema = z
  .object({
    slug: slugSchema,
    title: z.string().trim().min(3).max(180),
    excerpt: z.string().trim().min(10).max(500),
    content: z.array(editorialBlockSchema).min(1).max(120),
    richContent: richTextDocSchema.optional().nullable(),
    seoTitle: z.string().trim().max(120).optional().nullable(),
    seoDescription: z.string().trim().max(240).optional().nullable(),
  })
  .strict();

export const upsertBlogPostContractSchema = z
  .object({
    id: z.string().uuid().optional(),
    discipline: z.enum(["ITALIAN", "PORTUGUESE", "CULTURE"]),
    disciplineId: z.string().uuid().optional().nullable(),
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
    isFreeArea: z.boolean().optional(),
    freeAccessGate: z.enum(["PUBLIC", "FREE_ACCOUNT"]).optional(),
    categoryIds: z.array(z.string().uuid()).max(20).optional(),
    tagIds: z.array(z.string().uuid()).max(30).optional(),
    coverImagePath: safeLocalOrEmptyImageSchema,
    readingMinutes: z.coerce.number().int().min(1).max(90).default(5),
    indexInTutor: z.boolean().default(false),
    pt: blogTranslationInputSchema.optional(),
    it: blogTranslationInputSchema.optional(),
  })
  .strict()
  .refine((data) => Boolean(data.pt || data.it), {
    message: "Informe pelo menos a versão em Português ou Italiano.",
  });

const institutionalPageTranslationInputSchema = z
  .object({
    title: z.string().trim().min(2).max(180),
    summary: z.string().trim().min(10).max(400),
    richContent: richTextDocSchema.optional().nullable(),
    seoTitle: z.string().trim().max(180).optional().nullable(),
    seoDescription: z.string().trim().max(320).optional().nullable(),
  })
  .strict();

/**
 * Contrato Schema-First de criação/edição de página institucional (`POST /api/admin/pages` —
 * com `id` atualiza, sem `id` cria): slug único compartilhado entre PT e IT, status editorial
 * e ao menos uma tradução completa (título, resumo e conteúdo rico opcional validado pela AST).
 *
 * @example
 * upsertInstitutionalPageContractSchema.parse({
 *   slug: "imprensa",
 *   status: "PUBLISHED",
 *   pt: { title: "Imprensa", summary: "Materiais e contatos para jornalistas." },
 * });
 */
export const upsertInstitutionalPageContractSchema = z
  .object({
    id: z.string().uuid().optional(),
    slug: slugSchema,
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).default("DRAFT"),
    pt: institutionalPageTranslationInputSchema.optional(),
    it: institutionalPageTranslationInputSchema.optional(),
  })
  .strict()
  .refine((data) => Boolean(data.pt || data.it), {
    message: "Informe pelo menos PT ou IT.",
  });

export type UpsertInstitutionalPageInput = z.infer<typeof upsertInstitutionalPageContractSchema>;

/** Corpo do `PATCH /api/admin/pages/:pageId`: restaura uma página da Lixeira (soft delete). */
export const restoreInstitutionalPageContractSchema = z
  .object({
    action: z.literal("restore"),
  })
  .strict();

const freeResourceTranslationInputSchema = z
  .object({
    slug: slugSchema,
    title: z.string().trim().min(3).max(180),
    summary: z.string().trim().min(10).max(600),
  })
  .strict();

export const upsertFreeResourceContractSchema = z
  .object({
    id: z.string().uuid().optional(),
    discipline: z.enum(["ITALIAN", "PORTUGUESE", "CULTURE"]),
    levelLabel: z.string().trim().min(2).max(40),
    resourceType: z.enum(["VIDEO_LESSON", "PDF_GUIDE", "AUDIO", "EXERCISE_SHEET"]),
    accessGate: z.enum(["PUBLIC", "FREE_ACCOUNT"]).default("PUBLIC"),
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
    coverImagePath: safeLocalOrEmptyImageSchema,
    videoProvider: z.enum(["YOUTUBE", "BUNNY_STREAM", "CLOUDFLARE_STREAM"]).optional().nullable(),
    videoExternalId: z.string().trim().max(120).optional().nullable(),
    durationLabel: z.string().trim().max(40).optional().nullable(),
    pt: freeResourceTranslationInputSchema.optional(),
    it: freeResourceTranslationInputSchema.optional(),
  })
  .strict()
  .refine((data) => Boolean(data.pt || data.it), {
    message: "Informe pelo menos a versão em Português ou Italiano.",
  });

export const stockMediaSearchQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(80),
    provider: z.enum(["ALL", "UNSPLASH", "PEXELS", "PIXABAY"]).default("ALL"),
    kind: z.enum(["photo", "video", "illustration"]).default("photo"),
    orientation: z.enum(["all", "landscape", "portrait"]).default("all"),
    page: z.coerce.number().int().min(1).max(10).default(1),
  })
  .strict();

export const importStockMediaContractSchema = z
  .object({
    provider: z.enum(["UNSPLASH", "PEXELS", "PIXABAY"]),
    externalId: z.string().trim().min(1).max(120),
    downloadUrl: z.string().url().max(600),
    kind: z.enum(["IMAGE", "VIDEO_CLIP"]),
    altPt: z.string().trim().min(2).max(240),
    altIt: z.string().trim().max(240).optional().nullable(),
    authorName: z.string().trim().min(1).max(140),
    authorUrl: z.string().url().max(400).optional().nullable(),
    licenseLabel: z.string().trim().min(1).max(120),
    unsplashDownloadLocation: z.string().url().max(600).optional().nullable(),
  })
  .strict();

const cefrLevelSchema = z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]);
const paymentMethodSchema = z.enum(["PIX", "CREDIT_CARD", "BOLETO"]);

export const upsertCommercialRuleContractSchema = z
  .object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(400).optional().nullable(),
    acceptedPaymentMethods: z
      .array(paymentMethodSchema)
      .min(1)
      .max(3)
      .transform((arr) => Array.from(new Set(arr))),
    maxInstallments: z.coerce.number().int().min(1).max(12).default(1),
    minInstallmentCents: z.coerce.number().int().min(0).max(5_000_000).default(0),
    pixDiscountPct: z.coerce.number().int().min(0).max(50).default(0),
    isDefault: z.boolean().default(false),
    isActive: z.boolean().default(true),
  })
  .strict();

export const upsertOfferCampaignContractSchema = z
  .object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(2).max(140),
    badgePt: z.string().trim().max(80).optional().nullable(),
    badgeIt: z.string().trim().max(80).optional().nullable(),
    discountType: z.enum(["PERCENTAGE", "FIXED_CENTS"]).default("PERCENTAGE"),
    discountValue: z.coerce.number().int().min(0).max(5_000_000).default(0),
    overrideCommercialRuleId: z.string().uuid().optional().nullable(),
    applicableProductIds: z.array(z.string().uuid()).max(200).optional().nullable(),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    isActive: z.boolean().default(true),
  })
  .strict()
  .refine((data) => new Date(data.endsAt).getTime() > new Date(data.startsAt).getTime(), {
    message: "A data de término deve ser posterior à data de início.",
  })
  .refine((data) => (data.discountType === "PERCENTAGE" ? data.discountValue <= 100 : true), {
    message: "Desconto percentual deve ser entre 0 e 100.",
  });

export const toggleOfferCampaignContractSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

/**
 * Tipo de entidade vendável encapsulada por um produto (enum `product_sellable_enum`, M3 —
 * `juliapontes#111`). `SUBSCRIPTION_PLAN`/`LESSON_PACK_101` são configurados no produto.
 *
 * @example
 * productSellableTypeSchema.parse("COURSE"); // => "COURSE"
 */
export const productSellableTypeSchema = z.enum([
  "MATERIAL",
  "LESSON",
  "COURSE",
  "FORMATION",
  "LIVE_CLASS",
  "SUBSCRIPTION_PLAN",
  "LESSON_PACK_101",
]);

export const upsertProductContractSchema = z
  .object({
    id: z.string().uuid().optional(),
    productType: z.enum([
      "RECORDED_COURSE",
      "DIGITAL_MATERIAL",
      "LIVE_COHORT",
      "SUBSCRIPTION_PLAN",
      "PRIVATE_LESSON_PACK",
    ]),
    /** Casca comercial: entidade vendável encapsulada (ausente = mantém/legado; `null` = limpa). */
    sellableType: productSellableTypeSchema.optional().nullable(),
    sellableId: z.string().uuid().optional().nullable(),
    discipline: z.enum(["ITALIAN", "PORTUGUESE", "BOTH"]),
    level: z.enum(["A1", "A2", "B1", "B2", "C1", "ALL"]).default("ALL"),
    cefrLevels: z.array(cefrLevelSchema).max(6).default([]),
    commercialRuleId: z.string().uuid().optional().nullable(),
    priceCents: z.coerce.number().int().min(0).max(5_000_000),
    billingInterval: z.enum(["ONE_TIME", "MONTHLY", "ANNUAL"]).default("ONE_TIME"),
    maxInstallments: z.coerce.number().int().min(1).max(12).default(1),
    creditsGranted: z.coerce.number().int().min(0).max(200).default(0),
    includesAiTutor: z.boolean().default(false),
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).default("PUBLISHED"),
    coverImagePath: safeLocalOrEmptyImageSchema,
    slugPt: slugSchema,
    titlePt: z.string().trim().min(3).max(180),
    subtitlePt: z.string().trim().min(3).max(320),
    slugIt: slugSchema,
    titleIt: z.string().trim().min(3).max(180),
    subtitleIt: z.string().trim().min(3).max(320),
    workloadHours: z.coerce.number().int().min(0).max(500).default(10),
    certificateEnabled: z.boolean().default(true),
    /**
     * Taxonomia N-N do curso (Estúdio IA v2, fase 6b — `juliapontes#117`): `undefined` mantém os
     * vínculos atuais (o formulário comercial de produtos não envia taxonomia); `[]` limpa.
     */
    categoryIds: z.array(z.string().uuid()).max(20).optional(),
    disciplineIds: z.array(z.string().uuid()).max(30).optional(),
    tagIds: z.array(z.string().uuid()).max(30).optional(),
    /** Área Gratuita do CURSO (`courses.is_free_area`/`free_area_until` — Fase G, `#127`). */
    ...freeAreaFlagsShape,
  })
  .strict()
  .superRefine((data, ctx) => {
    const type = data.sellableType ?? null;
    const id = data.sellableId ?? null;
    if (type === null) {
      if (id !== null) {
        ctx.addIssue({
          code: "custom",
          path: ["sellableId"],
          message: "sellableId exige sellableType.",
        });
      }
      return;
    }
    if (isConfigOnlySellableType(type)) {
      if (id !== null) {
        ctx.addIssue({
          code: "custom",
          path: ["sellableId"],
          message: `${type} é configurado no próprio produto e não aceita sellableId.`,
        });
      }
      return;
    }
    if (id === null) {
      ctx.addIssue({
        code: "custom",
        path: ["sellableId"],
        message: `${type} exige sellableId.`,
      });
    }
  });

export const updateProductStatusContractSchema = z
  .object({
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
  })
  .strict();

export const createModuleContractSchema = z
  .object({
    titlePt: z.string().trim().min(2).max(180),
    titleIt: z.string().trim().min(2).max(180),
    position: z.coerce.number().int().min(1).max(200).default(1),
  })
  .strict();

/** Campos de conteúdo de uma aula (compartilhados entre o upsert legado e a biblioteca). */
const lessonContentShape = {
  videoProvider: z.enum(["YOUTUBE", "BUNNY_STREAM", "CLOUDFLARE_STREAM"]).optional().nullable(),
  videoExternalId: z.string().trim().max(120).optional().nullable(),
  durationSeconds: z.coerce.number().int().min(0).max(36_000).default(600),
  isFreePreview: z.boolean().default(false),
  titlePt: z.string().trim().min(2).max(180),
  titleIt: z.string().trim().min(2).max(180),
  summaryPt: z.string().trim().min(2).max(600),
  summaryIt: z.string().trim().min(2).max(600),
  contentNotesPt: z.string().trim().min(2).max(8000),
  contentNotesIt: z.string().trim().min(2).max(8000),
  indexInTutor: z.boolean().default(false),
  /** Taxonomia N-N da aula (`entity_categories`/`entity_tags`/`entity_disciplines` — M2, #115). */
  categoryIds: z.array(z.string().uuid()).max(20).default([]),
  tagIds: z.array(z.string().uuid()).max(30).default([]),
  disciplineIds: z.array(z.string().uuid()).max(30).default([]),
  /** Área Gratuita da aula (`lessons.is_free_area`/`free_area_until` — Fase G, `#127`). */
  ...freeAreaFlagsShape,
};

/**
 * Upsert de aula via construtor do curso (`POST /api/admin/courses/lessons`): `moduleId` é
 * opcional (legado, ADR-0013) — quando presente, garante o vínculo em `module_items`.
 */
export const upsertLessonContractSchema = z
  .object({
    id: z.string().uuid().optional(),
    moduleId: z.string().uuid().optional().nullable(),
    position: z.coerce.number().int().min(1).max(200).default(1),
    ...lessonContentShape,
  })
  .strict();

/**
 * Upsert de aula da biblioteca (`POST /api/admin/lessons` e `PATCH /api/admin/lessons/:id`):
 * sem `moduleId`/`position` — o vínculo com cursos é feito depois por `attach` em
 * `POST /api/admin/courses/[courseId]/items` (item 9 do PO).
 *
 * @example
 * upsertLibraryLessonContractSchema.parse({ titlePt: "Aula 1", titleIt: "Lezione 1", summaryPt: "Resumo", summaryIt: "Riassunto", contentNotesPt: "Notas", contentNotesIt: "Note" });
 */
export const upsertLibraryLessonContractSchema = z
  .object({
    id: z.string().uuid().optional(),
    ...lessonContentShape,
  })
  .strict();

export const upsertCohortContractSchema = z
  .object({
    id: z.string().uuid().optional(),
    productId: z.string().uuid(),
    name: z.string().trim().min(3).max(140),
    maxSeats: z.coerce.number().int().min(1).max(200),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    meetingProvider: z.enum(["ZOOM", "GOOGLE_MEET"]).default("ZOOM"),
    meetingUrl: z
      .string()
      .trim()
      .url()
      .refine((u) => u.startsWith("https://"))
      .optional()
      .nullable(),
    scheduleDescriptionPt: z.string().trim().min(3).max(240),
    scheduleDescriptionIt: z.string().trim().min(3).max(240),
  })
  .strict();

export const moderateCommentContractSchema = z
  .object({
    status: z.enum(["VISIBLE", "HIDDEN", "FLAGGED"]),
    replyBody: z.string().trim().max(2000).optional().nullable(),
  })
  .strict();

/** Marca ou desmarca uma mensagem de contato como lida (Fila de Atenção só conta não lidas). */
export const markContactMessageReadContractSchema = z
  .object({
    read: z.boolean(),
  })
  .strict();

export const createCouponContractSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3)
      .max(32)
      .transform((v) => v.toUpperCase())
      .refine((v) => /^[A-Z0-9_-]+$/u.test(v)),
    discountType: z.enum(["PERCENTAGE", "FIXED_CENTS"]),
    discountValue: z.coerce.number().int().min(1).max(500_000),
    maxUses: z.coerce.number().int().min(1).max(100_000).optional().nullable(),
    validUntil: z.string().datetime().optional().nullable(),
    stackableWithCampaign: z.boolean().default(false),
    singleUsePerPerson: z.boolean().default(false),
  })
  .strict()
  .refine((data) => (data.discountType === "PERCENTAGE" ? data.discountValue <= 100 : true), {
    message: "Desconto percentual deve ser entre 1 e 100.",
  });

export const toggleCouponContractSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const manualEnrollmentContractSchema = z
  .object({
    userId: z.string().uuid(),
    productId: z.string().uuid(),
    cohortId: z.string().uuid().optional().nullable(),
    grantCredits: z.coerce.number().int().min(0).max(100).default(0),
  })
  .strict();

export const updateEntitlementStatusContractSchema = z
  .object({
    status: z.enum(["ACTIVE", "REVOKED"]),
  })
  .strict();

export const updateUserRoleContractSchema = z
  .object({
    role: z.enum(["STUDENT", "EDITOR", "ADMIN"]),
  })
  .strict();

export const updateSiteSettingsContractSchema = z
  .object({
    whatsappEnabled: z.boolean(),
    whatsappNumber: z
      .string()
      .trim()
      .regex(/^\+?[0-9]{10,15}$/u)
      .optional()
      .nullable(),
    whatsappMessagePt: z.string().trim().min(3).max(400),
    whatsappMessageIt: z.string().trim().min(3).max(400),
    contactEmail: z.string().trim().email().max(180),
  })
  .strict();

/**
 * Setting "Gerais" do Estúdio (Fase D): prazo de correção em dias após a submissão.
 * Inteiro entre 1 e 90; `.strict()` rejeita chaves desconhecidas.
 *
 * @example
 * generalSettingsContractSchema.safeParse({ correctionDeadlineDays: 7 }).success; // true
 * generalSettingsContractSchema.safeParse({ correctionDeadlineDays: 91 }).success; // false
 */
export const generalSettingsContractSchema = z
  .object({
    correctionDeadlineDays: z.number().int().min(1).max(90),
  })
  .strict();

export const upsertMediaKeyContractSchema = z
  .object({
    apiKey: z.string().trim().min(8).max(400),
  })
  .strict();

export const restoreTrashEntityContractSchema = z
  .object({
    entityType: z.enum([
      "PRODUCT",
      "COMMERCIAL_RULE",
      "OFFER_CAMPAIGN",
      "COUPON",
      "BLOG_POST",
      "SUPPORT_MATERIAL",
      "FREE_RESOURCE",
      "MEDIA_ASSET",
      "QUESTION",
      "ASSESSMENT",
      "DISCIPLINE",
      "CATEGORY",
      "TAG",
      "AVAILABILITY_RULE",
      "AVAILABILITY_BLOCK",
    ]),
    id: z.string().uuid(),
  })
  .strict();

const adminListPageQueryShape = {
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
};

/**
 * Query string das listagens administrativas paginadas (alunos, contatos e auditoria).
 * `page`/`pageSize` são coagidos de string e limitados (máx. 100 itens por página).
 */
export const adminPagedListQuerySchema = z.object(adminListPageQueryShape).strict();

/**
 * Query string da listagem administrativa de pedidos: paginação + busca + status do enum real.
 */
export const adminOrdersListQuerySchema = z
  .object({
    ...adminListPageQueryShape,
    status: z
      .enum(["PENDING", "PAID", "FAILED", "REFUNDED", "CHARGEBACK", "CANCELED"])
      .optional(),
  })
  .strict();

export type AdminPagedListQueryInput = z.infer<typeof adminPagedListQuerySchema>;
export type AdminOrdersListQueryInput = z.infer<typeof adminOrdersListQuerySchema>;

/**
 * Módulos do hub modular de integrações administrativas (`?modulo=` em `/admin/integracoes`).
 */
export const integrationModuleIdSchema = z.enum([
  "tutor",
  "media",
  "zoom",
  "calendar",
  "asaas",
  "email",
]);
export type IntegrationModuleId = z.infer<typeof integrationModuleIdSchema>;

/**
 * Query string do hub de integrações: valida `modulo` contra os módulos conhecidos
 * (sem cast de string de query) e rejeita parâmetros desconhecidos.
 *
 * @example
 * integrationHubQuerySchema.parse({ modulo: "tutor" }); // { modulo: "tutor" }
 * integrationHubQuerySchema.safeParse({ modulo: "financeiro" }).success; // false
 */
export const integrationHubQuerySchema = z
  .object({
    modulo: integrationModuleIdSchema.optional(),
  })
  .strict();

export type UpsertBlogPostInput = z.infer<typeof upsertBlogPostContractSchema>;
export type UpsertFreeResourceInput = z.infer<typeof upsertFreeResourceContractSchema>;
export type StockMediaSearchQuery = z.infer<typeof stockMediaSearchQuerySchema>;
export type ImportStockMediaInput = z.infer<typeof importStockMediaContractSchema>;
export type UpsertCommercialRuleInput = z.infer<typeof upsertCommercialRuleContractSchema>;
export type UpsertOfferCampaignInput = z.infer<typeof upsertOfferCampaignContractSchema>;
export type ToggleOfferCampaignInput = z.infer<typeof toggleOfferCampaignContractSchema>;
export type UpsertProductInput = z.infer<typeof upsertProductContractSchema>;
export type UpdateProductStatusInput = z.infer<typeof updateProductStatusContractSchema>;
export type CreateModuleInput = z.infer<typeof createModuleContractSchema>;
export type UpsertLessonInput = z.infer<typeof upsertLessonContractSchema>;
export type UpsertLibraryLessonInput = z.infer<typeof upsertLibraryLessonContractSchema>;
export type UpsertCohortInput = z.infer<typeof upsertCohortContractSchema>;
export type ModerateCommentInput = z.infer<typeof moderateCommentContractSchema>;
export type CreateCouponInput = z.infer<typeof createCouponContractSchema>;
export type ManualEnrollmentInput = z.infer<typeof manualEnrollmentContractSchema>;
export type UpdateSiteSettingsInput = z.infer<typeof updateSiteSettingsContractSchema>;
export type UpdateGeneralSettingsInput = z.infer<typeof generalSettingsContractSchema>;

/** Contrato Schema-First de convite de usuário interno do Estúdio (`POST /api/admin/admin-users`). */
export const createAdminUserContractSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(180),
    role: z.enum(["ADMIN", "EDITOR"]),
    locale: z.enum(["pt", "it"]).default("pt"),
  })
  .strict();

export type CreateAdminUserDto = z.infer<typeof createAdminUserContractSchema>;

/** Contrato de atualização de usuário interno (`PATCH /api/admin/admin-users/:userId`). */
export const updateAdminUserContractSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    role: z.enum(["ADMIN", "EDITOR"]).optional(),
    disabled: z.boolean().optional(),
  })
  .strict();

export type UpdateAdminUserDto = z.infer<typeof updateAdminUserContractSchema>;

/**
 * Query string de `GET /api/admin/clients` (item 6 do PO): busca por nome/e-mail/telefone,
 * filtro `type` (Todos | Alunos com acesso ativo | Gratuitos) e paginação no servidor.
 *
 * @example
 * adminClientsListQuerySchema.parse({ type: "FREE", page: "2" });
 * // => { type: "FREE", page: 2, pageSize: 20 }
 */
export const adminClientsListQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    type: z.enum(["ALL", "STUDENT", "FREE"]).default("ALL"),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type AdminClientsListQueryInput = z.infer<typeof adminClientsListQuerySchema>;

/**
 * Contrato de criação manual de cliente (`POST /api/admin/clients`, ADR-0012 §2):
 * CPF obrigatório (validado por `isValidCpfOrCnpj`), e-mail de login e locale do convite.
 *
 * @example
 * createClientContractSchema.parse({
 *   name: "Maria Cliente", email: "maria@x.test", cpf: "529.982.247-25",
 * });
 * // => { name: "Maria Cliente", email: "maria@x.test", cpf: "529.982.247-25", locale: "pt" }
 */
export const createClientContractSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(180),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{8,20}$/u)
      .optional()
      .nullable(),
    cpf: z
      .string()
      .trim()
      .min(11)
      .max(14)
      .refine((v) => isValidCpfOrCnpj(v), { message: "auth.errors.cpfInvalid" }),
    locale: z.enum(["pt", "it"]).default("pt"),
  })
  .strict();

export type CreateClientInput = z.infer<typeof createClientContractSchema>;

/**
 * Contrato de atualização em lote de textos da UI (`PUT /api/admin/site-texts`, item 3 do PO).
 * `value: null` (ou em branco) remove o override e volta ao default de `messages/<locale>.json`.
 *
 * @example
 * updateSiteTextsContractSchema.parse({
 *   updates: [{ key: "nav.catalog", locale: "pt", value: "Cursos e Materiais" }],
 * });
 */
export const updateSiteTextsContractSchema = z
  .object({
    updates: z
      .array(
        z
          .object({
            key: z.string().trim().min(2).max(160),
            locale: z.enum(["pt", "it"]),
            value: z.string().max(4000).nullable(),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();

export type UpdateSiteTextsInput = z.infer<typeof updateSiteTextsContractSchema>;

/**
 * Contrato de criação/edição de item de menu (`POST /api/admin/navigation`): destino seguro
 * (`/…` ou `https://…`), rótulos PT/IT, posição de ordenação e as flags de exibição
 * (`showInHeader`/`showInFooter` — ao menos uma precisa estar ligada; Fase F, #126).
 *
 * @example
 * upsertNavigationItemContractSchema.parse({
 *   showInHeader: true, showInFooter: false, href: "/cursos", labelPt: "Cursos",
 *   labelIt: "Corsi", position: 2,
 * });
 */
export const upsertNavigationItemContractSchema = z
  .object({
    id: z.string().uuid().optional(),
    href: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .refine(isSafeNavigationHref, { message: "Destino de menu inválido." }),
    labelPt: z.string().trim().min(1).max(120),
    labelIt: z.string().trim().min(1).max(120),
    position: z.coerce.number().int().min(1).max(999).default(1),
    isVisible: z.boolean().default(true),
    showInHeader: z.boolean(),
    showInFooter: z.boolean(),
  })
  .strict()
  .refine((data) => data.showInHeader || data.showInFooter, {
    message: "Marque ao menos um menu: cabeçalho ou rodapé.",
    path: ["showInHeader"],
  });

export type UpsertNavigationItemInput = z.infer<typeof upsertNavigationItemContractSchema>;

/** Query string de `GET /api/admin/site-texts`: filtro por namespace e busca textual. */
export const adminSiteTextsQuerySchema = z
  .object({
    namespace: z.string().trim().min(1).max(60).optional(),
    q: z.string().trim().max(120).optional(),
  })
  .strict();

export type AdminSiteTextsQueryInput = z.infer<typeof adminSiteTextsQuerySchema>;
