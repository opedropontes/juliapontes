import type {
  AdminAuditLogRecord,
  AdminAuditLogsQuery,
  AdminBlogPostRecord,
  AdminClientDetailRecord,
  AdminClientRecord,
  AdminClientsQuery,
  AdminCohortSummary,
  AdminCommentModerationItem,
  AdminCommercialRuleRecord,
  AdminContactMessageRecord,
  AdminContactMessagesQuery,
  AdminCouponRecord,
  AdminDashboardSnapshot,
  AdminFreeResourceRecord,
  AdminInstitutionalPageRecord,
  AdminInstitutionalPagesQuery,
  AdminLibraryLessonRecord,
  AdminLibraryLessonsQuery,
  AdminNavigationItemRecord,
  AdminOfferCampaignRecord,
  AdminOrderSummary,
  AdminOrdersQuery,
  AdminPagedResult,
  AdminProductCourseSummary,
  AdminSellableOptions,
  AdminSiteTextChange,
  AdminSiteTextOverrideRecord,
  AdminSiteTextsSaveResult,
  AdminStudentRecord,
  AdminStudentsQuery,
  AdminSubscriptionRecord,
  AdminSubscriptionsQuery,
  AdminTeamMemberRecord,
  AdminTeamQuery,
  AdminSubmissionQueueItem,
  CommentModerationStatus,
  MediaAssetKind,
  MediaAssetRecord,
  MediaProviderKeyStatus,
  MediaSourceProvider,
  StockMediaProvider,
  StockMediaSearchResult,
} from "@/domain/admin/types";
import type {
  BillingInterval,
  CouponDiscountType,
  LanguageLevel,
  PaymentMethod,
  ProductDiscipline,
  ProductSellableType,
  ProductType,
} from "@/domain/catalog/types";
import type { CefrLevel } from "@/domain/taxonomy/types";
import type {
  AccessGate,
  ContentDiscipline,
  ContentStatus,
  EditorialBlock,
  FreeResourceType,
  PublicSiteSettings,
  UiThemeConfig,
  VideoProvider,
} from "@/domain/content/types";
import type { SupportedLocale, UserRole } from "@/domain/identity/types";
import type { GeneralSettings } from "@/domain/admin/general-settings";
import type { AppError, Result } from "@/domain/shared/result";

/**
 * Porta hexagonal de otimização de imagens (`sharp`, compatível com `linux/arm64`).
 */
export interface ImageOptimizerPort {
  optimizeToWebp(input: {
    readonly bytes: Uint8Array;
    readonly maxWidth?: number;
    readonly quality?: number;
  }): Promise<
    Result<
      {
        readonly bytes: Uint8Array;
        readonly width: number;
        readonly height: number;
        readonly mimeType: "image/webp";
        readonly extension: "webp";
      },
      AppError
    >
  >;
}

/**
 * Porta hexagonal de busca e ingestão segura de bancos de mídia royalty-free
 * (Unsplash, Pexels e Pixabay — ADR-0008).
 */
export interface StockMediaProviderPort {
  search(input: {
    readonly query: string;
    readonly provider: "ALL" | StockMediaProvider;
    readonly kind: "photo" | "video" | "illustration";
    readonly orientation: "all" | "landscape" | "portrait";
    readonly page: number;
    readonly apiKeys: Readonly<Partial<Record<StockMediaProvider, string>>>;
  }): Promise<Result<{ readonly items: readonly StockMediaSearchResult[]; readonly demoMode: boolean }, AppError>>;

  downloadVerifiedAsset(input: {
    readonly downloadUrl: string;
    readonly provider: StockMediaProvider;
    readonly unsplashDownloadLocation?: string | null;
    readonly unsplashApiKey?: string;
  }): Promise<Result<Uint8Array, AppError>>;
}

