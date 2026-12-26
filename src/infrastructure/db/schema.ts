import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * Papéis RBAC canônicos da plataforma (ADR-0001 / STRIDE §1.1).
 */
export const userRoleEnum = pgEnum("user_role", ["ADMIN", "EDITOR", "STUDENT"]);

/**
 * Idiomas suportados nativamente pela plataforma (ADR-0006).
 */
export const localeEnum = pgEnum("locale", ["pt", "it"]);

/**
 * Tabela de batimentos operacionais (Dia 2) para monitoramento de workers e jobs
 * via `/api/health` (Coolify e UptimeRobot).
 */
export const systemHeartbeats = pgTable("system_heartbeats", {
  serviceName: text("service_name").primaryKey(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  status: text("status").notNull().default("up"),
});

/**
 * Contas de usuários (alunos, editores e administradora).
 * `email` é sempre normalizado em lowercase na camada de domínio/aplicação.
 * Em anonimização LGPD (`anonymized_at IS NOT NULL`), PII é substituída preservando
 * integridade referencial para obrigações fiscais de pedidos futuros (5 anos).
 */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash"),
    role: userRoleEnum("role").notNull().default("STUDENT"),
    preferredLocale: localeEnum("preferred_locale").notNull().default("pt"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    cpfCnpjEncrypted: text("cpf_cnpj_encrypted"),
    phone: text("phone"),
    acceptedTermsAt: timestamp("accepted_terms_at", { withTimezone: true }),
    marketingConsentAt: timestamp("marketing_consent_at", { withTimezone: true }),
    anonymizedAt: timestamp("anonymized_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("users_email_unique_idx").on(table.email)],
);

/**
 * Sessões opacas no PostgreSQL.
 * `id` armazena o hash SHA-256 hex do token aleatório enviado no cookie `HttpOnly`
 * — vazamento do banco nunca expõe tokens válidos de sessão.
 */
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    twoFactorVerifiedAt: timestamp("two_factor_verified_at", { withTimezone: true }),
    ipHash: text("ip_hash").notNull(),
    userAgent: text("user_agent"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("sessions_user_id_idx").on(table.userId),
    index("sessions_expires_at_idx").on(table.expiresAt),
  ],
);

/**
 * Vínculos OAuth externos (ex.: Google OAuth 2.0 com PKCE).
 */
export const oauthAccounts = pgTable(
  "oauth_accounts",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    email: text("email").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("oauth_provider_account_unique_idx").on(table.provider, table.providerAccountId),
    index("oauth_accounts_user_id_idx").on(table.userId),
  ],
);

/**
 * Tokens descartáveis de verificação de e-mail (armazenados apenas como hash SHA-256).
 */
export const emailVerificationTokens = pgTable(
  "email_verification_tokens",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("email_verification_token_hash_unique_idx").on(table.tokenHash),
    index("email_verification_user_id_idx").on(table.userId),
  ],
);

/**
 * Tokens descartáveis de redefinição de senha (armazenados apenas como hash SHA-256).
 */
export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("password_reset_token_hash_unique_idx").on(table.tokenHash),
    index("password_reset_user_id_idx").on(table.userId),
  ],
);

/**
 * Credenciais 2FA (TOTP RFC 6238) criptografadas em repouso (AES-256-GCM).
 * Obrigatório para sessões `ADMIN` acessarem rotas e operações administrativas.
 */
export const totpCredentials = pgTable("totp_credentials", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  secretEncrypted: text("secret_encrypted").notNull(),
  backupCodesHashed: jsonb("backup_codes_hashed").$type<readonly string[]>().notNull(),
  enabledAt: timestamp("enabled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Trilha de auditoria append-only (STRIDE Repudiation).
 * Nunca armazenar senhas, segredos ou PII bruta em `metadata_safe`.
 */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id"),
    metadataSafe: jsonb("metadata_safe").$type<Readonly<Record<string, unknown>>>().notNull(),
    ipHash: text("ip_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("audit_logs_actor_idx").on(table.actorUserId),
    index("audit_logs_action_created_idx").on(table.action, table.createdAt),
  ],
);

/**
 * Registros append-only de consentimento LGPD/ANPD e GDPR/Garante.
 */
export const consentRecords = pgTable(
  "consent_records",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    consentTokenHash: text("consent_token_hash"),
    policyVersion: text("policy_version").notNull(),
    locale: localeEnum("locale").notNull().default("pt"),
    externalMediaAccepted: boolean("external_media_accepted").notNull().default(false),
    analyticsAccepted: boolean("analytics_accepted").notNull().default(false),
    marketingAccepted: boolean("marketing_accepted").notNull().default(false),
    decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("consent_records_user_id_idx").on(table.userId)],
);

/**
 * Controle de tentativas e bloqueio temporário anti-força-bruta persistido no PostgreSQL
 * (sem exigir Redis na VPS OCI Always Free).
 */
