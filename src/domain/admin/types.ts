import type {
  BillingInterval,
  CouponDiscountType,
  LanguageLevel,
  OrderStatus,
  PaymentMethod,
  ProductDiscipline,
  ProductSellableType,
  ProductType,
  SubscriptionStatus,
} from "@/domain/catalog/types";
import type { CefrLevel } from "@/domain/taxonomy/types";
import type {
  AccessGate,
  ContentDiscipline,
  ContentStatus,
  EditorialBlock,
  FreeResourceType,
  PublicSiteSettings,
  VideoProvider,
} from "@/domain/content/types";
import type { SupportedLocale, UserRole } from "@/domain/identity/types";
import type { AssignmentSubmissionStatus } from "@/domain/lms/types";
import type { DashboardMonthlyRevenue } from "./dashboard-kpi";

export type MediaAssetKind = "IMAGE" | "VIDEO_CLIP" | "AUDIO_CLIP" | "DOCUMENT";
export type MediaSourceProvider = "UPLOAD" | "UNSPLASH" | "PEXELS" | "PIXABAY";
export type StockMediaProvider = "UNSPLASH" | "PEXELS" | "PIXABAY";
export type CommentModerationStatus = "VISIBLE" | "HIDDEN" | "FLAGGED";

export interface MediaAssetRecord {
  readonly id: string;
  readonly kind: MediaAssetKind;
  readonly sourceProvider: MediaSourceProvider;
  readonly externalId: string | null;
  readonly r2ObjectKey: string;
  readonly publicUrl: string;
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
  readonly createdAt: string;
  readonly deletedAt?: string | null;
}

export interface StockMediaSearchResult {
  readonly provider: StockMediaProvider;
  readonly externalId: string;
  readonly kind: "IMAGE" | "VIDEO_CLIP";
  readonly previewUrl: string;
  readonly downloadUrl: string;
  readonly width: number;
  readonly height: number;
  readonly altSuggestion: string;
  readonly authorName: string;
  readonly authorUrl: string | null;
  readonly licenseLabel: string;
  readonly unsplashDownloadLocation?: string | null;
}

export interface AdminBlogPostRecord {
  readonly id: string;
  readonly discipline: ContentDiscipline;
  readonly disciplineId?: string | null;
  readonly status: ContentStatus;
  readonly isFreeArea?: boolean;
  readonly freeAccessGate?: AccessGate;
  readonly coverImagePath: string | null;
  readonly readingMinutes: number;
  readonly publishedAt: string | null;
  readonly updatedAt: string;
  readonly deletedAt?: string | null;
  readonly indexInTutor: boolean;
  readonly categoryIds?: readonly string[];
  readonly tagIds?: readonly string[];
  readonly translations: {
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
  };
}

export interface AdminInstitutionalPageTranslationRecord {
  readonly title: string;
  readonly summary: string;
  readonly richContent: Readonly<Record<string, unknown>> | null;
  readonly seoTitle: string | null;
  readonly seoDescription: string | null;
}

/**
 * Página institucional no Estúdio (`/admin/paginas`): entidade-pai com slug único
 * compartilhado entre PT e IT e traduções por idioma (ADR-0011 — item 2 do PO).
 */
export interface AdminInstitutionalPageRecord {
  readonly id: string;
  readonly slug: string;
  readonly status: ContentStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt: string | null;
  readonly translations: {
    readonly pt?: AdminInstitutionalPageTranslationRecord;
    readonly it?: AdminInstitutionalPageTranslationRecord;
  };
}

export interface AdminInstitutionalPagesQuery extends AdminPaginationQuery {
  readonly search?: string;
  /** `true` inclui páginas na Lixeira (soft delete) na listagem. */
  readonly includeDeleted?: boolean;
  /** `true` lista somente páginas na Lixeira (tem precedência sobre `includeDeleted`). */
  readonly deletedOnly?: boolean;
}

export interface AdminFreeResourceRecord {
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
  readonly downloadCount: number;
  readonly deletedAt?: string | null;
  readonly translations: {
    readonly pt?: { readonly slug: string; readonly title: string; readonly summary: string };
    readonly it?: { readonly slug: string; readonly title: string; readonly summary: string };
  };
}