export interface UpsertBlogPostRepoInput {
  readonly id: string;
  readonly discipline: ContentDiscipline;
  readonly disciplineId?: string | null;
  readonly status: ContentStatus;
  readonly isFreeArea?: boolean;
  readonly freeAccessGate?: AccessGate;
  readonly categoryIds?: readonly string[];
  readonly tagIds?: readonly string[];
  readonly coverImagePath: string | null;
  readonly readingMinutes: number;
  readonly authorUserId: string;
  readonly indexInTutor: boolean;
  readonly ragTitle: string;
  readonly ragMarkdown: string;
  readonly ragLocale: SupportedLocale;
  readonly pt?: {
    readonly slug: string;
    readonly title: string;
    readonly excerpt: string;
    readonly content: readonly EditorialBlock[];
    readonly richContent?: Readonly<Record<string, unknown>> | null;
    readonly seoTitle: string | null;
    readonly seoDescription: string | null;
  };
  readonly it?: {
    readonly slug: string;
    readonly title: string;
    readonly excerpt: string;
    readonly content: readonly EditorialBlock[];
    readonly richContent?: Readonly<Record<string, unknown>> | null;
    readonly seoTitle: string | null;
    readonly seoDescription: string | null;
  };
  readonly now: Date;
}

export interface UpsertInstitutionalPageRepoInput {
  readonly id: string;
  readonly slug: string;
  readonly status: ContentStatus;
  readonly pt?: {
    readonly title: string;
    readonly summary: string;
    readonly richContent?: Readonly<Record<string, unknown>> | null;
    readonly seoTitle: string | null;
    readonly seoDescription: string | null;
  };
  readonly it?: {
    readonly title: string;
    readonly summary: string;
    readonly richContent?: Readonly<Record<string, unknown>> | null;
    readonly seoTitle: string | null;
    readonly seoDescription: string | null;
  };
  readonly now: Date;
}

export interface UpsertFreeResourceRepoInput {
  readonly id: string;
  readonly discipline: ContentDiscipline;
  readonly levelLabel: string;
  readonly resourceType: FreeResourceType;
  readonly accessGate: AccessGate;
  readonly status: ContentStatus;
  readonly coverImagePath: string | null;
  readonly videoProvider: VideoProvider | null;
  readonly videoExternalId: string | null;
  readonly durationLabel: string | null;
  readonly r2ObjectKey: string | null;
  readonly downloadFileName: string | null;
  readonly pt?: { readonly slug: string; readonly title: string; readonly summary: string };
  readonly it?: { readonly slug: string; readonly title: string; readonly summary: string };
  readonly now: Date;
}

export interface UpsertProductRepoInput {
  readonly id: string;
  readonly productType: ProductType;
  /**
   * Casca comercial (M3 — `juliapontes#111`): `undefined` mantém as colunas atuais no update
   * (comportamento legado do formulário de cursos); `null` limpa; `ProductSellableType` define.
   */
  readonly sellableType?: ProductSellableType | null;
  readonly sellableId?: string | null;
  readonly discipline: ProductDiscipline;
  readonly level: LanguageLevel;
  readonly cefrLevels: readonly CefrLevel[];
  readonly commercialRuleId: string | null;
  readonly priceCents: number;
  readonly billingInterval: BillingInterval;
  readonly maxInstallments: number;
  readonly creditsGranted: number;
  readonly includesAiTutor: boolean;
  readonly status: ContentStatus;
  readonly coverImagePath: string | null;
  readonly slugPt: string;
  readonly titlePt: string;
  readonly subtitlePt: string;
  readonly slugIt: string;
  readonly titleIt: string;
  readonly subtitleIt: string;
  readonly workloadHours: number;
  readonly certificateEnabled: boolean;
  /**
   * Taxonomia N-N do curso (Estúdio IA v2, fase 6b — `juliapontes#117`): ausente mantém os
   * vínculos atuais; array (mesmo vazio) substitui o conjunto em `entity_categories`/`entity_tags`
   * (ENTITY `COURSE`; fallback `PRODUCT` quando o produto não tem linha em `courses`) e
   * `entity_disciplines` (`COURSE`/`PRODUCT`).
   */
  readonly categoryIds?: readonly string[];
  readonly disciplineIds?: readonly string[];
  readonly tagIds?: readonly string[];
  readonly now: Date;
}

export interface UpsertCommercialRuleRepoInput {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly acceptedPaymentMethods: readonly PaymentMethod[];
  readonly maxInstallments: number;
  readonly minInstallmentCents: number;
  readonly pixDiscountPct: number;
  readonly isDefault: boolean;
  readonly isActive: boolean;
  readonly now: Date;
}