export const authRateLimits = pgTable("auth_rate_limits", {
  keyHash: text("key_hash").primaryKey(),
  attempts: integer("attempts").notNull().default(0),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull().defaultNow(),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
});

// ============================================================================
// Módulo content (Fase 4): Blog Bilíngue, Área Gratuita, Configurações e Contato
// ============================================================================

export const contentDisciplineEnum = pgEnum("content_discipline", [
  "ITALIAN",
  "PORTUGUESE",
  "CULTURE",
]);

export const contentStatusEnum = pgEnum("content_status", ["DRAFT", "PUBLISHED", "ARCHIVED"]);

export const freeResourceTypeEnum = pgEnum("free_resource_type", [
  "VIDEO_LESSON",
  "PDF_GUIDE",
  "AUDIO",
  "EXERCISE_SHEET",
]);

export const accessGateEnum = pgEnum("access_gate", ["PUBLIC", "FREE_ACCOUNT"]);

export const videoProviderEnum = pgEnum("video_provider", [
  "YOUTUBE",
  "BUNNY_STREAM",
  "CLOUDFLARE_STREAM",
]);

/**
 * Artigos editoriais do blog (entidade-pai independente de idioma).
 */
export const blogPosts = pgTable(
  "blog_posts",
  {
    id: uuid("id").primaryKey(),
    discipline: contentDisciplineEnum("discipline").notNull().default("ITALIAN"),
    status: contentStatusEnum("status").notNull().default("DRAFT"),
    coverImagePath: text("cover_image_path"),
    readingMinutes: integer("reading_minutes").notNull().default(5),
    authorUserId: uuid("author_user_id").references(() => users.id, { onDelete: "set null" }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("blog_posts_status_published_idx").on(table.status, table.publishedAt)],
);

/**
 * Traduções de artigos do blog (`PT-BR` e/ou `IT`) com fallback automático (ADR-0006).
 * `content_json` armazena blocos estruturados validados por Zod (nunca HTML cru arbitrário).
 */
export const blogPostTranslations = pgTable(
  "blog_post_translations",
  {
    id: uuid("id").primaryKey(),
    postId: uuid("post_id")
      .notNull()
      .references(() => blogPosts.id, { onDelete: "cascade" }),
    locale: localeEnum("locale").notNull(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    excerpt: text("excerpt").notNull(),
    contentJson: jsonb("content_json").$type<readonly Record<string, unknown>[]>().notNull(),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("blog_post_translations_post_locale_unique").on(table.postId, table.locale),
    uniqueIndex("blog_post_translations_locale_slug_unique").on(table.locale, table.slug),
  ],
);

/**
 * Materiais e aulas abertas da Área Gratuita com controle de `access_gate`
 * (`PUBLIC` aberto sem cadastro por padrão, ou `FREE_ACCOUNT` opcional por recurso).
 */
export const freeResources = pgTable(
  "free_resources",
  {
    id: uuid("id").primaryKey(),
    discipline: contentDisciplineEnum("discipline").notNull().default("ITALIAN"),
    levelLabel: text("level_label").notNull().default("A1–A2"),
    resourceType: freeResourceTypeEnum("resource_type").notNull(),
    accessGate: accessGateEnum("access_gate").notNull().default("PUBLIC"),
    status: contentStatusEnum("status").notNull().default("PUBLISHED"),
    coverImagePath: text("cover_image_path"),
    videoProvider: videoProviderEnum("video_provider"),
    videoExternalId: text("video_external_id"),
    durationLabel: text("duration_label"),
    r2ObjectKey: text("r2_object_key"),
    downloadFileName: text("download_file_name"),
    downloadCount: integer("download_count").notNull().default(0),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("free_resources_status_published_idx").on(table.status, table.publishedAt)],
);

/**
 * Traduções dos recursos da Área Gratuita (`PT-BR` e/ou `IT`).
 */
export const freeResourceTranslations = pgTable(
  "free_resource_translations",
  {
    id: uuid("id").primaryKey(),
    resourceId: uuid("resource_id")
      .notNull()
      .references(() => freeResources.id, { onDelete: "cascade" }),
    locale: localeEnum("locale").notNull(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("free_resource_translations_res_locale_unique").on(table.resourceId, table.locale),
    uniqueIndex("free_resource_translations_locale_slug_unique").on(table.locale, table.slug),
  ],
);

/**
 * Configurações públicas/operacionais gerenciáveis pela Júlia (WhatsApp opcional,
 * provedor de reunião padrão, cotas, etc.).
 */
export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  valueJson: jsonb("value_json").$type<unknown>().notNull(),
  updatedByUserId: uuid("updated_by_user_id").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Mensagens enviadas pelo formulário público de contato (protegido por Turnstile e rate limit).
 */
export const contactMessages = pgTable(
  "contact_messages",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    locale: localeEnum("locale").notNull().default("pt"),
    subject: text("subject").notNull(),
    message: text("message").notNull(),
    ipHash: text("ip_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("contact_messages_created_idx").on(table.createdAt)],
);

// ============================================================================
// Módulos catalog & billing (Fase 5): 5 Formatos, Cupons, Turmas, Asaas SAQ-A, Entitlements
// ============================================================================

export const productTypeEnum = pgEnum("product_type", [
  "RECORDED_COURSE",
  "DIGITAL_MATERIAL",
  "LIVE_COHORT",
  "SUBSCRIPTION_PLAN",
  "PRIVATE_LESSON_PACK",
]);

export const productDisciplineEnum = pgEnum("product_discipline", [
  "ITALIAN",
  "PORTUGUESE",
  "BOTH",
]);

export const languageLevelEnum = pgEnum("language_level", [
  "A1",
  "A2",
  "B1",
  "B2",
  "C1",
  "ALL",
]);

export const billingIntervalEnum = pgEnum("billing_interval", ["ONE_TIME", "MONTHLY", "ANNUAL"]);

export const meetingProviderEnum = pgEnum("meeting_provider", ["ZOOM", "GOOGLE_MEET"]);

export const couponDiscountTypeEnum = pgEnum("coupon_discount_type", [
  "PERCENTAGE",
  "FIXED_CENTS",
]);

export const orderStatusEnum = pgEnum("order_status", [
  "PENDING",
  "PAID",
  "FAILED",
  "REFUNDED",
  "CHARGEBACK",
  "CANCELED",
]);

export const paymentMethodEnum = pgEnum("payment_method", ["PIX", "CREDIT_CARD", "BOLETO"]);

export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "TRIALING",
  "ACTIVE",
  "PAST_DUE",
  "CANCELED",
  "EXPIRED",
]);

export const entitlementSourceEnum = pgEnum("entitlement_source", [
  "ORDER",
  "SUBSCRIPTION",
  "MANUAL_GRANT",
]);

export const entitlementStatusEnum = pgEnum("entitlement_status", [
  "ACTIVE",
  "REVOKED",
  "EXPIRED",
]);

/**
 * Catálogo unificado de produtos comercializados nos 5 formatos (preços sempre em centavos BRL).
 */
export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey(),
    productType: productTypeEnum("product_type").notNull(),
    discipline: productDisciplineEnum("discipline").notNull().default("ITALIAN"),
    level: languageLevelEnum("level").notNull().default("ALL"),
    priceCents: integer("price_cents").notNull(),
    currency: text("currency").notNull().default("BRL"),
    billingInterval: billingIntervalEnum("billing_interval").notNull().default("ONE_TIME"),
    maxInstallments: integer("max_installments").notNull().default(1),
    creditsGranted: integer("credits_granted").notNull().default(0),
    includesAiTutor: boolean("includes_ai_tutor").notNull().default(false),
    aiDailyQuotaOverride: integer("ai_daily_quota_override"),
    coverImagePath: text("cover_image_path"),
    status: contentStatusEnum("status").notNull().default("PUBLISHED"),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("products_price_cents_non_negative", sql`${table.priceCents} >= 0`),
    check("products_max_installments_range", sql`${table.maxInstallments} >= 1 AND ${table.maxInstallments} <= 12`),
    index("products_status_position_idx").on(table.status, table.position),
  ],
);

