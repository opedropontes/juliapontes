import type {
  AuditLogRecord,
  ConsentRecord,
  OAuthAccountRecord,
  SessionRecord,
  SupportedLocale,
  TotpCredentialRecord,
  UserRecord,
  UserRole,
} from "@/domain/identity/types";

export interface CreateUserInput {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly passwordHash: string | null;
  readonly role: UserRole;
  readonly preferredLocale: SupportedLocale;
  readonly emailVerifiedAt: Date | null;
  readonly acceptedTermsAt: Date | null;
  readonly marketingConsentAt: Date | null;
  readonly birthDate: string | null;
  /** CPF (ou CNPJ) criptografado — obrigatório no cadastro desde 28/12/2026. */
  readonly cpfCnpjEncrypted?: string | null;
  readonly guardianName: string | null;
  readonly guardianEmail: string | null;
  readonly guardianConsentAt: Date | null;
}

/** Perfil de contato editável na conta do usuário (`/conta`). */
export interface UserContactProfile {
  readonly name: string;
  readonly email: string;
  readonly contactEmail: string | null;
  readonly phone: string | null;
  /** `true` quando `users.cpf_cnpj_encrypted` já está preenchido (cadastro/checkout). */
  readonly hasCpf: boolean;
}

/** Campos editáveis do perfil de contato (`PATCH /api/account/profile`). */
export interface UpdateUserContactProfileInput {
  readonly name: string;
  readonly contactEmail: string | null;
  readonly phone: string | null;
  /** CPF criptografado — quando definido grava; ausente mantém o valor atual. */
  readonly cpfCnpjEncrypted?: string | null;
}

export interface CreateSessionInput {
  readonly id: string;
  readonly userId: string;
  readonly expiresAt: Date;
  readonly twoFactorVerifiedAt: Date | null;
  readonly ipHash: string;
  readonly userAgent: string | null;
}

export interface CreateTokenInput {
  readonly id: string;
  readonly userId: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
}

export interface TokenRecord {
  readonly id: string;
  readonly userId: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
  readonly createdAt: Date;
}

export interface AppendAuditLogInput {
  readonly id: string;
  readonly actorUserId: string | null;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string | null;
  readonly metadataSafe: Readonly<Record<string, unknown>>;
  readonly ipHash: string | null;
}

export interface LgpdExportSnapshot {
  readonly user: UserRecord;
  readonly oauthProviders: readonly { readonly provider: string; readonly linkedAt: string }[];
  readonly activeSessionsCount: number;
  readonly consentRecords: readonly ConsentRecord[];
  readonly auditTrail: readonly AuditLogRecord[];
}

/**
 * Porta hexagonal de persistência do módulo `identity`.
 */
export interface IdentityRepositoryPort {
  findUserByEmail(normalizedEmail: string): Promise<UserRecord | null>;
  findUserById(userId: string): Promise<UserRecord | null>;
  createUser(input: CreateUserInput): Promise<UserRecord>;
  markEmailVerified(userId: string, verifiedAt: Date): Promise<void>;
  updateUserPasswordHash(userId: string, passwordHash: string, updatedAt: Date): Promise<void>;
  getUserContactProfile(userId: string): Promise<UserContactProfile | null>;
  updateUserContactProfile(
    userId: string,
    input: UpdateUserContactProfileInput,
    updatedAt: Date,
  ): Promise<void>;

  createSession(input: CreateSessionInput): Promise<SessionRecord>;
  findActiveSessionById(sessionId: string, now: Date): Promise<{
    readonly session: SessionRecord;
    readonly user: UserRecord;
    readonly twoFactorEnabled: boolean;
  } | null>;
  revokeSession(sessionId: string, revokedAt: Date): Promise<void>;
  revokeAllUserSessions(userId: string, revokedAt: Date): Promise<void>;
  rotateSession(
    oldSessionId: string,
    newSession: CreateSessionInput,
    revokedAt: Date,
  ): Promise<SessionRecord>;

  findOAuthAccount(provider: "google", providerAccountId: string): Promise<OAuthAccountRecord | null>;
  linkOAuthAccount(input: {
    readonly id: string;
    readonly userId: string;
    readonly provider: "google";
    readonly providerAccountId: string;
    readonly email: string;
  }): Promise<OAuthAccountRecord>;

