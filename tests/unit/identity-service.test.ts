import { describe, expect, it } from "vitest";
import { IdentityService } from "@/application/identity/identity.service";
import type {
  AuditLogRecord,
  AuthenticatedActor,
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
} from "@/domain/ports/identity-repository.port";
import type {
  BotProtectionPort,
  EmailProviderPort,
  RateLimiterPort,
} from "@/domain/ports/security.ports";
import { createAppError, err, ok } from "@/domain/shared/result";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { Argon2idPasswordHasher } from "@/infrastructure/security/argon2-password-hasher.adapter";
import {
  computeTotpAtStep,
  Rfc6238TotpAdapter,
} from "@/infrastructure/security/rfc6238-totp.adapter";

class InMemoryIdentityRepo implements IdentityRepositoryPort {
  users = new Map<string, UserRecord>();
  sessions = new Map<string, SessionRecord>();
  oauth = new Map<string, OAuthAccountRecord>();
  emailTokens = new Map<string, TokenRecord>();
  resetTokens = new Map<string, TokenRecord>();
  totp = new Map<string, TotpCredentialRecord>();
  audits: AuditLogRecord[] = [];
  /** Simula falha na 2ª escrita do registro (gravação do token de verificação). */
  failNextVerificationToken = false;
  transactionalRegistrations = 0;