/**
 * Traduções bilíngues dos produtos (`PT-BR` e/ou `IT`) com destaque curricular estruturado.
 */
export const productTranslations = pgTable(
  "product_translations",
  {
    id: uuid("id").primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    locale: localeEnum("locale").notNull(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    subtitle: text("subtitle").notNull(),
    description: text("description").notNull(),
    highlightsJson: jsonb("highlights_json").$type<readonly string[]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("product_translations_product_locale_unique").on(table.productId, table.locale),
    uniqueIndex("product_translations_locale_slug_unique").on(table.locale, table.slug),
  ],
);

/**
 * Turmas ao vivo com trava física `CHECK (enrolled_count <= max_seats)` contra overbooking.
 */
export const cohorts = pgTable(
  "cohorts",
  {
    id: uuid("id").primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    maxSeats: integer("max_seats").notNull(),
    enrolledCount: integer("enrolled_count").notNull().default(0),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    meetingProvider: meetingProviderEnum("meeting_provider").notNull().default("ZOOM"),
    meetingUrl: text("meeting_url"),
    scheduleDescriptionPt: text("schedule_description_pt").notNull(),
    scheduleDescriptionIt: text("schedule_description_it").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("cohorts_enrolled_lte_max_seats", sql`${table.enrolledCount} >= 0 AND ${table.enrolledCount} <= ${table.maxSeats}`),
    index("cohorts_product_id_idx").on(table.productId),
  ],
);

/**
 * Cupons promocionais validados exclusivamente no servidor.
 */
export const coupons = pgTable(
  "coupons",
  {
    id: uuid("id").primaryKey(),
    code: text("code").notNull(),
    discountType: couponDiscountTypeEnum("discount_type").notNull(),
    discountValue: integer("discount_value").notNull(),
    maxUses: integer("max_uses"),
    currentUses: integer("current_uses").notNull().default(0),
    validFrom: timestamp("valid_from", { withTimezone: true }),
    validUntil: timestamp("valid_until", { withTimezone: true }),
    applicableProductIds: jsonb("applicable_product_ids").$type<readonly string[] | null>(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("coupons_code_unique_idx").on(table.code)],
);

/**
 * Pedidos financeiros (SAQ-A: nunca armazena PAN/CVV de cartão).
 */
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    couponId: uuid("coupon_id").references(() => coupons.id, { onDelete: "set null" }),
    status: orderStatusEnum("status").notNull().default("PENDING"),
    subtotalCents: integer("subtotal_cents").notNull(),
    discountCents: integer("discount_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    currency: text("currency").notNull().default("BRL"),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    installments: integer("installments").notNull().default(1),
    provider: text("provider").notNull().default("ASAAS"),
    providerPaymentId: text("provider_payment_id"),
    providerCheckoutUrl: text("provider_checkout_url"),
    pixCopyPaste: text("pix_copy_paste"),
    idempotencyKey: text("idempotency_key").notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("orders_idempotency_key_unique_idx").on(table.idempotencyKey),
    uniqueIndex("orders_provider_payment_id_unique_idx").on(table.providerPaymentId),
    index("orders_user_id_idx").on(table.userId),
    index("orders_status_created_idx").on(table.status, table.createdAt),
  ],
);

/**
 * Itens de um pedido (vincula produto e turma ao vivo quando aplicável).
 */
export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    cohortId: uuid("cohort_id").references(() => cohorts.id, { onDelete: "set null" }),
    unitPriceCents: integer("unit_price_cents").notNull(),
    quantity: integer("quantity").notNull().default(1),
  },
  (table) => [index("order_items_order_id_idx").on(table.orderId)],
);

