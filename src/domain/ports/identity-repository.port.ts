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

  createEmailVerificationToken(input: CreateTokenInput): Promise<void>;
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