export interface UpsertOfferCampaignRepoInput {
  readonly id: string;
  readonly name: string;
  readonly badgePt: string | null;
  readonly badgeIt: string | null;
  readonly discountType: CouponDiscountType;
  readonly discountValue: number;
  readonly overrideCommercialRuleId: string | null;
  readonly applicableProductIds: readonly string[] | null;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly isActive: boolean;
  readonly now: Date;
}

export interface AdminRepositoryPort {
  getDashboardSnapshot(now: Date, includeFinance: boolean): Promise<AdminDashboardSnapshot>;

  // Blog
  listBlogPosts(includeDeleted?: boolean): Promise<readonly AdminBlogPostRecord[]>;
  upsertBlogPost(input: UpsertBlogPostRepoInput): Promise<Result<AdminBlogPostRecord, AppError>>;
  /**
   * Troca o status editorial de um artigo ativo (`deleted_at IS NULL`): `PUBLISHED` define
   * `published_at` na primeira publicação (preserva depois) e mantém o documento RAG existente
   * habilitado; `DRAFT` preserva `published_at` e desabilita o documento RAG. `false` = id
   * inexistente ou na Lixeira.
   */
  updateBlogPostStatus(postId: string, status: "PUBLISHED" | "DRAFT", now: Date): Promise<boolean>;
  deleteBlogPost(postId: string, now?: Date): Promise<boolean>;
  restoreBlogPost(postId: string, now: Date): Promise<boolean>;

  // Páginas institucionais (ADR-0011 — item 2 do PO)
  listInstitutionalPages(
    query?: AdminInstitutionalPagesQuery,
  ): Promise<AdminPagedResult<AdminInstitutionalPageRecord>>;
  upsertInstitutionalPage(
    input: UpsertInstitutionalPageRepoInput,
  ): Promise<Result<AdminInstitutionalPageRecord, AppError>>;
  /**
   * Troca o status editorial de uma página institucional ativa (`deleted_at IS NULL`).
   * `false` = id inexistente ou na Lixeira.
   */
  updateInstitutionalPageStatus(
    pageId: string,
    status: "PUBLISHED" | "DRAFT",
    now: Date,
  ): Promise<boolean>;
  deleteInstitutionalPage(pageId: string, now?: Date): Promise<boolean>;
  restoreInstitutionalPage(pageId: string, now: Date): Promise<boolean>;

  // Textos da UI e menus (ADR-0011 — item 3 do PO)
  listSiteTextOverrides(): Promise<readonly AdminSiteTextOverrideRecord[]>;
  /**
   * Aplica todas as alterações de textos da UI numa única transação: `value !== null`
   * faz upsert do override; `value === null` remove a linha (volta ao default).
   */
  applySiteTextChanges(
    changes: readonly AdminSiteTextChange[],
    adminUserId: string,
    now: Date,
  ): Promise<AdminSiteTextsSaveResult>;
  listNavigationItems(): Promise<readonly AdminNavigationItemRecord[]>;
  upsertNavigationItem(input: {
    readonly id: string;
    readonly href: string;
    readonly labelPt: string;
    readonly labelIt: string;
    readonly position: number;
    readonly isVisible: boolean;
    readonly showInHeader: boolean;
    readonly showInFooter: boolean;
    readonly now: Date;
  }): Promise<AdminNavigationItemRecord>;
  deleteNavigationItem(itemId: string): Promise<boolean>;

  // Área gratuita
  listFreeResources(includeDeleted?: boolean): Promise<readonly AdminFreeResourceRecord[]>;
  upsertFreeResource(input: UpsertFreeResourceRepoInput): Promise<Result<AdminFreeResourceRecord, AppError>>;
  deleteFreeResource(resourceId: string, now?: Date): Promise<boolean>;
  restoreFreeResource(resourceId: string, now: Date): Promise<boolean>;