/**
 * Assinaturas recorrentes (Clube de Estudos mensal/anual).
 */
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    provider: text("provider").notNull().default("ASAAS"),
    providerSubscriptionId: text("provider_subscription_id").notNull(),
    status: subscriptionStatusEnum("status").notNull().default("TRIALING"),
    currentPeriodStart: timestamp("current_period_start", { withTimezone: true }),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("subscriptions_provider_sub_id_unique_idx").on(table.providerSubscriptionId),
    index("subscriptions_user_id_idx").on(table.userId),
  ],
);

/**
 * Fonte única de verdade para autorização de acesso a cursos, materiais, turmas, clube e Tutor IA.
 */
export const entitlements = pgTable(
  "entitlements",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    cohortId: uuid("cohort_id").references(() => cohorts.id, { onDelete: "set null" }),
    sourceType: entitlementSourceEnum("source_type").notNull(),
    sourceId: uuid("source_id").notNull(),
    status: entitlementStatusEnum("status").notNull().default("ACTIVE"),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    grantedByAdminId: uuid("granted_by_admin_id").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    uniqueIndex("entitlements_source_unique_idx").on(
      table.userId,
      table.productId,
      table.sourceType,
      table.sourceId,
    ),
    index("entitlements_user_status_idx").on(table.userId, table.status),
  ],
);

/**
 * Eventos de webhook recebidos de provedores de pagamento com chave única de idempotência.
 */
export const paymentWebhookEvents = pgTable(
  "payment_webhook_events",
  {
    id: uuid("id").primaryKey(),
    provider: text("provider").notNull(),
    providerEventId: text("provider_event_id").notNull(),
    eventType: text("event_type").notNull(),
    payloadJson: jsonb("payload_json").$type<Readonly<Record<string, unknown>>>().notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
    processingError: text("processing_error"),
  },
  (table) => [
    uniqueIndex("payment_webhook_provider_event_unique_idx").on(
      table.provider,
      table.providerEventId,
    ),
  ],
);

/**
 * Ledger imutável de créditos de aulas particulares 1-a-1 (creditado por pacotes pagos
 * na Fase 5 e debitado/estornado no agendamento na Fase 8).
 */
export const lessonCreditLedger = pgTable(
  "lesson_credit_ledger",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    delta: integer("delta").notNull(),
    reason: text("reason").notNull(),
    referenceId: uuid("reference_id").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("lesson_credit_ledger_ref_reason_unique_idx").on(
      table.userId,
      table.reason,
      table.referenceId,
    ),
    index("lesson_credit_ledger_user_id_idx").on(table.userId),
  ],
);
