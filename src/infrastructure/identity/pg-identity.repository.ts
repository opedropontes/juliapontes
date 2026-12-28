import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type {
  AuditLogRecord,
  ConsentRecord,
  OAuthAccountRecord,
  SessionRecord,
  TotpCredentialRecord,
  UserRecord,
} from "@/domain/identity/types";
import type {
  AppendAuditLogInput,
  CreateSessionInput,
  CreateTokenInput,
  CreateUserInput,
  IdentityRepositoryPort,
  LgpdExportSnapshot,
  TokenRecord,
  UpdateUserContactProfileInput,
  UserContactProfile,
} from "@/domain/ports/identity-repository.port";
import { getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  consentRecords,
  emailVerificationTokens,
  oauthAccounts,
  passwordResetTokens,
  sessions,
  totpCredentials,
  users,
} from "@/infrastructure/db/schema";

function mapUser(row: typeof users.$inferSelect): UserRecord {
  return Object.freeze({
    id: row.id,
    email: row.email,
    name: row.name,
    passwordHash: row.passwordHash,
    role: row.role,
    preferredLocale: row.preferredLocale,
    emailVerifiedAt: row.emailVerifiedAt,
    phone: row.phone,
    cpfCnpjEncrypted: row.cpfCnpjEncrypted,
    birthDate: row.birthDate,
    guardianName: row.guardianName,
    guardianEmail: row.guardianEmail,
    guardianConsentAt: row.guardianConsentAt,
    acceptedTermsAt: row.acceptedTermsAt,
    marketingConsentAt: row.marketingConsentAt,
    anonymizedAt: row.anonymizedAt,
    disabledAt: row.disabledAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

function mapSession(row: typeof sessions.$inferSelect): SessionRecord {
  return Object.freeze({
    id: row.id,
    userId: row.userId,
    expiresAt: row.expiresAt,
    twoFactorVerifiedAt: row.twoFactorVerifiedAt,
    ipHash: row.ipHash,
    userAgent: row.userAgent,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
  });
}

function mapAuditLog(row: typeof auditLogs.$inferSelect): AuditLogRecord {
  return Object.freeze({
    id: row.id,
    actorUserId: row.actorUserId,
    action: row.action,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    metadataSafe: row.metadataSafe,
    ipHash: row.ipHash,
    createdAt: row.createdAt,
  });
}

/**
 * Adaptador Drizzle/PostgreSQL da porta `IdentityRepositoryPort`.
 */
export class PgIdentityRepository implements IdentityRepositoryPort {
  constructor(private readonly databaseUrl: string) {}

  private db() {
    return getDb(this.databaseUrl).db;
  }

  async findUserByEmail(normalizedEmail: string): Promise<UserRecord | null> {
    const rows = await this.db().select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async findUserById(userId: string): Promise<UserRecord | null> {
    const rows = await this.db().select().from(users).where(eq(users.id, userId)).limit(1);
    return rows[0] ? mapUser(rows[0]) : null;
  }

  private userInsertValues(input: CreateUserInput) {
    return {
      id: input.id,
      email: input.email,
      name: input.name,
      passwordHash: input.passwordHash,
      role: input.role,
      preferredLocale: input.preferredLocale,
      emailVerifiedAt: input.emailVerifiedAt,
      acceptedTermsAt: input.acceptedTermsAt,
      marketingConsentAt: input.marketingConsentAt,
      birthDate: input.birthDate,
      cpfCnpjEncrypted: input.cpfCnpjEncrypted ?? null,
      guardianName: input.guardianName,
      guardianEmail: input.guardianEmail,
      guardianConsentAt: input.guardianConsentAt,
    };
  }

  async createUser(input: CreateUserInput): Promise<UserRecord> {
    const rows = await this.db().insert(users).values(this.userInsertValues(input)).returning();

    const created = rows[0];
    if (!created) {
      throw new Error("Falha inesperada ao persistir usuário.");
    }
    return mapUser(created);
  }

  async markEmailVerified(userId: string, verifiedAt: Date): Promise<void> {
    await this.db()
      .update(users)
      .set({ emailVerifiedAt: verifiedAt, updatedAt: verifiedAt })
      .where(eq(users.id, userId));
  }

  async updateUserPasswordHash(
    userId: string,
    passwordHash: string,
    updatedAt: Date,
  ): Promise<void> {
    await this.db()
      .update(users)
      .set({ passwordHash, updatedAt })
      .where(eq(users.id, userId));
  }

  async getUserContactProfile(userId: string): Promise<UserContactProfile | null> {
    const rows = await this.db()
      .select({
        name: users.name,
        email: users.email,
        contactEmail: users.contactEmail,
        phone: users.phone,
        cpfCnpjEncrypted: users.cpfCnpjEncrypted,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return Object.freeze({
      name: row.name,
      email: row.email,
      contactEmail: row.contactEmail,
      phone: row.phone,
      hasCpf: row.cpfCnpjEncrypted !== null,
    });
  }

  async updateUserContactProfile(
    userId: string,
    input: UpdateUserContactProfileInput,
    updatedAt: Date,
  ): Promise<void> {
    await this.db()
      .update(users)
      .set({
        name: input.name,
        contactEmail: input.contactEmail,
        phone: input.phone,
        ...(input.cpfCnpjEncrypted !== undefined
          ? { cpfCnpjEncrypted: input.cpfCnpjEncrypted }
          : {}),
        updatedAt,
      })
      .where(eq(users.id, userId));
  }

  async createSession(input: CreateSessionInput): Promise<SessionRecord> {
    const rows = await this.db()
      .insert(sessions)
      .values({
        id: input.id,
        userId: input.userId,
        expiresAt: input.expiresAt,
        twoFactorVerifiedAt: input.twoFactorVerifiedAt,
        ipHash: input.ipHash,
        userAgent: input.userAgent,
      })
      .returning();

    const created = rows[0];
    if (!created) {
      throw new Error("Falha inesperada ao persistir sessão.");
    }
    return mapSession(created);
  }

  async findActiveSessionById(
    sessionId: string,
    now: Date,
  ): Promise<{
    readonly session: SessionRecord;
    readonly user: UserRecord;
    readonly twoFactorEnabled: boolean;
  } | null> {
    const rows = await this.db()
      .select({
        session: sessions,
        user: users,
        totpEnabledAt: totpCredentials.enabledAt,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .leftJoin(totpCredentials, eq(totpCredentials.userId, users.id))
      .where(
        and(
          eq(sessions.id, sessionId),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now),
          isNull(users.anonymizedAt),
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row) {
      return null;
    }

    return Object.freeze({
      session: mapSession(row.session),
      user: mapUser(row.user),
      twoFactorEnabled: row.totpEnabledAt !== null,
    });
  }

  async revokeSession(sessionId: string, revokedAt: Date): Promise<void> {
    await this.db()
      .update(sessions)
      .set({ revokedAt })
      .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
  }

  async revokeAllUserSessions(userId: string, revokedAt: Date): Promise<void> {
    await this.db()
      .update(sessions)
      .set({ revokedAt })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
  }

  async rotateSession(
    oldSessionId: string,
    newSession: CreateSessionInput,
    revokedAt: Date,
  ): Promise<SessionRecord> {
    return this.db().transaction(async (tx) => {
      await tx
        .update(sessions)
        .set({ revokedAt })
        .where(and(eq(sessions.id, oldSessionId), isNull(sessions.revokedAt)));

      const rows = await tx
        .insert(sessions)
        .values({
          id: newSession.id,
          userId: newSession.userId,
          expiresAt: newSession.expiresAt,
          twoFactorVerifiedAt: newSession.twoFactorVerifiedAt,
          ipHash: newSession.ipHash,
          userAgent: newSession.userAgent,
        })
        .returning();

      const created = rows[0];
      if (!created) {
        throw new Error("Falha inesperada ao rotacionar sessão.");
      }
      return mapSession(created);
    });
  }

  async findOAuthAccount(
    provider: "google",
    providerAccountId: string,
  ): Promise<OAuthAccountRecord | null> {
    const rows = await this.db()
      .select()
      .from(oauthAccounts)
      .where(
        and(
          eq(oauthAccounts.provider, provider),
          eq(oauthAccounts.providerAccountId, providerAccountId),
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row) {
      return null;
    }

    return Object.freeze({
      id: row.id,
      userId: row.userId,
      provider: "google",
      providerAccountId: row.providerAccountId,
      email: row.email,
      createdAt: row.createdAt,
    });
  }

  async linkOAuthAccount(input: {
    readonly id: string;
    readonly userId: string;
    readonly provider: "google";
    readonly providerAccountId: string;
    readonly email: string;
  }): Promise<OAuthAccountRecord> {
    const rows = await this.db()
      .insert(oauthAccounts)
      .values({
        id: input.id,
        userId: input.userId,
        provider: input.provider,
        providerAccountId: input.providerAccountId,
        email: input.email,
      })
      .onConflictDoNothing()
      .returning();

    const created = rows[0];
    if (created) {
      return Object.freeze({
        id: created.id,
        userId: created.userId,
        provider: "google",
        providerAccountId: created.providerAccountId,
        email: created.email,
        createdAt: created.createdAt,
      });
    }

    const existing = await this.findOAuthAccount(input.provider, input.providerAccountId);
    if (!existing) {
      throw new Error("Falha inesperada ao vincular conta OAuth.");
    }
    return existing;
  }

  /**
   * Persiste usuário e token de verificação de e-mail numa única transação PostgreSQL:
   * falha na 2ª escrita (token) reverte a 1ª (usuário) — nunca sobra usuário sem token.
   *
   * @param input.user Dados do usuário a criar.
   * @param input.token Token de verificação (hash + validade) vinculado ao usuário.
   * @returns Usuário criado.
   * @throws Propaga o erro do PostgreSQL após o rollback automático da transação.
   *
   * @example
   * await repo.createUserWithEmailVerificationToken({ user, token });
   */
  async createUserWithEmailVerificationToken(input: {
    readonly user: CreateUserInput;
    readonly token: CreateTokenInput;
  }): Promise<UserRecord> {
    return this.db().transaction(async (tx) => {
      const rows = await tx
        .insert(users)
        .values(this.userInsertValues(input.user))
        .returning();

      const created = rows[0];
      if (!created) {
        throw new Error("Falha inesperada ao persistir usuário.");
      }

      await tx.insert(emailVerificationTokens).values({
        id: input.token.id,
        userId: input.token.userId,
        tokenHash: input.token.tokenHash,
        expiresAt: input.token.expiresAt,
      });

      return mapUser(created);
    });
  }

  async consumeEmailVerificationToken(tokenHash: string, now: Date): Promise<TokenRecord | null> {
    const rows = await this.db()
      .update(emailVerificationTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(emailVerificationTokens.tokenHash, tokenHash),
          isNull(emailVerificationTokens.usedAt),
          gt(emailVerificationTokens.expiresAt, now),
        ),
      )
      .returning();

    const row = rows[0];
    return row ? Object.freeze(row) : null;
  }

  async createPasswordResetToken(input: CreateTokenInput): Promise<void> {
    await this.db().insert(passwordResetTokens).values({
      id: input.id,
      userId: input.userId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
    });
  }

  async consumePasswordResetToken(tokenHash: string, now: Date): Promise<TokenRecord | null> {
    const rows = await this.db()
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, now),
        ),
      )
      .returning();

    const row = rows[0];
    return row ? Object.freeze(row) : null;
  }

  async getTotpCredential(userId: string): Promise<TotpCredentialRecord | null> {
    const rows = await this.db()
      .select()
      .from(totpCredentials)
      .where(eq(totpCredentials.userId, userId))
      .limit(1);

    const row = rows[0];
    return row ? Object.freeze(row) : null;
  }

  async upsertTotpCredential(input: {
    readonly userId: string;
    readonly secretEncrypted: string;
    readonly backupCodesHashed: readonly string[];
    readonly enabledAt: Date | null;
    readonly now: Date;
  }): Promise<TotpCredentialRecord> {
    const rows = await this.db()
      .insert(totpCredentials)
      .values({
        userId: input.userId,
        secretEncrypted: input.secretEncrypted,
        backupCodesHashed: input.backupCodesHashed,
        enabledAt: input.enabledAt,
        createdAt: input.now,
        updatedAt: input.now,
      })
      .onConflictDoUpdate({
        target: totpCredentials.userId,
        set: {
          secretEncrypted: input.secretEncrypted,
          backupCodesHashed: input.backupCodesHashed,
          enabledAt: input.enabledAt,
          updatedAt: input.now,
        },
      })
      .returning();

    const row = rows[0];
    if (!row) {
      throw new Error("Falha inesperada ao gravar credencial TOTP.");
    }
    return Object.freeze(row);
  }

  async enableTotpCredential(userId: string, enabledAt: Date): Promise<void> {
    await this.db()
      .update(totpCredentials)
      .set({ enabledAt, updatedAt: enabledAt })
      .where(eq(totpCredentials.userId, userId));
  }

  async consumeTotpBackupCode(
    userId: string,
    remainingHashes: readonly string[],
    now: Date,
  ): Promise<void> {
    await this.db()
      .update(totpCredentials)
      .set({ backupCodesHashed: remainingHashes, updatedAt: now })
      .where(eq(totpCredentials.userId, userId));
  }

  async appendAuditLog(input: AppendAuditLogInput): Promise<AuditLogRecord> {
    const rows = await this.db()
      .insert(auditLogs)
      .values({
        id: input.id,
        actorUserId: input.actorUserId,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        metadataSafe: input.metadataSafe,
        ipHash: input.ipHash,
      })
      .returning();

    const row = rows[0];
    if (!row) {
      throw new Error("Falha inesperada ao gravar log de auditoria.");
    }
    return mapAuditLog(row);
  }

  async listRecentAuditLogs(limit: number): Promise<readonly AuditLogRecord[]> {
    const bounded = Math.max(1, Math.min(limit, 100));
    const rows = await this.db()
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(bounded);

    return Object.freeze(rows.map(mapAuditLog));
  }

  async collectLgpdExportData(userId: string, now: Date): Promise<LgpdExportSnapshot | null> {
    const user = await this.findUserById(userId);
    if (!user) {
      return null;
    }

    const [linkedOAuth, activeSessions, consents, logs] = await Promise.all([
      this.db()
        .select({ provider: oauthAccounts.provider, createdAt: oauthAccounts.createdAt })
        .from(oauthAccounts)
        .where(eq(oauthAccounts.userId, userId)),
      this.db()
        .select({ id: sessions.id })
        .from(sessions)
        .where(
          and(
            eq(sessions.userId, userId),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, now),
          ),
        ),
      this.db()
        .select()
        .from(consentRecords)
        .where(eq(consentRecords.userId, userId))
        .orderBy(desc(consentRecords.decidedAt)),
      this.db()
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.actorUserId, userId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(100),
    ]);

    const mappedConsents: ConsentRecord[] = consents.map((row) =>
      Object.freeze({
        id: row.id,
        userId: row.userId,
        policyVersion: row.policyVersion,
        locale: row.locale,
        externalMediaAccepted: row.externalMediaAccepted,
        analyticsAccepted: row.analyticsAccepted,
        marketingAccepted: row.marketingAccepted,
        decidedAt: row.decidedAt,
      }),
    );

    return Object.freeze({
      user,
      oauthProviders: Object.freeze(
        linkedOAuth.map((item) =>
          Object.freeze({
            provider: item.provider,
            linkedAt: item.createdAt.toISOString(),
          }),
        ),
      ),
      activeSessionsCount: activeSessions.length,
      consentRecords: Object.freeze(mappedConsents),
      auditTrail: Object.freeze(logs.map(mapAuditLog)),
    });
  }

  async anonymizeUserPii(input: {
    readonly userId: string;
    readonly anonymizedEmail: string;
    readonly anonymizedName: string;
    readonly now: Date;
  }): Promise<void> {
    await this.db().transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          email: input.anonymizedEmail,
          name: input.anonymizedName,
          passwordHash: null,
          phone: null,
          cpfCnpjEncrypted: null,
          birthDate: null,
          guardianName: null,
          guardianEmail: null,
          guardianConsentAt: null,
          marketingConsentAt: null,
          anonymizedAt: input.now,
          updatedAt: input.now,
        })
        .where(eq(users.id, input.userId));

      await tx
        .update(sessions)
        .set({ revokedAt: input.now })
        .where(and(eq(sessions.userId, input.userId), isNull(sessions.revokedAt)));

      await tx.delete(oauthAccounts).where(eq(oauthAccounts.userId, input.userId));
      await tx.delete(totpCredentials).where(eq(totpCredentials.userId, input.userId));
      await tx
        .delete(emailVerificationTokens)
        .where(eq(emailVerificationTokens.userId, input.userId));
      await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, input.userId));
    });
  }
}