  // Biblioteca de mídia
  listMediaAssets(limit?: number, includeDeleted?: boolean): Promise<readonly MediaAssetRecord[]>;
  findMediaAssetById(assetId: string): Promise<MediaAssetRecord | null>;
  /**
   * Indica se o asset está referenciado por conteúdo publicado (capa/corpo de blog,
   * material de apoio/área gratuita, capa de produto ou mídia de questão de avaliação publicada).
   */
  isMediaAssetReferencedByPublishedContent(assetId: string): Promise<boolean>;
  createMediaAsset(input: {
    readonly id: string;
    readonly kind: MediaAssetKind;
    readonly sourceProvider: MediaSourceProvider;
    readonly externalId: string | null;
    readonly r2ObjectKey: string;
    readonly fileName: string;
    readonly mimeType: string;
    readonly fileSizeBytes: number;
    readonly width: number | null;
    readonly height: number | null;
    readonly altPt: string;
    readonly altIt: string | null;
    readonly authorName: string | null;
    readonly authorUrl: string | null;
    readonly licenseLabel: string | null;
    readonly uploadedByUserId: string;
    readonly now: Date;
  }): Promise<MediaAssetRecord>;
  deleteMediaAsset(assetId: string, now?: Date): Promise<MediaAssetRecord | null>;
  restoreMediaAsset(assetId: string): Promise<boolean>;

  // Catálogo / Cursos / Aulas / Turmas
  listProductsAndCourses(includeDeleted?: boolean): Promise<readonly AdminProductCourseSummary[]>;
  upsertProductAndCourse(input: UpsertProductRepoInput): Promise<Result<string, AppError>>;
  /** Existe a entidade vendável `(sellableType, sellableId)` no banco (não excluída)? */
  sellableTargetExists(sellableType: ProductSellableType, sellableId: string): Promise<boolean>;
  /** Id do produto ativo (≠ `excludeProductId`) que já encapsula a entidade vendável, ou `null`. */
  findProductIdBySellable(
    sellableType: ProductSellableType,
    sellableId: string,
    excludeProductId: string,
  ): Promise<string | null>;
  /** Entidades vendáveis disponíveis para o seletor do formulário de produtos. */
  listSellableOptions(): Promise<AdminSellableOptions>;
  updateProductStatus(productId: string, status: ContentStatus, now: Date): Promise<boolean>;
  deleteProductAndCourse(productId: string, now?: Date): Promise<Result<boolean, AppError>>;
  restoreProductAndCourse(productId: string, now: Date): Promise<boolean>;
  createModule(input: {
    readonly id: string;
    readonly courseId: string;
    readonly titlePt: string;
    readonly titleIt: string;
    readonly position: number;
    readonly now: Date;
  }): Promise<Result<void, AppError>>;
  upsertLesson(input: {
    readonly id: string;
    /** Módulo do curso a vincular (`null` = aula da biblioteca sem vínculo inicial). */
    readonly moduleId: string | null;
    readonly position: number;
    readonly videoProvider: VideoProvider | null;
    readonly videoExternalId: string | null;
    readonly durationSeconds: number;
    readonly isFreePreview: boolean;
    readonly titlePt: string;
    readonly titleIt: string;
    readonly summaryPt: string;
    readonly summaryIt: string;
    readonly contentNotesPt: string;
    readonly contentNotesIt: string;
    readonly indexInTutor: boolean;
    /** Taxonomia N-N da aula (`entity_categories`/`entity_tags`/`entity_disciplines` — M2, #115). */
    readonly categoryIds: readonly string[];
    readonly tagIds: readonly string[];
    readonly disciplineIds: readonly string[];
    readonly now: Date;
  }): Promise<Result<void, AppError>>;
  /** Lista a biblioteca de aulas (título PT/IT, duração, contagem de uso e cursos). */
  listLibraryLessons(
    query?: AdminLibraryLessonsQuery,
  ): Promise<AdminPagedResult<AdminLibraryLessonRecord>>;
  /** `true` quando a aula existe (usado pelo PATCH da biblioteca para responder 404). */
  libraryLessonExists(lessonId: string): Promise<boolean>;
  /**
   * Exclui uma aula da biblioteca (cascade em traduções/vínculos/comentários/anexos).
   * Retorna `"IN_USE"` quando há `lesson_progress` (progresso não pode ser destruído).
   */
  deleteLibraryLesson(lessonId: string): Promise<"DELETED" | "NOT_FOUND" | "IN_USE">;
  upsertCohort(input: {
    readonly id: string;
    readonly productId: string;
    readonly name: string;
    readonly maxSeats: number;
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly meetingProvider: "ZOOM" | "GOOGLE_MEET";
    readonly meetingUrl: string | null;
    readonly scheduleDescriptionPt: string;
    readonly scheduleDescriptionIt: string;
    readonly now: Date;
  }): Promise<Result<AdminCohortSummary, AppError>>;