export interface AdminLessonSummary {
  readonly id: string;
  readonly moduleId: string;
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
  /** Disponível na Área Gratuita (`lessons.is_free_area` — Fase G, `#127`). */
  readonly isFreeArea: boolean;
  /** Validade civil `YYYY-MM-DD` (inclusiva) da Área Gratuita; `null` = sem prazo. */
  readonly freeAreaUntil: string | null;
}

export interface AdminModuleSummary {
  readonly id: string;
  /** Legado (M2, #115): `null` em módulo standalone; o vínculo canônico é `course_modules`. */
  readonly courseId: string | null;
  readonly position: number;
  readonly titlePt: string;
  readonly titleIt: string;
  readonly lessons: readonly AdminLessonSummary[];
}

/** Curso em que uma aula da biblioteca está vinculada (via `module_items` `LESSON`). */
export interface AdminLibraryLessonCourseRef {
  readonly courseId: string;
  readonly productId: string;
  readonly titlePt: string;
  readonly titleIt: string;
}

/**
 * Aula da biblioteca (`/admin/cursos` → aba Aulas): entidade única reutilizável entre cursos
 * (`lessons` + `lesson_translations`, vínculo canônico em `module_items`, ADR-0013).
 */
export interface AdminLibraryLessonRecord {
  readonly id: string;
  readonly titlePt: string;
  readonly titleIt: string;
  readonly summaryPt: string;
  readonly summaryIt: string;
  readonly contentNotesPt: string;
  readonly contentNotesIt: string;
  readonly videoProvider: VideoProvider | null;
  readonly videoExternalId: string | null;
  readonly durationSeconds: number;
  readonly isFreePreview: boolean;
  /** Disponível na Área Gratuita (`lessons.is_free_area` — Fase G, `#127`). */
  readonly isFreeArea: boolean;
  /** Validade civil `YYYY-MM-DD` (inclusiva) da Área Gratuita; `null` = sem prazo. */
  readonly freeAreaUntil: string | null;
  /** `true` quando a aula está habilitada na base do Tutor de Idiomas (`rag_documents`). */
  readonly indexInTutor: boolean;
  /** Nº de vínculos em `module_items` (`item_type = 'LESSON'`). */
  readonly usageCount: number;
  /** Cursos que contêm a aula (via módulos vinculados; vazio = aula ainda não usada). */
  readonly courses: readonly AdminLibraryLessonCourseRef[];
  /** Categorias N-N (`entity_categories` — M2, `juliapontes#115`). */
  readonly categoryIds: readonly string[];
  /** Palavras-chave N-N (`entity_tags` — M2, `juliapontes#115`). */
  readonly tagIds: readonly string[];
  /** Disciplinas N-N (`entity_disciplines` — M2, `juliapontes#115`). */
  readonly disciplineIds: readonly string[];
}

export interface AdminLibraryLessonsQuery extends AdminPaginationQuery {
  readonly q?: string;
}

export interface AdminCohortSummary {
  readonly id: string;
  readonly productId: string;
  readonly name: string;
  readonly maxSeats: number;
  readonly enrolledCount: number;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly meetingProvider: "ZOOM" | "GOOGLE_MEET";
  readonly meetingUrl: string | null;
  readonly scheduleDescriptionPt: string;
  readonly scheduleDescriptionIt: string;
}

export interface AdminCommercialRuleRecord {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly acceptedPaymentMethods: readonly PaymentMethod[];
  readonly maxInstallments: number;
  readonly minInstallmentCents: number;
  readonly pixDiscountPct: number;
  readonly isDefault: boolean;
  readonly isActive: boolean;
  readonly linkedProductsCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt?: string | null;
}

export interface AdminOfferCampaignRecord {
  readonly id: string;
  readonly name: string;
  readonly badgePt: string | null;
  readonly badgeIt: string | null;
  readonly discountType: CouponDiscountType;
  readonly discountValue: number;
  readonly overrideCommercialRuleId: string | null;
  readonly applicableProductIds: readonly string[] | null;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt?: string | null;
}

