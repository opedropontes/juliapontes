import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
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

// ============================================================================
// Módulo `lms` — Área do Aluno (EAD), Progresso, PDFs, Certificados, Quizzes & Tarefas (Fase 6)
// ============================================================================

export const commentStatusEnum = pgEnum("comment_status", ["VISIBLE", "HIDDEN", "FLAGGED"]);

export const quizQuestionTypeEnum = pgEnum("quiz_question_type", [
  "MULTIPLE_CHOICE",
  "FILL_BLANK",
]);

export const assignmentSubmissionStatusEnum = pgEnum("assignment_submission_status", [
  "SUBMITTED",
  "IN_REVIEW",
  "GRADED",
  "RESUBMISSION_REQUESTED",
]);

/**
 * Curso EAD vinculado 1:1 a um `product` do catálogo (`RECORDED_COURSE`, `LIVE_COHORT`,
 * `DIGITAL_MATERIAL` ou `SUBSCRIPTION_PLAN`).
 */
export const courses = pgTable(
  "courses",
  {
    id: uuid("id").primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    workloadHours: integer("workload_hours").notNull().default(10),
    certificateEnabled: boolean("certificate_enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("courses_product_id_unique_idx").on(table.productId),
    check("courses_workload_non_negative", sql`${table.workloadHours} >= 0`),
  ],
);

/**
 * Módulos ordenados dentro de um curso EAD.
 */
export const modules = pgTable(
  "modules",
  {
    id: uuid("id").primaryKey(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(1),
    titlePt: text("title_pt").notNull(),
    titleIt: text("title_it").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("modules_course_pos_idx").on(table.courseId, table.position)],
);

/**
 * Aulas individuais de um módulo, com suporte plugável de vídeo (`VideoProviderPort` / `DT-01`).
 */
export const lessons = pgTable(
  "lessons",
  {
    id: uuid("id").primaryKey(),
    moduleId: uuid("module_id")
      .notNull()
      .references(() => modules.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(1),
    videoProvider: videoProviderEnum("video_provider"),
    videoExternalId: text("video_external_id"),
    durationSeconds: integer("duration_seconds").notNull().default(0),
    isFreePreview: boolean("is_free_preview").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("lessons_module_pos_idx").on(table.moduleId, table.position)],
);

/**
 * Conteúdo editorial traduzido de cada aula (`PT-BR` e `IT`).
 */
export const lessonTranslations = pgTable(
  "lesson_translations",
  {
    id: uuid("id").primaryKey(),
    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    locale: localeEnum("locale").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    contentNotes: text("content_notes").notNull(),
  },
  (table) => [
    uniqueIndex("lesson_translations_lesson_locale_unique_idx").on(table.lessonId, table.locale),
  ],
);

/**
 * Anexos protegidos no Cloudflare R2 (PDFs com marca d'água dinâmica via `pdf-lib` <= 25 MB, áudios).
 */
export const lessonAttachments = pgTable(
  "lesson_attachments",
  {
    id: uuid("id").primaryKey(),
    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    titlePt: text("title_pt").notNull(),
    titleIt: text("title_it").notNull(),
    r2ObjectKey: text("r2_object_key").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    fileSizeBytes: integer("file_size_bytes").notNull().default(0),
    applyWatermark: boolean("apply_watermark").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("lesson_attachments_lesson_id_idx").on(table.lessonId)],
);

/**
 * Progresso individual por aula e aluno.
 */
export const lessonProgress = pgTable(
  "lesson_progress",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    lastPositionSeconds: integer("last_position_seconds").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("lesson_progress_user_lesson_unique_idx").on(table.userId, table.lessonId),
    index("lesson_progress_user_id_idx").on(table.userId),
  ],
);

/**
 * Certificados de conclusão emitidos com código verificável público (`JP-YYYY-XXXXXX`).
 */
export const certificates = pgTable(
  "certificates",
  {
    id: uuid("id").primaryKey(),
    verificationCode: text("verification_code").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    studentNameSnapshot: text("student_name_snapshot").notNull(),
    courseTitleSnapshot: text("course_title_snapshot").notNull(),
    workloadHours: integer("workload_hours").notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("certificates_verification_code_unique_idx").on(table.verificationCode),
    uniqueIndex("certificates_user_course_unique_idx").on(table.userId, table.courseId),
  ],
);

/**
 * Dúvidas e respostas em aulas (texto plano seguro contra XSS, profundidade máxima de 1 nível).
 */
export const lessonComments = pgTable(
  "lesson_comments",
  {
    id: uuid("id").primaryKey(),
    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    parentCommentId: uuid("parent_comment_id").references(
      (): AnyPgColumn => lessonComments.id,
      { onDelete: "cascade" },
    ),
    body: text("body").notNull(),
    status: commentStatusEnum("status").notNull().default("VISIBLE"),
    answeredByTeacherAt: timestamp("answered_by_teacher_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("lesson_comments_lesson_id_idx").on(table.lessonId, table.createdAt)],
);

/**
 * Quizzes interativos vinculados a uma aula.
 */
export const quizzes = pgTable(
  "quizzes",
  {
    id: uuid("id").primaryKey(),
    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    titlePt: text("title_pt").notNull(),
    titleIt: text("title_it").notNull(),
    passingScorePct: integer("passing_score_pct").notNull().default(70),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("quizzes_lesson_id_unique_idx").on(table.lessonId),
    check(
      "quizzes_passing_score_range",
      sql`${table.passingScorePct} >= 0 AND ${table.passingScorePct} <= 100`,
    ),
  ],
);

/**
 * Questões de múltipla escolha ou preencher lacunas de um quiz.
 */
export const quizQuestions = pgTable(
  "quiz_questions",
  {
    id: uuid("id").primaryKey(),
    quizId: uuid("quiz_id")
      .notNull()
      .references(() => quizzes.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(1),
    questionType: quizQuestionTypeEnum("question_type").notNull(),
    promptPt: text("prompt_pt").notNull(),
    promptIt: text("prompt_it").notNull(),
    optionsJson: jsonb("options_json")
      .$type<readonly { readonly key: string; readonly labelPt: string; readonly labelIt: string }[]>()
      .notNull()
      .default([]),
    correctAnswer: text("correct_answer").notNull(),
    explanationPt: text("explanation_pt").notNull(),
    explanationIt: text("explanation_it").notNull(),
  },
  (table) => [index("quiz_questions_quiz_pos_idx").on(table.quizId, table.position)],
);

/**
 * Tentativas submetidas e corrigidas no servidor.
 */
export const quizAttempts = pgTable(
  "quiz_attempts",
  {
    id: uuid("id").primaryKey(),
    quizId: uuid("quiz_id")
      .notNull()
      .references(() => quizzes.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    answersJson: jsonb("answers_json")
      .$type<Readonly<Record<string, string>>>()
      .notNull(),
    scorePct: integer("score_pct").notNull(),
    passed: boolean("passed").notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("quiz_attempts_user_quiz_idx").on(table.userId, table.quizId)],
);

/**
 * Tarefas práticas (redação em texto, envio de PDF ou gravação de áudio para pronúncia).
 */
export const assignments = pgTable(
  "assignments",
  {
    id: uuid("id").primaryKey(),
    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id, { onDelete: "cascade" }),
    titlePt: text("title_pt").notNull(),
    titleIt: text("title_it").notNull(),
    instructionsPt: text("instructions_pt").notNull(),
    instructionsIt: text("instructions_it").notNull(),
    allowPdfUpload: boolean("allow_pdf_upload").notNull().default(true),
    allowAudioUpload: boolean("allow_audio_upload").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("assignments_lesson_id_unique_idx").on(table.lessonId)],
);

/**
 * Entregas de tarefas pelos alunos e fila de correção da professora.
 */
export const assignmentSubmissions = pgTable(
  "assignment_submissions",
  {
    id: uuid("id").primaryKey(),
    assignmentId: uuid("assignment_id")
      .notNull()
      .references(() => assignments.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    submissionText: text("submission_text"),
    attachmentR2Key: text("attachment_r2_key"),
    attachmentFileName: text("attachment_file_name"),
    attachmentMimeType: text("attachment_mime_type"),
    attachmentSizeBytes: integer("attachment_size_bytes"),
    status: assignmentSubmissionStatusEnum("status").notNull().default("SUBMITTED"),
    teacherFeedbackText: text("teacher_feedback_text"),
    grade: text("grade"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
    gradedAt: timestamp("graded_at", { withTimezone: true }),
  },
  (table) => [
    index("assignment_submissions_user_assignment_idx").on(table.userId, table.assignmentId),
    index("assignment_submissions_status_idx").on(table.status),
  ],
);

// ============================================================================
// Módulo `ai-tutor` & Cofre de Integrações (Fase 7 — ADR-0004 & ADR-0009)
// ============================================================================

export const ragScopeTypeEnum = pgEnum("rag_scope_type", ["GLOBAL_PAID", "PRODUCT_SPECIFIC"]);

export const ragSourceTypeEnum = pgEnum("rag_source_type", [
  "LESSON_CONTENT",
  "PDF_UPLOAD",
  "MANUAL_NOTE",
]);

export const ragIndexStatusEnum = pgEnum("rag_index_status", [
  "PENDING",
  "INDEXING",
  "READY",
  "FAILED",
]);

export const aiMessageRoleEnum = pgEnum("ai_message_role", ["USER", "ASSISTANT"]);

/**
 * Cofre criptografado de integrações gerenciáveis via menu Admin > Integrações (ADR-0009).
 * `api_key_encrypted` é sempre cifrado em repouso com AES-256-GCM + HKDF (`ENCRYPTION_KEY`)
 * e jamais retornado em texto plano para o navegador (política write-only).
 */
export const integrationSecrets = pgTable("integration_secrets", {
  provider: text("provider").primaryKey(),
  apiKeyEncrypted: text("api_key_encrypted"),
  keyHint: text("key_hint"),
  configJson: jsonb("config_json").$type<Readonly<Record<string, unknown>>>().notNull().default({}),
  lastTestedAt: timestamp("last_tested_at", { withTimezone: true }),
  lastTestStatus: text("last_test_status"),
  lastTestMessage: text("last_test_message"),
  updatedByUserId: uuid("updated_by_user_id").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Documentos didáticos curados pela Júlia que alimentam o Tutor de Idiomas (ADR-0004).
 */
export const ragDocuments = pgTable(
  "rag_documents",
  {
    id: uuid("id").primaryKey(),
    title: text("title").notNull(),
    discipline: productDisciplineEnum("discipline").notNull().default("ITALIAN"),
    locale: localeEnum("locale").notNull().default("pt"),
    scopeType: ragScopeTypeEnum("scope_type").notNull().default("GLOBAL_PAID"),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    sourceType: ragSourceTypeEnum("source_type").notNull().default("MANUAL_NOTE"),
    sourceRefId: uuid("source_ref_id"),
    rawContent: text("raw_content").notNull(),
    r2ObjectKey: text("r2_object_key"),
    indexStatus: ragIndexStatusEnum("index_status").notNull().default("PENDING"),
    embeddingSignature: text("embedding_signature").notNull().default("LOCAL_DEV:deterministic:768"),
    contentHash: text("content_hash").notNull(),
    isEnabled: boolean("is_enabled").notNull().default(true),
    lastIndexedAt: timestamp("last_indexed_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("rag_documents_status_enabled_idx").on(table.indexStatus, table.isEnabled),
    index("rag_documents_product_scope_idx").on(table.scopeType, table.productId),
  ],
);

/**
 * Trechos fragmentados e vetorizados (`pgvector` 768d) com metadados de permissão
 * desnormalizados para filtragem ACL estrita diretamente no SQL antes do ranking vetorial.
 */
export const ragChunks = pgTable(
  "rag_chunks",
  {
    id: uuid("id").primaryKey(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => ragDocuments.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    discipline: productDisciplineEnum("discipline").notNull().default("ITALIAN"),
    scopeType: ragScopeTypeEnum("scope_type").notNull().default("GLOBAL_PAID"),
    chunkIndex: integer("chunk_index").notNull(),
    sectionLabel: text("section_label").notNull(),
    content: text("content").notNull(),
    tokenCount: integer("token_count").notNull().default(0),
    embedding: vector("embedding", { dimensions: 768 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("rag_chunks_embedding_hnsw_idx").using("hnsw", table.embedding.op("vector_cosine_ops")),
    index("rag_chunks_acl_idx").on(table.scopeType, table.productId, table.discipline),
    index("rag_chunks_document_chunk_idx").on(table.documentId, table.chunkIndex),
  ],
);

/**
 * Conversas do Tutor de Idiomas estritamente escopadas por aluno (`user_id`).
 */
export const aiConversations = pgTable(
  "ai_conversations",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    discipline: productDisciplineEnum("discipline").notNull().default("ITALIAN"),
    locale: localeEnum("locale").notNull().default("pt"),
    title: text("title").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("ai_conversations_user_updated_idx").on(table.userId, table.updatedAt)],
);

/**
 * Mensagens trocadas com o Tutor de Idiomas, incluindo citações verificáveis dos materiais.
 */
export const aiMessages = pgTable(
  "ai_messages",
  {
    id: uuid("id").primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => aiConversations.id, { onDelete: "cascade" }),
    role: aiMessageRoleEnum("role").notNull(),
    content: text("content").notNull(),
    citationsJson: jsonb("citations_json")
      .$type<
        readonly {
          readonly documentId: string;
          readonly documentTitle: string;
          readonly sectionLabel: string;
          readonly productId: string | null;
        }[]
      >()
      .notNull()
      .default([]),
    grounded: boolean("grounded").notNull().default(true),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("ai_messages_conversation_created_idx").on(table.conversationId, table.createdAt)],
);

/**
 * Controle atômico de cota diária por aluno e teto global diário (STRIDE §1.3).
 */
export const aiUsageQuotas = pgTable(
  "ai_usage_quotas",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    usageDateUtc: date("usage_date_utc").notNull(),
    messagesCount: integer("messages_count").notNull().default(0),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.usageDateUtc] }),
    index("ai_usage_quotas_date_idx").on(table.usageDateUtc),
    check("ai_usage_quotas_messages_non_negative", sql`${table.messagesCount} >= 0`),
  ],
);

// ============================================================================
// Módulos `booking` & `notifications` — Agenda 1-a-1 (GiST) & Outbox (Fase 8)
// ============================================================================

const pgTstzRange = customType<{ data: string }>({
  dataType() {
    return "tstzrange";
  },
});

export const bookingStatusEnum = pgEnum("booking_status", [
  "HOLD",
  "CONFIRMED",
  "RESCHEDULED",
  "CANCELED_BY_STUDENT",
  "CANCELED_BY_TEACHER",
  "COMPLETED",
  "NO_SHOW",
]);

export const outboxJobTypeEnum = pgEnum("outbox_job_type", [
  "SEND_EMAIL",
  "INDEX_RAG_DOC",
  "CREATE_MEETING_LINK",
  "CANCEL_MEETING_EVENT",
  "RECONCILE_ASAAS",
  "SEND_LESSON_REMINDER",
]);

export const outboxJobStatusEnum = pgEnum("outbox_job_status", [
  "PENDING",
  "RUNNING",
  "COMPLETED",
  "DEAD_LETTER",
]);

/**
 * Regras semanais recorrentes de disponibilidade da professora Júlia.
 * `weekday`: 0 = domingo ... 6 = sábado.
 */
export const availabilityRules = pgTable(
  "availability_rules",
  {
    id: uuid("id").primaryKey(),
    weekday: integer("weekday").notNull(),
    startTimeLocal: text("start_time_local").notNull(),
    endTimeLocal: text("end_time_local").notNull(),
    timezone: text("timezone").notNull().default("America/Sao_Paulo"),
    slotDurationMinutes: integer("slot_duration_minutes").notNull().default(60),
    bufferMinutes: integer("buffer_minutes").notNull().default(15),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("availability_rules_weekday_range", sql`${table.weekday} >= 0 AND ${table.weekday} <= 6`),
    check(
      "availability_rules_duration_range",
      sql`${table.slotDurationMinutes} >= 30 AND ${table.slotDurationMinutes} <= 120`,
    ),
    check(
      "availability_rules_buffer_range",
      sql`${table.bufferMinutes} >= 0 AND ${table.bufferMinutes} <= 60`,
    ),
    index("availability_rules_weekday_active_idx").on(table.weekday, table.isActive),
  ],
);

/**
 * Bloqueios manuais de férias, feriados ou compromissos da professora.
 */
export const availabilityBlocks = pgTable(
  "availability_blocks",
  {
    id: uuid("id").primaryKey(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    reason: text("reason").notNull(),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("availability_blocks_valid_range", sql`${table.endsAt} > ${table.startsAt}`),
    index("availability_blocks_range_idx").on(table.startsAt, table.endsAt),
  ],
);

/**
 * Reservas de aulas particulares 1-a-1.
 * A constraint física `EXCLUDE USING gist (slot_range WITH &&) WHERE (status IN ('HOLD', 'CONFIRMED'))`
 * é adicionada explicitamente na migração SQL `0006_booking_and_notifications.sql`.
 */
export const privateLessonBookings = pgTable(
  "private_lesson_bookings",
  {
    id: uuid("id").primaryKey(),
    studentUserId: uuid("student_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    discipline: productDisciplineEnum("discipline").notNull().default("ITALIAN"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    slotRange: pgTstzRange("slot_range").notNull(),
    studentTimezone: text("student_timezone").notNull().default("America/Sao_Paulo"),
    status: bookingStatusEnum("status").notNull().default("CONFIRMED"),
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
    meetingProvider: meetingProviderEnum("meeting_provider").notNull().default("ZOOM"),
    meetingJoinUrl: text("meeting_join_url"),
    meetingExternalId: text("meeting_external_id"),
    googleCalendarEventId: text("google_calendar_event_id"),
    studentNotes: text("student_notes"),
    idempotencyKey: text("idempotency_key").notNull(),
    rescheduledFromBookingId: uuid("rescheduled_from_booking_id").references(
      (): AnyPgColumn => privateLessonBookings.id,
      { onDelete: "set null" },
    ),
    canceledAt: timestamp("canceled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("private_lesson_bookings_idempotency_unique_idx").on(table.idempotencyKey),
    check("private_lesson_bookings_valid_range", sql`${table.endsAt} > ${table.startsAt}`),
    index("private_lesson_bookings_student_starts_idx").on(table.studentUserId, table.startsAt),
    index("private_lesson_bookings_status_starts_idx").on(table.status, table.startsAt),
  ],
);

/**
 * Fila transacional assíncrona (`outbox_jobs`) para criação/remoção de reuniões,
 * e-mails transacionais e lembretes (24h/1h antes da aula).
 */
export const outboxJobs = pgTable(
  "outbox_jobs",
  {
    id: uuid("id").primaryKey(),
    jobType: outboxJobTypeEnum("job_type").notNull(),
    dedupeKey: text("dedupe_key"),
    payloadJson: jsonb("payload_json").$type<Readonly<Record<string, unknown>>>().notNull(),
    status: outboxJobStatusEnum("status").notNull().default("PENDING"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }).notNull().defaultNow(),
    lastError: text("last_error"),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("outbox_jobs_dedupe_key_unique_idx").on(table.dedupeKey),
    index("outbox_jobs_status_next_run_idx").on(table.status, table.nextRunAt),
  ],
);