  // Fila de correções & moderação
  listSubmissionsQueue(locale: SupportedLocale): Promise<readonly AdminSubmissionQueueItem[]>;
  listCommentsForModeration(locale: SupportedLocale): Promise<readonly AdminCommentModerationItem[]>;
  moderateComment(input: {
    readonly commentId: string;
    readonly status: CommentModerationStatus;
    readonly replyBody?: string | null;
    readonly teacherUserId: string;
    readonly replyId: string;
    readonly now: Date;
  }): Promise<Result<void, AppError>>;

  // Condições Comerciais, Campanhas, Cupons, Alunos, Matrículas Manuais, Pedidos e Contatos
  listCommercialRules(includeDeleted?: boolean): Promise<readonly AdminCommercialRuleRecord[]>;
  upsertCommercialRule(
    input: UpsertCommercialRuleRepoInput,
  ): Promise<Result<AdminCommercialRuleRecord, AppError>>;
  deleteCommercialRule(ruleId: string, now: Date): Promise<boolean>;
  restoreCommercialRule(ruleId: string, now: Date): Promise<boolean>;

  listOfferCampaigns(includeDeleted?: boolean): Promise<readonly AdminOfferCampaignRecord[]>;
  upsertOfferCampaign(
    input: UpsertOfferCampaignRepoInput,
  ): Promise<Result<AdminOfferCampaignRecord, AppError>>;
  setOfferCampaignActive(campaignId: string, isActive: boolean, now: Date): Promise<boolean>;
  deleteOfferCampaign(campaignId: string, now: Date): Promise<boolean>;
  restoreOfferCampaign(campaignId: string, now: Date): Promise<boolean>;

  listCoupons(includeDeleted?: boolean): Promise<readonly AdminCouponRecord[]>;
  createCoupon(input: {
    readonly id: string;
    readonly code: string;
    readonly discountType: CouponDiscountType;
    readonly discountValue: number;
    readonly maxUses: number | null;
    readonly validUntil: Date | null;
    readonly stackableWithCampaign: boolean;
    readonly singleUsePerPerson: boolean;
    readonly now: Date;
  }): Promise<Result<AdminCouponRecord, AppError>>;
  updateCoupon?(input: {
    readonly id: string;
    readonly code: string;
    readonly discountType: CouponDiscountType;
    readonly discountValue: number;
    readonly maxUses: number | null;
    readonly validUntil: Date | null;
    readonly stackableWithCampaign: boolean;
    readonly singleUsePerPerson: boolean;
  }): Promise<Result<AdminCouponRecord, AppError>>;
  setCouponActive(couponId: string, isActive: boolean): Promise<boolean>;
  deleteCoupon(couponId: string, now: Date): Promise<boolean>;
  restoreCoupon(couponId: string, now: Date): Promise<boolean>;

  listStudents(
    locale: SupportedLocale,
    query?: AdminStudentsQuery,
  ): Promise<AdminPagedResult<AdminStudentRecord>>;
  listOrders(query?: AdminOrdersQuery): Promise<AdminPagedResult<AdminOrderSummary>>;
  listContactMessages(
    query?: AdminContactMessagesQuery,
  ): Promise<AdminPagedResult<AdminContactMessageRecord>>;
  countUnreadContactMessages(): Promise<number>;
  markContactMessageRead(
    messageId: string,
    read: boolean,
    adminUserId: string,
    now: Date,
  ): Promise<boolean>;
  grantManualEnrollment(input: {
    readonly id: string;
    readonly userId: string;
    readonly productId: string;
    readonly cohortId: string | null;
    readonly grantCredits: number;
    readonly adminUserId: string;
    readonly now: Date;
  }): Promise<Result<void, AppError>>;
  updateEntitlementStatus(
    entitlementId: string,
    status: "ACTIVE" | "REVOKED",
  ): Promise<boolean>;
  updateUserRole(userId: string, role: UserRole): Promise<boolean>;