  async findUserByEmail(email: string) {
    return [...this.users.values()].find((u) => u.email === email) ?? null;
  }
  async findUserById(userId: string) {
    return this.users.get(userId) ?? null;
  }
  async createUser(input: CreateUserInput) {
    const now = new Date();
    const record: UserRecord = {
      ...input,
      phone: null,
      anonymizedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(record.id, record);
    return record;
  }
  async markEmailVerified(userId: string, verifiedAt: Date) {
    const u = this.users.get(userId);
    if (u) this.users.set(userId, { ...u, emailVerifiedAt: verifiedAt, updatedAt: verifiedAt });
  }
  async updateUserPasswordHash(userId: string, passwordHash: string, updatedAt: Date) {
    const u = this.users.get(userId);
    if (u) this.users.set(userId, { ...u, passwordHash, updatedAt });
  }
  contactEmails = new Map<string, string | null>();
  phones = new Map<string, string | null>();
  cpfEncrypted = new Map<string, string | null>();
  async getUserContactProfile(userId: string) {
    const u = this.users.get(userId);
    if (!u) return null;
    return {
      name: u.name,
      email: u.email,
      contactEmail: this.contactEmails.get(userId) ?? null,
      phone: this.phones.get(userId) ?? null,
      hasCpf: Boolean(this.cpfEncrypted.get(userId) ?? u.cpfCnpjEncrypted),
    };
  }
  async updateUserContactProfile(
    userId: string,
    input: {
      readonly name: string;
      readonly contactEmail: string | null;
      readonly phone: string | null;
      readonly cpfCnpjEncrypted?: string | null;
    },
    updatedAt: Date,
  ) {
    const u = this.users.get(userId);
    if (u) this.users.set(userId, { ...u, name: input.name, updatedAt });
    this.contactEmails.set(userId, input.contactEmail);
    this.phones.set(userId, input.phone);
    if (input.cpfCnpjEncrypted !== undefined) this.cpfEncrypted.set(userId, input.cpfCnpjEncrypted);
  }
  async createSession(input: CreateSessionInput) {
    const record: SessionRecord = { ...input, revokedAt: null, createdAt: new Date() };
    this.sessions.set(record.id, record);
    return record;
  }
  async findActiveSessionById(sessionId: string, now: Date) {
    const session = this.sessions.get(sessionId);
    if (!session || session.revokedAt || session.expiresAt <= now) return null;
    const user = this.users.get(session.userId);
    if (!user || user.anonymizedAt) return null;
    const totpCred = this.totp.get(user.id);
    return { session, user, twoFactorEnabled: Boolean(totpCred?.enabledAt) };
  }
  async revokeSession(sessionId: string, revokedAt: Date) {
    const s = this.sessions.get(sessionId);
    if (s && !s.revokedAt) this.sessions.set(sessionId, { ...s, revokedAt });
  }
  async revokeAllUserSessions(userId: string, revokedAt: Date) {
    for (const [id, s] of this.sessions.entries()) {
      if (s.userId === userId && !s.revokedAt) {
        this.sessions.set(id, { ...s, revokedAt });
      }
    }
  }
  async rotateSession(oldId: string, next: CreateSessionInput, revokedAt: Date) {
    await this.revokeSession(oldId, revokedAt);
    return this.createSession(next);
  }
  async findOAuthAccount(provider: "google", accountId: string) {
    return this.oauth.get(`${provider}:${accountId}`) ?? null;
  }
  async linkOAuthAccount(input: {
    readonly id: string;
    readonly userId: string;
    readonly provider: "google";
    readonly providerAccountId: string;
    readonly email: string;
  }) {
    const rec: OAuthAccountRecord = { ...input, createdAt: new Date() };
    this.oauth.set(`${input.provider}:${input.providerAccountId}`, rec);
    return rec;
  }
  async createEmailVerificationToken(input: CreateTokenInput) {
    this.emailTokens.set(input.tokenHash, { ...input, usedAt: null, createdAt: new Date() });
  }
  async createUserWithEmailVerificationToken(input: {
    readonly user: CreateUserInput;
    readonly token: CreateTokenInput;
  }): Promise<UserRecord> {
    this.transactionalRegistrations += 1;
    const usersSnapshot = new Map(this.users);
    const tokensSnapshot = new Map(this.emailTokens);
    try {
      const created = await this.createUser(input.user);
      if (this.failNextVerificationToken) {
        this.failNextVerificationToken = false;
        throw new Error("Falha simulada ao gravar token de verificação.");
      }
      await this.createEmailVerificationToken(input.token);
      return created;
    } catch (error) {
      this.users = usersSnapshot;
      this.emailTokens = tokensSnapshot;
      throw error;
    }
  }
  async consumeEmailVerificationToken(tokenHash: string, now: Date) {
    const t = this.emailTokens.get(tokenHash);
    if (!t || t.usedAt || t.expiresAt <= now) return null;
    const consumed = { ...t, usedAt: now };
    this.emailTokens.set(tokenHash, consumed);
    return consumed;
  }
  async createPasswordResetToken(input: CreateTokenInput) {
    this.resetTokens.set(input.tokenHash, { ...input, usedAt: null, createdAt: new Date() });
  }
  async consumePasswordResetToken(tokenHash: string, now: Date) {
    const t = this.resetTokens.get(tokenHash);
    if (!t || t.usedAt || t.expiresAt <= now) return null;
    const consumed = { ...t, usedAt: now };
    this.resetTokens.set(tokenHash, consumed);
    return consumed;
  }
  async getTotpCredential(userId: string) {
    return this.totp.get(userId) ?? null;
  }
  async upsertTotpCredential(input: {
    readonly userId: string;
    readonly secretEncrypted: string;
    readonly backupCodesHashed: readonly string[];
    readonly enabledAt: Date | null;
    readonly now: Date;
  }) {
    const rec: TotpCredentialRecord = {
      userId: input.userId,
      secretEncrypted: input.secretEncrypted,
      backupCodesHashed: input.backupCodesHashed,
      enabledAt: input.enabledAt,
      createdAt: input.now,
      updatedAt: input.now,
    };
    this.totp.set(input.userId, rec);
    return rec;
  }
  async enableTotpCredential(userId: string, enabledAt: Date) {
    const c = this.totp.get(userId);
    if (c) this.totp.set(userId, { ...c, enabledAt, updatedAt: enabledAt });
  }
  async consumeTotpBackupCode(userId: string, remaining: readonly string[], now: Date) {
    const c = this.totp.get(userId);
    if (c) this.totp.set(userId, { ...c, backupCodesHashed: remaining, updatedAt: now });
  }
  async appendAuditLog(input: AppendAuditLogInput) {
    const rec: AuditLogRecord = { ...input, createdAt: new Date() };
    this.audits.push(rec);
    return rec;
  }
  async listRecentAuditLogs(limit: number) {
    return this.audits.slice(-limit).reverse();
  }
  async collectLgpdExportData(userId: string, now: Date): Promise<LgpdExportSnapshot | null> {
    const user = this.users.get(userId);
    if (!user) return null;
    const activeSessions = [...this.sessions.values()].filter(
      (s) => s.userId === userId && !s.revokedAt && s.expiresAt > now,
    );
    return {
      user,
      oauthProviders: [...this.oauth.values()]
        .filter((o) => o.userId === userId)
        .map((o) => ({ provider: o.provider, linkedAt: o.createdAt.toISOString() })),
      activeSessionsCount: activeSessions.length,
      consentRecords: [],
      auditTrail: this.audits.filter((a) => a.actorUserId === userId),
    };
  }
  async anonymizeUserPii(input: {
    readonly userId: string;
    readonly anonymizedEmail: string;
    readonly anonymizedName: string;
    readonly now: Date;
  }) {
    const u = this.users.get(input.userId);
    if (u) {
      this.users.set(input.userId, {
        ...u,
        email: input.anonymizedEmail,
        name: input.anonymizedName,
        passwordHash: null,
        phone: null,
        birthDate: null,
        guardianName: null,
        guardianEmail: null,
        guardianConsentAt: null,
        marketingConsentAt: null,
        anonymizedAt: input.now,
        updatedAt: input.now,
      });
    }
    await this.revokeAllUserSessions(input.userId, input.now);
    this.totp.delete(input.userId);
  }
}

class InMemoryRateLimiter implements RateLimiterPort {
  private counts = new Map<string, number>();
  async checkAndConsume(input: { readonly key: string; readonly maxAttempts: number }) {
    const next = (this.counts.get(input.key) ?? 0) + 1;
    this.counts.set(input.key, next);
    if (next > input.maxAttempts) {
      return { allowed: false, retryAfterSeconds: 900 };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }
  async reset(key: string) {
    this.counts.delete(key);
  }
}

function buildFixture(options: { readonly failBot?: boolean } = {}) {
  const repo = new InMemoryIdentityRepo();
  const cipher = new AesSecretCipherAdapter({
    encryptionKey: "unit-test-encryption-key-with-32-chars",
    sessionSecret: "unit-test-session-secret-with-32-chars",
  });
  const totp = new Rfc6238TotpAdapter();
  const sentLinks: string[] = [];
  const emailProvider: EmailProviderPort = {
    async sendVerificationEmail(input) {
      sentLinks.push(input.verificationUrl);
      return ok(undefined);
    },
    async sendPasswordResetEmail(input) {
      sentLinks.push(input.resetUrl);
      return ok(undefined);
    },
  };
  const botProtection: BotProtectionPort = {
    async verifyToken() {
      return options.failBot
        ? err(createAppError("BOT_CHECK_FAILED", 403, "auth.errors.botCheckFailed"))
        : ok(undefined);
    },
  };
  let now = new Date("2026-12-26T12:00:00.000Z");
  const service = new IdentityService({
    repo,
    passwordHasher: new Argon2idPasswordHasher(),
    cipher,
    totp,
    botProtection,
    emailProvider,
    rateLimiter: new InMemoryRateLimiter(),
    clock: { now: () => now },
    appUrl: "http://localhost:3000",
    sessionTtlDays: 14,
    twoFactorIssuer: "Julia Pontes",
  });

  return {
    repo,
    service,
    sentLinks,
    setNow: (next: Date) => {
      now = next;
    },
  };
}

const CTX = { clientIp: "203.0.113.10", userAgent: "Vitest" };

describe("IdentityService — Casos de uso de autenticação, 2FA e LGPD", () => {
  it("cadastra aluno, envia token descartável de verificação e bloqueia reutilização", async () => {
    const { service, sentLinks } = buildFixture();
    const reg = await service.register(
      {
        name: "Bianca Rossi",
        email: "Bianca@Exemplo.com",
        password: "DanteAlighieri2026",
        cpf: "52998224725",
        preferredLocale: "it",
        acceptedTerms: true,
        birthDate: "1990-05-10",
        marketingOptIn: false,
      },
      CTX,
    );

    expect(reg.ok).toBe(true);
    expect(sentLinks).toHaveLength(1);
    const token = new URL(sentLinks[0]!).searchParams.get("token")!;
    expect(token.length).toBeGreaterThan(20);

    const firstVerify = await service.verifyEmail(token, CTX);
    expect(firstVerify.ok).toBe(true);

    // Reutilização do mesmo token deve falhar
    const replay = await service.verifyEmail(token, CTX);
    expect(replay.ok).toBe(false);
  });

  it("aplica rate limit após 5 tentativas falhas de login e bloqueia com 429", async () => {
    const { service } = buildFixture();
    await service.register(
      {
        name: "Lucas Silva",
        email: "lucas@exemplo.com",
        password: "SenhaForte2026!",
        cpf: "52998224725",
        preferredLocale: "pt",
        acceptedTerms: true,
        birthDate: "1990-05-10",
        marketingOptIn: false,
      },
      CTX,
    );

    for (let i = 0; i < 5; i += 1) {
      const attempt = await service.loginWithPassword(
        { email: "lucas@exemplo.com", password: "Errada2026!" },
        CTX,
      );
      expect(attempt.ok).toBe(false);
      if (!attempt.ok) expect(attempt.error.code).toBe("UNAUTHORIZED");
    }

    const blocked = await service.loginWithPassword(
      { email: "lucas@exemplo.com", password: "SenhaForte2026!" },
      CTX,
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe("RATE_LIMITED");
      expect(blocked.error.httpStatus).toBe(429);
    }
  });

  it("rejeita cadastro/login quando verificação anti-bot falha", async () => {
    const { service } = buildFixture({ failBot: true });
    const res = await service.loginWithPassword(
      { email: "bot@exemplo.com", password: "QualquerSenha2026" },
      CTX,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe("BOT_CHECK_FAILED");
  });

  it("ativa 2FA em ADMIN, rotaciona ID da sessão na elevação e consome código de recuperação 1 única vez", async () => {
    const { repo, service } = buildFixture();
    const reg = await service.register(
      {
        name: "Júlia Pontes",
        email: "julia@exemplo.com",
        password: "MestradoUSP2026!",
        cpf: "52998224725",
        preferredLocale: "pt",
        acceptedTerms: true,
        birthDate: "1990-05-10",
        marketingOptIn: false,
      },
      CTX,
    );
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    // Promove para ADMIN no repositório de teste
    const user = repo.users.get(reg.data.user.id)!;
    repo.users.set(user.id, { ...user, role: "ADMIN" });

    const actorBefore2fa = await service.resolveSession(reg.data.rawSessionToken);
    // Sem 2FA, ADMIN recebe TWO_FACTOR_REQUIRED ao tentar ler auditoria
    const blockedAdmin = await service.listAuditLogsForAdmin(actorBefore2fa);
    expect(blockedAdmin.ok).toBe(false);
    if (!blockedAdmin.ok) expect(blockedAdmin.error.code).toBe("TWO_FACTOR_REQUIRED");

    const setup = await service.setupTotp(actorBefore2fa, CTX);
    expect(setup.ok).toBe(true);
    if (!setup.ok) return;

    // Decodifica Base32 manualmente via helper de teste para gerar código válido no instante fixo
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let bits = 0;
    let value = 0;
    const rawBytes: number[] = [];
    for (const ch of setup.data.manualKey) {
      value = (value << 5) | alphabet.indexOf(ch);
      bits += 5;
      if (bits >= 8) {
        rawBytes.push((value >>> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }
    const step = Math.floor(new Date("2026-12-26T12:00:00.000Z").getTime() / 1000 / 30);
    const validCode = computeTotpAtStep(Buffer.from(rawBytes), step);

    const verified = await service.verifyTotp(actorBefore2fa, validCode, CTX);
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;

    // Sessão antiga deve ter sido revogada e substituída por um novo token
    expect(verified.data.rawSessionToken).not.toBe(reg.data.rawSessionToken);
    expect(await service.resolveSession(reg.data.rawSessionToken)).toBeNull();

    const actorAfter2fa = await service.resolveSession(verified.data.rawSessionToken);
    const allowedAdmin = await service.listAuditLogsForAdmin(actorAfter2fa);
    expect(allowedAdmin.ok).toBe(true);

    // Novo login + uso de backup code (deve funcionar 1 vez e falhar na 2ª)
    const login2 = await service.loginWithPassword(
      { email: "julia@exemplo.com", password: "MestradoUSP2026!" },
      CTX,
    );
    expect(login2.ok).toBe(true);
    if (!login2.ok) return;
    expect(login2.data.requiresTwoFactor).toBe(true);

    const actorLogin2 = await service.resolveSession(login2.data.rawSessionToken);
    const firstBackup = setup.data.backupCodes[0]!;
    const backupUse = await service.verifyTotp(actorLogin2, firstBackup, CTX);
    expect(backupUse.ok).toBe(true);
    if (backupUse.ok) expect(backupUse.data.usedBackupCode).toBe(true);

    const actorAfterBackup = await service.resolveSession(
      backupUse.ok ? backupUse.data.rawSessionToken : undefined,
    );
    const backupReplay = await service.verifyTotp(actorAfterBackup, firstBackup, CTX);
    expect(backupReplay.ok).toBe(false);
  });

  it("executa exportação LGPD sem segredos e anonimização com reautenticação obrigatória", async () => {
    const { repo, service } = buildFixture();
    const reg = await service.register(
      {
        name: "Marco Conti",
        email: "marco@exemplo.it",
        password: "Letteratura2026!",
        cpf: "52998224725",
        preferredLocale: "it",
        acceptedTerms: true,
        birthDate: "1995-08-20",
        marketingOptIn: true,
      },
      CTX,
    );
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    const actor = await service.resolveSession(reg.data.rawSessionToken);
    const exported = await service.exportPersonalData(actor, CTX);
    expect(exported.ok).toBe(true);
    if (exported.ok) {
      expect(exported.data.account.email).toBe("marco@exemplo.it");
      expect(exported.data.account.birthDate).toBe("1995-08-20");
      expect(exported.data.account.guardianConsentAt).toBeNull();
      expect(JSON.stringify(exported.data)).not.toContain("argon2id");
    }

    // Sem senha atual deve recusar
    const noPwd = await service.anonymizeAccount(actor, { confirmationPhrase: "ELIMINA" }, CTX);
    expect(noPwd.ok).toBe(false);

    // Com frase e senha corretas, anonimiza preservando ID e revogando sessão
    const deleted = await service.anonymizeAccount(
      actor,
      { confirmationPhrase: "ELIMINA", currentPassword: "Letteratura2026!" },
      CTX,
    );
    expect(deleted.ok).toBe(true);
    expect(await service.resolveSession(reg.data.rawSessionToken)).toBeNull();

    const scrubbed = repo.users.get(reg.data.user.id)!;
    expect(scrubbed.anonymizedAt).not.toBeNull();
    expect(scrubbed.email).toBe(`anonymized+${reg.data.user.id}@redacted.invalid`);
    expect(scrubbed.passwordHash).toBeNull();
  });

  it("register grava usuário + token de verificação em transação única e reverte o usuário se a 2ª escrita falhar (issue #35)", async () => {
    const { repo, service, sentLinks } = buildFixture();
    repo.failNextVerificationToken = true;

    await expect(
      service.register(
        {
          name: "Pietro Verdi",
          email: "pietro@exemplo.it",
          password: "DivinaCommedia2026!",
          cpf: "52998224725",
          preferredLocale: "it",
          acceptedTerms: true,
          birthDate: "1990-05-10",
          marketingOptIn: false,
        },
        CTX,
      ),
    ).rejects.toThrow(/token de verificação/u);

    // Uma única operação transacional: nada de `createUser` + token em escritas separadas.
    expect(repo.transactionalRegistrations).toBe(1);
    expect(repo.users.size).toBe(0);
    expect(repo.emailTokens.size).toBe(0);
    expect(sentLinks).toHaveLength(0);
  });

  it("bloqueia cadastro de menor de 18 anos sem consentimento de responsável (juliapontes#41)", async () => {
    const { repo, service } = buildFixture();

    const res = await service.register(
      {
        name: "Ana Menor",
        email: "ana.menor@exemplo.com",
        password: "SenhaForte2026!",
        cpf: "52998224725",
        preferredLocale: "pt",
        acceptedTerms: true,
        birthDate: "2012-06-10", // 14 anos no relógio fixo de 26/12/2026
        marketingOptIn: false,
      },
      CTX,
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("VALIDATION_ERROR");
      expect(res.error.httpStatus).toBe(400);
      expect(res.error.messageKey).toBe("auth.errors.guardianConsentRequired");
    }
    expect(repo.users.size).toBe(0);
  });

  it("aceita cadastro de menor com consentimento do responsável e persiste os dados de guarda (juliapontes#41)", async () => {
    const { repo, service } = buildFixture();

    const res = await service.register(
      {
        name: "Ana Menor",
        email: "Ana.Menor@Exemplo.com",
        password: "SenhaForte2026!",
        cpf: "52998224725",
        preferredLocale: "pt",
        acceptedTerms: true,
        birthDate: "2012-06-10",
        guardianConsent: true,
        guardianName: "Maria Souza",
        guardianEmail: "Maria@Exemplo.com",
        marketingOptIn: false,
      },
      CTX,
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const user = repo.users.get(res.data.user.id)!;
    expect(user.birthDate).toBe("2012-06-10");
    expect(user.guardianName).toBe("Maria Souza");
    expect(user.guardianEmail).toBe("maria@exemplo.com");
    expect(user.guardianConsentAt?.toISOString()).toBe("2026-12-26T12:00:00.000Z");
    expect(repo.audits.at(-1)?.metadataSafe).toMatchObject({ minor: true, guardianConsent: true });
  });

  it("bloqueia cadastro abaixo da idade mínima mesmo com consentimento de responsável (juliapontes#41)", async () => {
    const { repo, service } = buildFixture();

    const res = await service.register(
      {
        name: "Criança Teste",
        email: "crianca@exemplo.com",
        password: "SenhaForte2026!",
        cpf: "52998224725",
        preferredLocale: "pt",
        acceptedTerms: true,
        birthDate: "2016-01-01", // 10 anos no relógio fixo
        guardianConsent: true,
        guardianName: "Maria Souza",
        guardianEmail: "maria@exemplo.com",
        marketingOptIn: false,
      },
      CTX,
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("VALIDATION_ERROR");
      expect(res.error.httpStatus).toBe(400);
      expect(res.error.messageKey).toBe("auth.errors.minimumAgeRequired");
    }
    expect(repo.users.size).toBe(0);
  });

  it("cadastro de maior de idade dispensa responsável e não persiste dados de guarda (juliapontes#41)", async () => {
    const { repo, service } = buildFixture();

    const res = await service.register(
      {
        name: "Bruno Adulto",
        email: "bruno.adulto@exemplo.com",
        password: "SenhaForte2026!",
        cpf: "52998224725",
        preferredLocale: "pt",
        acceptedTerms: true,
        birthDate: "1990-05-10",
        guardianConsent: true,
        guardianName: "Ignorado",
        guardianEmail: "ignorado@exemplo.com",
        marketingOptIn: false,
      },
      CTX,
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const user = repo.users.get(res.data.user.id)!;
    expect(user.birthDate).toBe("1990-05-10");
    expect(user.guardianName).toBeNull();
    expect(user.guardianEmail).toBeNull();
    expect(user.guardianConsentAt).toBeNull();
    expect(repo.audits.at(-1)?.metadataSafe).toMatchObject({ minor: false, guardianConsent: false });
  });

  it("rejeita cadastro com data de nascimento inválida ou implausível (juliapontes#41)", async () => {
    const { repo, service } = buildFixture();

    for (const birthDate of ["2026-02-31", "2030-01-01", "1890-01-01", "10/05/1990"]) {
      const res = await service.register(
        {
          name: "Pessoa Teste",
          email: "pessoa.teste@exemplo.com",
          password: "SenhaForte2026!",
          cpf: "52998224725",
          preferredLocale: "pt",
          acceptedTerms: true,
          birthDate,
          marketingOptIn: false,
        },
        CTX,
      );
      expect(res.ok, birthDate).toBe(false);
      if (!res.ok) expect(res.error.messageKey).toBe("auth.errors.invalidBirthDate");
    }
    expect(repo.users.size).toBe(0);
  });
});


describe("IdentityService — perfil de contato (item 7 do PO)", () => {
  it("atualiza nome, e-mail de contato e telefone do próprio usuário e registra auditoria", async () => {
    const { service, repo } = buildFixture();
    const reg = await service.register(
      {
        name: "Clara Souza",
        email: "clara@exemplo.com",
        password: "SenhaForte2026!",
        cpf: "52998224725",
        preferredLocale: "pt",
        acceptedTerms: true,
        birthDate: "1990-05-10",
        marketingOptIn: false,
      },
      CTX,
    );
    if (!reg.ok) throw new Error("registro falhou");
    const user = repo.users.get(reg.data.user.id);
    if (!user) throw new Error("usuário ausente no repositório em memória");
    const actor: AuthenticatedActor = {
      sessionId: "sessao-teste",
      twoFactorEnabled: false,
      twoFactorVerifiedAt: null,
      user,
    };

    const res = await service.updateProfile(
      actor,
      { name: "Clara Souza Lima", contactEmail: "contato@clara.com", phone: "+55 11 99999-0000" },
      CTX,
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.name).toBe("Clara Souza Lima");
    expect(res.data.contactEmail).toBe("contato@clara.com");
    expect(res.data.phone).toBe("+55 11 99999-0000");
    expect(repo.audits.some((a) => a.action === "PROFILE_UPDATED")).toBe(true);

    const cleared = await service.updateProfile(
      actor,
      { name: "Clara Souza Lima", contactEmail: null, phone: "" },
      CTX,
    );
    expect(cleared.ok).toBe(true);
    if (cleared.ok) {
      expect(cleared.data.contactEmail).toBeNull();
      expect(cleared.data.phone).toBeNull();
    }
  });

  it("nega atualização para ator ausente (401)", async () => {
    const { service } = buildFixture();
    const res = await service.updateProfile(null, { name: "Sem Sessão" }, CTX);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe("UNAUTHORIZED");
  });
});

describe("IdentityService — usuário desativado pelo admin (item 5 do PO)", () => {
  it("não loga e não resolve a sessão quando disabledAt está preenchido", async () => {
    const { service, repo } = buildFixture();
    const reg = await service.register(
      {
        name: "Aluno Bloqueado",
        email: "bloqueio@exemplo.com",
        password: "SenhaForte2026!",
        cpf: "52998224725",
        preferredLocale: "pt",
        acceptedTerms: true,
        birthDate: "1990-05-10",
        marketingOptIn: false,
      },
      CTX,
    );
    if (!reg.ok) throw new Error("registro falhou");
    const user = repo.users.get(reg.data.user.id);
    if (!user) throw new Error("usuário ausente no repositório em memória");
    repo.users.set(user.id, { ...user, disabledAt: new Date() });

    const login = await service.loginWithPassword(
      { email: "bloqueio@exemplo.com", password: "SenhaForte2026!" },
      CTX,
    );
    expect(login.ok).toBe(false);
    if (!login.ok) expect(login.error.code).toBe("UNAUTHORIZED");

    expect(await service.resolveSession(reg.data.rawSessionToken)).toBeNull();
  });
});
