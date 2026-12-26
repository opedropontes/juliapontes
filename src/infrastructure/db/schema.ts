import {
  boolean,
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