export interface AdminProductCourseSummary {
  readonly id: string;
  readonly productType: ProductType;
  /** Entidade vendável encapsulada (Estúdio IA v2, M3 — `juliapontes#111`); `null` nas linhas legadas. */
  readonly sellableType: ProductSellableType | null;
  readonly sellableId: string | null;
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
  readonly courseId: string | null;
  readonly workloadHours: number;
  readonly certificateEnabled: boolean;
  /**
   * Área Gratuita do CURSO (`courses.is_free_area`/`free_area_until` — Fase G, `#127`);
   * `false`/`null` quando o produto não tem linha em `courses`.
   */
  readonly isFreeArea: boolean;
  readonly freeAreaUntil: string | null;
  readonly modules: readonly AdminModuleSummary[];
  readonly cohorts: readonly AdminCohortSummary[];
  /**
   * Taxonomia N-N do curso (Estúdio IA v2, fase 6b — `juliapontes#117`), lida de
   * `entity_categories`/`entity_tags`/`entity_disciplines` (`COURSE` canônico ∪ legado `PRODUCT`).
   */
  readonly categoryIds: readonly string[];
  readonly disciplineIds: readonly string[];
  readonly tagIds: readonly string[];
  readonly deletedAt?: string | null;
}

/**
 * Opção de entidade vendável exibida no seletor do formulário de produtos
 * (`/admin/comercial/produtos`, Estúdio IA v2, M3 — `juliapontes#111`).
 */
export interface AdminSellableOption {
  readonly id: string;
  readonly labelPt: string;
  readonly labelIt: string;
}

/**
 * Entidades vendáveis disponíveis para vincular a um produto, agrupadas pelo tipo
 * (`FORMATION`/`LIVE_CLASS` só existem a partir das Fases 6/7 e `SUBSCRIPTION_PLAN`/`LESSON_PACK_101`
 * são configurados no próprio produto — nenhum dos dois aparece aqui).
 */
export interface AdminSellableOptions {
  readonly courses: readonly AdminSellableOption[];
  readonly materials: readonly AdminSellableOption[];
  readonly lessons: readonly AdminSellableOption[];
}

export interface AdminSubmissionQueueItem {
  readonly id: string;
  readonly assignmentId: string;
  readonly assignmentTitle: string;
  readonly courseTitle: string;
  readonly studentName: string;
  readonly studentEmail: string;
  readonly submissionText: string | null;
  readonly attachmentFileName: string | null;
  readonly status: AssignmentSubmissionStatus;
  readonly teacherFeedbackText: string | null;
  readonly grade: string | null;
  readonly submittedAt: string;
  readonly gradedAt: string | null;
}

export interface AdminCommentModerationItem {
  readonly id: string;
  readonly lessonId: string;
  readonly lessonTitle: string;
  readonly courseTitle: string;
  readonly authorName: string;
  readonly authorRole: UserRole;
  readonly body: string;
  readonly status: CommentModerationStatus;
  readonly answeredByTeacherAt: string | null;
  readonly createdAt: string;
}

export interface AdminCouponRecord {
  readonly id: string;
  readonly code: string;
  readonly discountType: CouponDiscountType;
  readonly discountValue: number;
  readonly maxUses: number | null;
  readonly currentUses: number;
  readonly validUntil: string | null;
  readonly stackableWithCampaign: boolean;
  readonly singleUsePerPerson: boolean;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly deletedAt?: string | null;
}

export interface AdminStudentRecord {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: UserRole;
  readonly preferredLocale: SupportedLocale;
  readonly creditBalance: number;
  readonly activeEntitlements: readonly {
    readonly id: string;
    readonly productId: string;
    readonly productTitle: string;
    readonly sourceType: "ORDER" | "SUBSCRIPTION" | "MANUAL_GRANT";
    readonly status: "ACTIVE" | "REVOKED" | "EXPIRED";
  }[];
  readonly createdAt: string;
}