  /**
   * Cria o usuário e o token de verificação de e-mail na MESMA transação atômica:
   * se a gravação do token falhar, a criação do usuário é revertida (juliapontes#35).
   *
   * @param input.user Dados do usuário a criar (`CreateUserInput`).
   * @param input.token Token de verificação com hash; `token.userId` deve ser `user.id`.
   * @returns Usuário persistido.
   * @throws Propaga o erro do banco quando qualquer escrita falha — nenhuma fica parcial.
   *
   * @example
   * const user = await repo.createUserWithEmailVerificationToken({
   *   user: { id, email, name, passwordHash, role: "STUDENT", preferredLocale: "pt", ... },
   *   token: { id: tokenId, userId: id, tokenHash, expiresAt },
   * });
   */
  createUserWithEmailVerificationToken(input: {
    readonly user: CreateUserInput;
    readonly token: CreateTokenInput;
  }): Promise<UserRecord>;

  consumeEmailVerificationToken(tokenHash: string, now: Date): Promise<TokenRecord | null>;

  createPasswordResetToken(input: CreateTokenInput): Promise<void>;
  consumePasswordResetToken(tokenHash: string, now: Date): Promise<TokenRecord | null>;

  getTotpCredential(userId: string): Promise<TotpCredentialRecord | null>;
  upsertTotpCredential(input: {
    readonly userId: string;
    readonly secretEncrypted: string;
    readonly backupCodesHashed: readonly string[];
    readonly enabledAt: Date | null;
    readonly now: Date;
  }): Promise<TotpCredentialRecord>;
  enableTotpCredential(userId: string, enabledAt: Date): Promise<void>;
  consumeTotpBackupCode(userId: string, remainingHashes: readonly string[], now: Date): Promise<void>;

  appendAuditLog(input: AppendAuditLogInput): Promise<AuditLogRecord>;
  listRecentAuditLogs(limit: number): Promise<readonly AuditLogRecord[]>;

  collectLgpdExportData(userId: string, now: Date): Promise<LgpdExportSnapshot | null>;
  anonymizeUserPii(input: {
    readonly userId: string;
    readonly anonymizedEmail: string;
    readonly anonymizedName: string;
    readonly now: Date;
  }): Promise<void>;
}

export interface PurgedAuthTokens {
  readonly emailVerificationTokens: number;
  readonly passwordResetTokens: number;
}

/**
 * Porta hexagonal do expurgo físico de retenção (LGPD — `RETENTION_POLICY`), implementada pelo
 * worker sem acoplar o caso de uso ao Drizzle/PostgreSQL. Cada método remove somente linhas
 * estritamente anteriores ao cutoff recebido e retorna a contagem removida.
 */
export interface RetentionRepositoryPort {
  /**
   * Remove sessões expiradas OU revogadas antes do cutoff.
   *
   * @param cutoff Data-limite (exclusiva).
   * @returns Quantidade de sessões removidas.
   *
   * @example
   * const deleted = await repo.purgeSessions(new Date("2026-11-27T12:00:00Z"));
   */
  purgeSessions(cutoff: Date): Promise<number>;
  /**
   * Remove tokens de verificação de e-mail e de redefinição de senha expirados/usados antes do cutoff.
   *
   * @param cutoff Data-limite (exclusiva).
   * @returns Contagens por tipo de token.
   *
   * @example
   * const { emailVerificationTokens } = await repo.purgeAuthTokens(cutoff);
   */
  purgeAuthTokens(cutoff: Date): Promise<PurgedAuthTokens>;
  /**
   * Remove chaves de rate limit (`auth_rate_limits`) cuja janela começou antes do cutoff.
   *
   * @param cutoff Data-limite (exclusiva).
   * @returns Quantidade de chaves removidas.
   *
   * @example
   * const deleted = await repo.purgeRateLimits(cutoff);
   */
  purgeRateLimits(cutoff: Date): Promise<number>;
  /**
   * Remove registros de `audit_logs` criados antes do cutoff (retenção de 6 meses).
   *
   * @param cutoff Data-limite (exclusiva).
   * @returns Quantidade de registros removidos.
   *
   * @example
   * const deleted = await repo.purgeAuditLogs(cutoff);
   */
  purgeAuditLogs(cutoff: Date): Promise<number>;
}