  // Configurações & Auditoria
  getSiteSettings(): Promise<PublicSiteSettings>;
  saveSiteSettings(settings: PublicSiteSettings, adminUserId: string, now: Date): Promise<void>;

  // Aparência configurável (site_settings key 'ui_theme' — item 4 do PO)
  getUiThemeValue(): Promise<unknown>;
  saveUiThemeValue(theme: UiThemeConfig, adminUserId: string, now: Date): Promise<void>;

  // Configurações gerais (site_settings key 'general' — Fase D do Estúdio IA v3)
  getGeneralSettingsValue(): Promise<unknown>;
  saveGeneralSettingsValue(settings: GeneralSettings, adminUserId: string, now: Date): Promise<void>;
  listAuditLogs(query?: AdminAuditLogsQuery): Promise<AdminPagedResult<AdminAuditLogRecord>>;

  // Chaves de mídia em integration_secrets
  listMediaIntegrationSecrets(): Promise<readonly { readonly provider: string; readonly apiKeyEncrypted: string | null; readonly keyHint: string | null }[]>;
  upsertMediaIntegrationSecret(input: {
    readonly provider: StockMediaProvider;
    readonly apiKeyEncrypted: string;
    readonly keyHint: string;
    readonly adminUserId: string;
    readonly now: Date;
  }): Promise<void>;
  deleteMediaIntegrationSecret(provider: StockMediaProvider): Promise<void>;
  appendAuditLog(entry: {
    readonly id: string;
    readonly actorUserId: string;
    readonly action: string;
    readonly resourceType: string;
    readonly resourceId: string | null;
    readonly metadataSafe: Readonly<Record<string, unknown>>;
    readonly ipHash: string | null;
  }): Promise<void>;

  // Equipe interna do Estúdio (ADMIN/EDITOR) — item 5 do PO
  listAdminUsers(query: AdminTeamQuery): Promise<AdminPagedResult<AdminTeamMemberRecord>>;
  findAdminUserById(userId: string): Promise<AdminTeamMemberRecord | null>;
  findUserIdByEmail(email: string): Promise<string | null>;
  insertAdminUser(input: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
    readonly role: "ADMIN" | "EDITOR";
    readonly preferredLocale: SupportedLocale;
    readonly now: Date;
  }): Promise<AdminTeamMemberRecord>;
  updateAdminUser(input: {
    readonly id: string;
    readonly name?: string;
    readonly role?: "ADMIN" | "EDITOR";
    readonly disabledAt?: Date | null;
    readonly now: Date;
  }): Promise<AdminTeamMemberRecord | null>;
  countActiveAdmins(): Promise<number>;
  createPasswordResetToken(input: {
    readonly id: string;
    readonly userId: string;
    readonly tokenHash: string;
    readonly expiresAt: Date;
    readonly now: Date;
  }): Promise<void>;
  revokeAllSessionsForUser(userId: string, revokedAt: Date): Promise<void>;

  // Clientes — alunos e gratuitos (item 6 do PO)
  listClients(query?: AdminClientsQuery): Promise<AdminPagedResult<AdminClientRecord>>;
  /**
   * Lista assinaturas recorrentes paginadas no servidor (busca por nome/e-mail do assinante ou
   * título PT/IT do produto; filtro por status). Usado por `GET /api/admin/subscriptions`.
   */
  listSubscriptions(
    query?: AdminSubscriptionsQuery,
  ): Promise<AdminPagedResult<AdminSubscriptionRecord>>;
  getClientDetail(userId: string, locale: SupportedLocale): Promise<AdminClientDetailRecord | null>;
  insertClient(input: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
    readonly phone: string | null;
    readonly cpfCnpjEncrypted: string;
    readonly preferredLocale: SupportedLocale;
    readonly now: Date;
  }): Promise<AdminClientRecord>;

  readonly mediaProviderListPlaceholder?: readonly MediaProviderKeyStatus[];
}