export interface AdminOrderSummary {
  readonly id: string;
  readonly studentName: string;
  readonly studentEmail: string;
  readonly productTitles: string;
  readonly status: OrderStatus;
  readonly totalCents: number;
  readonly paymentMethod: string;
  readonly createdAt: string;
}

export interface AdminContactMessageRecord {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly locale: SupportedLocale;
  readonly subject: string;
  readonly message: string;
  readonly readAt: string | null;
  readonly readByUserId: string | null;
  readonly createdAt: string;
}

export interface AdminAuditLogRecord {
  readonly id: string;
  readonly actorEmail: string | null;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string | null;
  readonly metadataSafe: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
}

/** Contrato de resposta de listagens administrativas paginadas no servidor. */
export interface AdminPagedResult<T> {
  readonly items: readonly T[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}

/** Contrato de resposta padrão de `POST /api/admin/<recurso>/bulk`: quantos ids foram aplicados e quais falharam. */
export interface AdminBulkResult {
  readonly updated: number;
  readonly failed: readonly string[];
}

export interface AdminPaginationQuery {
  readonly page?: number;
  readonly pageSize?: number;
}

export interface AdminStudentsQuery extends AdminPaginationQuery {
  readonly search?: string;
}

export interface AdminOrdersQuery extends AdminPaginationQuery {
  readonly search?: string;
  readonly status?: OrderStatus;
}

export interface AdminContactMessagesQuery extends AdminPaginationQuery {
  readonly search?: string;
}

export interface AdminAuditLogsQuery extends AdminPaginationQuery {
  readonly search?: string;
}

export interface AdminUpcomingBookingItem {
  readonly id: string;
  readonly studentName: string;
  readonly discipline: ProductDiscipline;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly meetingJoinUrl: string | null;
}

export interface AdminDashboardSnapshot extends DashboardMonthlyRevenue {
  readonly paidOrdersMonthCount: number;
  readonly activeStudentsCount: number;
  readonly pendingSubmissionsCount: number;
  readonly flaggedCommentsCount: number;
  readonly upcomingBookingsCount: number;
  readonly upcomingBookings: readonly AdminUpcomingBookingItem[];
  readonly publishedPostsCount: number;
  readonly freeResourcesCount: number;
  readonly mediaAssetsCount: number;
  readonly contactMessagesCount: number;
  readonly recentAuditLogs: readonly AdminAuditLogRecord[];
}

export interface AdminSiteSettingsView extends PublicSiteSettings {
  readonly resendConfigured: boolean;
}

export interface MediaProviderKeyStatus {
  readonly provider: StockMediaProvider;
  readonly displayName: string;
  readonly configured: boolean;
  readonly source: "DATABASE" | "ENV" | "NONE";
  readonly keyHint: string | null;
}

/** Usuário interno do Estúdio (ADMIN ou EDITOR) — gestão de usuários do admin (item 5). */
export interface AdminTeamMemberRecord {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: "ADMIN" | "EDITOR";
  readonly preferredLocale: SupportedLocale;
  readonly disabledAt: string | null;
  readonly emailVerifiedAt: string | null;
  readonly createdAt: string;
}

export interface AdminTeamQuery extends AdminPaginationQuery {
  readonly search?: string;
}

/** Tipo derivado do cliente: `STUDENT` tem ao menos um entitlement ativo; `FREE` não tem. */
export type AdminClientKind = "STUDENT" | "FREE";

/** Filtro do menu Clientes (`/admin/clientes`): Todos | Alunos | Gratuitos. */
export type AdminClientsFilterType = "ALL" | AdminClientKind;

export interface AdminClientsQuery extends AdminPaginationQuery {
  readonly search?: string;
  readonly type?: AdminClientsFilterType;
}

/** Linha da listagem de clientes (`/admin/clientes`) — nunca expõe CPF nem hash de senha. */
export interface AdminClientRecord {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly phone: string | null;
  readonly preferredLocale: SupportedLocale;
  readonly kind: AdminClientKind;
  readonly activeEntitlementsCount: number;
  readonly creditBalance: number;
  readonly createdAt: string;
}

/** Entitlement exibido no detalhe do cliente (produto, turma e origem do acesso). */
export interface AdminClientEntitlementRecord {
  readonly id: string;
  readonly productId: string;
  readonly productTitle: string;
  readonly cohortId: string | null;
  readonly cohortName: string | null;
  readonly sourceType: "ORDER" | "SUBSCRIPTION" | "MANUAL_GRANT";
  readonly status: "ACTIVE" | "REVOKED" | "EXPIRED";
  readonly grantedAt: string;
  readonly expiresAt: string | null;
}

/** Pedido resumido exibido no detalhe do cliente. */
export interface AdminClientOrderSummary {
  readonly id: string;
  readonly status: OrderStatus;
  readonly totalCents: number;
  readonly paymentMethod: PaymentMethod;
  readonly productTitles: string;
  readonly createdAt: string;
}

/** Detalhe do cliente (`/admin/clientes` drawer): dados + entitlements e pedidos resumidos. */
export interface AdminClientDetailRecord extends AdminClientRecord {
  readonly contactEmail: string | null;
  readonly entitlements: readonly AdminClientEntitlementRecord[];
  readonly orders: readonly AdminClientOrderSummary[];
}

/** Override de texto da UI persistido em `site_texts` (chave i18n + locale + valor). */
export interface AdminSiteTextOverrideRecord {
  readonly key: string;
  readonly locale: SupportedLocale;
  readonly value: string;
}

/** Alteração em lote de textos da UI; `value: null` remove o override (volta ao default). */
export interface AdminSiteTextChange {
  readonly key: string;
  readonly locale: SupportedLocale;
  readonly value: string | null;
}

/** Resultado de `saveSiteTexts`: quantos overrides foram gravados e quantos removidos. */
export interface AdminSiteTextsSaveResult {
  readonly updated: number;
  readonly removed: number;
}

/** Folha de texto da UI exibida em `/admin/textos` (default PT/IT + override por locale). */
export interface AdminSiteTextItem {
  readonly key: string;
  readonly namespace: string;
  readonly defaultPt: string;
  readonly defaultIt: string;
  readonly overridePt: string | null;
  readonly overrideIt: string | null;
}

/** Resposta de `listSiteTexts`: itens filtrados + todos os namespaces disponíveis. */
export interface AdminSiteTextsView {
  readonly items: readonly AdminSiteTextItem[];
  readonly namespaces: readonly string[];
}

export interface AdminSiteTextsQuery {
  readonly namespace?: string;
  readonly search?: string;
}

/**
 * Item de menu do cabeçalho/rodapé no Estúdio (aba Menu da Aparência — ADR-0011 §3).
 * As flags `showInHeader`/`showInFooter` substituem a antiga coluna `area` (Fase F, #126).
 */
export interface AdminNavigationItemRecord {
  readonly id: string;
  readonly href: string;
  readonly labelPt: string;
  readonly labelIt: string;
  readonly position: number;
  readonly isVisible: boolean;
  readonly showInHeader: boolean;
  readonly showInFooter: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * Assinatura recorrente exibida no admin (T11.2 — ADR-0015): dados do assinante, produto
 * (títulos PT/IT), status, preço/intervalo do plano, período corrente e cancelamento agendado.
 */
export interface AdminSubscriptionRecord {
  readonly id: string;
  readonly userId: string;
  readonly userName: string;
  readonly userEmail: string;
  readonly productId: string;
  readonly productTitlePt: string | null;
  readonly productTitleIt: string | null;
  readonly status: SubscriptionStatus;
  readonly priceCents: number;
  readonly billingInterval: BillingInterval;
  readonly currentPeriodStart: string | null;
  readonly currentPeriodEnd: string | null;
  readonly cancelAtPeriodEnd: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Filtros da listagem administrativa de assinaturas (`GET /api/admin/subscriptions`). */
export interface AdminSubscriptionsQuery extends AdminPaginationQuery {
  readonly search?: string;
  readonly status?: SubscriptionStatus;
}
