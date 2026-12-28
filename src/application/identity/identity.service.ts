import { isValidCpfOrCnpj, stripDocumentDigits } from "@/domain/billing/cpf-cnpj";
import { assessRegistrationAge } from "@/domain/identity/age-policy";
import { normalizeEmail, validatePasswordStrength } from "@/domain/identity/password-policy";
import { assertPermission } from "@/domain/identity/rbac";
import {
  toPublicUserProfile,
  type AuditLogRecord,
  type AuthenticatedActor,
  type PublicUserProfile,
  type SupportedLocale,
} from "@/domain/identity/types";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { IdentityRepositoryPort, UserContactProfile } from "@/domain/ports/identity-repository.port";
import type {
  BotProtectionPort,
  EmailProviderPort,
  OAuthUserProfile,
  PasswordHasherPort,
  RateLimiterPort,
  SecretCipherPort,
  TotpProviderPort,
} from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import type {
  ConfirmPasswordResetDto,
  LgpdDeleteAccountDto,
  LoginWithPasswordDto,
  RegisterUserDto,
  RequestPasswordResetDto,
  UpdateProfileDto,
} from "@/application/contracts/identity.contracts";

const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

const LOGIN_RATE_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_RATE_LOCKOUT_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS_PER_EMAIL = 5;
const LOGIN_MAX_ATTEMPTS_PER_IP = 20;

const TOTP_RATE_WINDOW_MS = 10 * 60 * 1000;
const TOTP_RATE_LOCKOUT_MS = 15 * 60 * 1000;
const TOTP_MAX_ATTEMPTS = 5;

const REGISTER_RATE_WINDOW_MS = 15 * 60 * 1000;
const REGISTER_RATE_LOCKOUT_MS = 15 * 60 * 1000;
const REGISTER_MAX_ATTEMPTS_PER_IP = 10;

const DELETE_CONFIRMATION_PHRASES = new Set(["EXCLUIR", "ELIMINA"]);

/**
 * Contexto de requisição sanitizado entregue pela camada HTTP aos casos de uso.
 */
export interface RequestContext {
  readonly clientIp: string;
  readonly userAgent: string | null;
}

export interface AuthSessionResult {
  readonly user: PublicUserProfile;
  readonly rawSessionToken: string;
  readonly sessionExpiresAt: Date;
  readonly requiresTwoFactor: boolean;
}

export interface TotpSetupResult {
  readonly otpAuthUri: string;
  readonly qrSvg: string;
  readonly manualKey: string;
  readonly backupCodes: readonly string[];
}

export interface LgpdExportPayload {
  readonly exportedAtUtc: string;
  readonly policyNotice: string;
  readonly account: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
    readonly role: string;
    readonly preferredLocale: SupportedLocale;
    readonly emailVerifiedAt: string | null;
    readonly birthDate: string | null;
    readonly guardianConsentAt: string | null;
    readonly acceptedTermsAt: string | null;
    readonly marketingConsentAt: string | null;
    readonly createdAt: string;
  };
  readonly linkedSignInProviders: readonly {
    readonly provider: string;
    readonly linkedAt: string;
  }[];
  readonly activeSessionsCount: number;
  readonly consentHistory: readonly {
    readonly policyVersion: string;
    readonly locale: SupportedLocale;
    readonly externalMediaAccepted: boolean;
    readonly analyticsAccepted: boolean;
    readonly marketingAccepted: boolean;
    readonly decidedAt: string;
  }[];
  readonly securityActivity: readonly {
    readonly action: string;
    readonly resourceType: string;
    readonly createdAt: string;
  }[];
}

export interface IdentityServiceDeps {
  readonly repo: IdentityRepositoryPort;
  readonly passwordHasher: PasswordHasherPort;
  readonly cipher: SecretCipherPort;
  readonly totp: TotpProviderPort;
  readonly botProtection: BotProtectionPort;
  readonly emailProvider: EmailProviderPort;
  readonly rateLimiter: RateLimiterPort;
  readonly clock: ClockPort;
  readonly appUrl: string;
  readonly sessionTtlDays: number;
  readonly twoFactorIssuer: string;
}

/**
 * Casos de uso do módulo `identity` (Arquitetura Hexagonal).
 * Toda verificação de autenticação, RBAC, 2FA obrigatório para `ADMIN`, rotação de sessão,
 * proteção contra força bruta, auditoria e direitos LGPD é aplicada aqui (nunca só em middleware).
 */
export class IdentityService {
  constructor(private readonly deps: IdentityServiceDeps) {}

  private hashIp(clientIp: string): string {
    return this.deps.cipher.hmacHex(`ip:${clientIp || "unknown"}`);
  }

  private computeSessionExpiry(now: Date): Date {
    return new Date(now.getTime() + this.deps.sessionTtlDays * 24 * 60 * 60 * 1000);
  }

  private async issueNewSession(params: {
    readonly userId: string;
    readonly twoFactorVerifiedAt: Date | null;
    readonly ctx: RequestContext;
    readonly now: Date;
  }): Promise<{ readonly rawSessionToken: string; readonly expiresAt: Date }> {
    const rawSessionToken = this.deps.cipher.generateOpaqueToken(32);
    const sessionIdHash = this.deps.cipher.sha256Hex(rawSessionToken);
    const expiresAt = this.computeSessionExpiry(params.now);

    await this.deps.repo.createSession({
      id: sessionIdHash,
      userId: params.userId,
      expiresAt,
      twoFactorVerifiedAt: params.twoFactorVerifiedAt,
      ipHash: this.hashIp(params.ctx.clientIp),
      userAgent: params.ctx.userAgent ? params.ctx.userAgent.slice(0, 256) : null,
    });

    return { rawSessionToken, expiresAt };
  }

  /**
   * Cadastro de nova conta (`STUDENT`) com Argon2id, verificação de e-mail e Turnstile.
   */
  async register(
    input: RegisterUserDto,
    ctx: RequestContext,
  ): Promise<Result<AuthSessionResult, AppError>> {
    const now = this.deps.clock.now();

    const ipRate = await this.deps.rateLimiter.checkAndConsume({
      key: `register:ip:${ctx.clientIp}`,
      maxAttempts: REGISTER_MAX_ATTEMPTS_PER_IP,
      windowMs: REGISTER_RATE_WINDOW_MS,
      lockoutMs: REGISTER_RATE_LOCKOUT_MS,
      now,
    });
    if (!ipRate.allowed) {
      return err(
        createAppError("RATE_LIMITED", 429, "auth.errors.rateLimited", {
          retryAfterSeconds: ipRate.retryAfterSeconds,
        }),
      );
    }

    const botCheck = await this.deps.botProtection.verifyToken({
      token: input.turnstileToken,
      remoteIp: ctx.clientIp,
    });
    if (!botCheck.ok) {
      return botCheck;
    }

    const strengthResult = validatePasswordStrength(input.password);
    if (!strengthResult.ok) {
      return strengthResult;
    }

    // LGPD art. 14 / GDPR art. 8: idade mínima bloqueia o cadastro; 13–17 exige consentimento
    // destacado de responsável legal (validado aqui com o relógio injetado, nunca só na UI/schema).
    const ageGate = assessRegistrationAge(input.birthDate, now);
    if (!ageGate.ok) {
      return ageGate;
    }

    if (!isValidCpfOrCnpj(input.cpf)) {
      return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.cpfInvalid"));
    }
    const cleanCpf = stripDocumentDigits(input.cpf);

    const isMinor = ageGate.data.isMinor;
    const guardianName = isMinor ? (input.guardianName?.trim() ?? "") : "";
    const guardianEmail =
      isMinor && input.guardianEmail ? normalizeEmail(input.guardianEmail) : "";
    if (
      isMinor &&
      (input.guardianConsent !== true || guardianName.length < 2 || guardianEmail.length === 0)
    ) {
      return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.guardianConsentRequired"));
    }

    const email = normalizeEmail(input.email);
    const existing = await this.deps.repo.findUserByEmail(email);
    if (existing) {
      return err(createAppError("VALIDATION_ERROR", 409, "auth.errors.emailAlreadyRegistered"));
    }

    const userId = generateUuidV7(now.getTime());
    const passwordHash = await this.deps.passwordHasher.hash(input.password);
    const rawVerifyToken = this.deps.cipher.generateOpaqueToken(32);
    const tokenHash = this.deps.cipher.sha256Hex(rawVerifyToken);

    // Usuário + token de verificação em UMA transação: se o token falhar, o usuário é revertido (#35).
    const user = await this.deps.repo.createUserWithEmailVerificationToken({
      user: {
        id: userId,
        email,
        name: input.name.trim(),
        passwordHash,
        role: "STUDENT",
        preferredLocale: input.preferredLocale,
        emailVerifiedAt: null,
        acceptedTermsAt: now,
        marketingConsentAt: input.marketingOptIn ? now : null,
        birthDate: input.birthDate.trim(),
        cpfCnpjEncrypted: this.deps.cipher.encrypt(cleanCpf),
        guardianName: isMinor ? guardianName : null,
        guardianEmail: isMinor ? guardianEmail : null,
        guardianConsentAt: isMinor ? now : null,
      },
      token: {
        id: generateUuidV7(now.getTime()),
        userId,
        tokenHash,
        expiresAt: new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS),
      },
    });

    const verifyPath = input.preferredLocale === "it" ? "/it/verificar-email" : "/pt/verificar-email";
    const verificationUrl = `${this.deps.appUrl.replace(/\/+$/u, "")}${verifyPath}?token=${encodeURIComponent(rawVerifyToken)}`;

    // Envio best-effort: não bloqueia a criação da conta se o provedor externo oscilar momentaneamente
    await this.deps.emailProvider.sendVerificationEmail({
      toEmail: user.email,
      recipientName: user.name,
      verificationUrl,
      locale: user.preferredLocale,
    });

    const { rawSessionToken, expiresAt } = await this.issueNewSession({
      userId: user.id,
      twoFactorVerifiedAt: null,
      ctx,
      now,
    });

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(now.getTime()),
      actorUserId: user.id,
      action: "USER_REGISTERED",
      resourceType: "user",
      resourceId: user.id,
      metadataSafe: {
        locale: user.preferredLocale,
        marketingOptIn: input.marketingOptIn,
        minor: isMinor,
        guardianConsent: isMinor,
      },
      ipHash: this.hashIp(ctx.clientIp),
    });

    return ok(
      Object.freeze({
        user: toPublicUserProfile(user, false),
        rawSessionToken,
        sessionExpiresAt: expiresAt,
        requiresTwoFactor: false,
      }),
    );
  }

  /**
   * Confirma o endereço de e-mail consumindo o token descartável.
   */
  async verifyEmail(rawToken: string, ctx: RequestContext): Promise<Result<{ readonly verified: true }, AppError>> {
    const now = this.deps.clock.now();
    const tokenHash = this.deps.cipher.sha256Hex(rawToken.trim());
    const consumed = await this.deps.repo.consumeEmailVerificationToken(tokenHash, now);

    if (!consumed) {
      return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidOrExpiredToken"));
    }

    await this.deps.repo.markEmailVerified(consumed.userId, now);
    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(now.getTime()),
      actorUserId: consumed.userId,
      action: "EMAIL_VERIFIED",
      resourceType: "user",
      resourceId: consumed.userId,
      metadataSafe: {},
      ipHash: this.hashIp(ctx.clientIp),
    });

    return ok({ verified: true });
  }

  /**
   * Login com e-mail e senha (Argon2id + rate limit por e-mail e IP + Turnstile + sessão nova).
   */
  async loginWithPassword(
    input: LoginWithPasswordDto,
    ctx: RequestContext,
  ): Promise<Result<AuthSessionResult, AppError>> {
    const now = this.deps.clock.now();
    const email = normalizeEmail(input.email);

    const [ipRate, emailRate] = await Promise.all([
      this.deps.rateLimiter.checkAndConsume({
        key: `login:ip:${ctx.clientIp}`,
        maxAttempts: LOGIN_MAX_ATTEMPTS_PER_IP,
        windowMs: LOGIN_RATE_WINDOW_MS,
        lockoutMs: LOGIN_RATE_LOCKOUT_MS,
        now,
      }),
      this.deps.rateLimiter.checkAndConsume({
        key: `login:email:${email}`,
        maxAttempts: LOGIN_MAX_ATTEMPTS_PER_EMAIL,
        windowMs: LOGIN_RATE_WINDOW_MS,
        lockoutMs: LOGIN_RATE_LOCKOUT_MS,
        now,
      }),
    ]);

    if (!ipRate.allowed || !emailRate.allowed) {
      return err(
        createAppError("RATE_LIMITED", 429, "auth.errors.rateLimited", {
          retryAfterSeconds: Math.max(ipRate.retryAfterSeconds, emailRate.retryAfterSeconds),
        }),
      );
    }

    const botCheck = await this.deps.botProtection.verifyToken({
      token: input.turnstileToken,
      remoteIp: ctx.clientIp,
    });
    if (!botCheck.ok) {
      return botCheck;
    }

    const user = await this.deps.repo.findUserByEmail(email);
    if (
      !user ||
      !user.passwordHash ||
      user.anonymizedAt !== null ||
      (user.disabledAt ?? null) !== null
    ) {
      return err(createAppError("UNAUTHORIZED", 401, "auth.errors.invalidCredentials"));
    }

    const validPassword = await this.deps.passwordHasher.verify(input.password, user.passwordHash);
    if (!validPassword) {
      await this.deps.repo.appendAuditLog({
        id: generateUuidV7(now.getTime()),
        actorUserId: user.id,
        action: "USER_LOGIN_FAILED",
        resourceType: "session",
        resourceId: null,
        metadataSafe: { method: "password" },
        ipHash: this.hashIp(ctx.clientIp),
      });
      return err(createAppError("UNAUTHORIZED", 401, "auth.errors.invalidCredentials"));
    }

    await this.deps.rateLimiter.reset(`login:email:${email}`);

    const totpCred = await this.deps.repo.getTotpCredential(user.id);
    const twoFactorEnabled = Boolean(totpCred && totpCred.enabledAt !== null);

    // Nova sessão gerada do zero no login (previne fixação de sessão)
    const { rawSessionToken, expiresAt } = await this.issueNewSession({
      userId: user.id,
      twoFactorVerifiedAt: null,
      ctx,
      now,
    });

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(now.getTime()),
      actorUserId: user.id,
      action: "USER_LOGIN_PASSWORD",
      resourceType: "session",
      resourceId: null,
      metadataSafe: { role: user.role, twoFactorPending: user.role === "ADMIN" || twoFactorEnabled },
      ipHash: this.hashIp(ctx.clientIp),
    });

    return ok(
      Object.freeze({
        user: toPublicUserProfile(user, twoFactorEnabled),
        rawSessionToken,
        sessionExpiresAt: expiresAt,
        requiresTwoFactor: user.role === "ADMIN" || twoFactorEnabled,
      }),
    );
  }

  /**
   * Conclui autenticação federada via Google OAuth (PKCE), criando ou vinculando conta verificada.
   */
  async loginWithGoogleProfile(
    profile: OAuthUserProfile,
    locale: SupportedLocale,
    ctx: RequestContext,
  ): Promise<Result<AuthSessionResult, AppError>> {
    if (!profile.emailVerified) {
      return err(createAppError("UNAUTHORIZED", 401, "auth.errors.googleEmailUnverified"));
    }

    const now = this.deps.clock.now();
    const email = normalizeEmail(profile.email);
    const existingLink = await this.deps.repo.findOAuthAccount("google", profile.providerAccountId);

    let user = existingLink ? await this.deps.repo.findUserById(existingLink.userId) : null;

    if (!user) {
      user = await this.deps.repo.findUserByEmail(email);
      if (user && (user.anonymizedAt !== null || (user.disabledAt ?? null) !== null)) {
        return err(createAppError("UNAUTHORIZED", 401, "auth.errors.invalidCredentials"));
      }

      if (!user) {
        user = await this.deps.repo.createUser({
          id: generateUuidV7(now.getTime()),
          email,
          name: profile.name.trim() || "Estudante",
          passwordHash: null,
          role: "STUDENT",
          preferredLocale: locale,
          emailVerifiedAt: now,
          acceptedTermsAt: now,
          marketingConsentAt: null,
          birthDate: null,
          guardianName: null,
          guardianEmail: null,
          guardianConsentAt: null,
        });
      } else if (user.emailVerifiedAt === null) {
        await this.deps.repo.markEmailVerified(user.id, now);
        user = Object.freeze({ ...user, emailVerifiedAt: now });
      }

      await this.deps.repo.linkOAuthAccount({
        id: generateUuidV7(now.getTime()),
        userId: user.id,
        provider: "google",
        providerAccountId: profile.providerAccountId,
        email,
      });
    } else if (user.anonymizedAt !== null || (user.disabledAt ?? null) !== null) {
      return err(createAppError("UNAUTHORIZED", 401, "auth.errors.invalidCredentials"));
    }

    const totpCred = await this.deps.repo.getTotpCredential(user.id);
    const twoFactorEnabled = Boolean(totpCred && totpCred.enabledAt !== null);

    const { rawSessionToken, expiresAt } = await this.issueNewSession({
      userId: user.id,
      twoFactorVerifiedAt: null,
      ctx,
      now,
    });

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(now.getTime()),
      actorUserId: user.id,
      action: "USER_LOGIN_GOOGLE",
      resourceType: "session",
      resourceId: null,
      metadataSafe: { role: user.role },
      ipHash: this.hashIp(ctx.clientIp),
    });

    return ok(
      Object.freeze({
        user: toPublicUserProfile(user, twoFactorEnabled),
        rawSessionToken,
        sessionExpiresAt: expiresAt,
        requiresTwoFactor: user.role === "ADMIN" || twoFactorEnabled,
      }),
    );
  }

  /**
   * Resolve ator autenticado a partir do token opaco de sessão do cookie `HttpOnly`.
   */
  async resolveSession(rawSessionToken: string | undefined): Promise<AuthenticatedActor | null> {
    if (!rawSessionToken || rawSessionToken.length < 24) {
      return null;
    }

    const sessionIdHash = this.deps.cipher.sha256Hex(rawSessionToken);
    const active = await this.deps.repo.findActiveSessionById(sessionIdHash, this.deps.clock.now());
    if (
      !active ||
      active.user.anonymizedAt !== null ||
      (active.user.disabledAt ?? null) !== null
    ) {
      return null;
    }

    return Object.freeze({
      sessionId: active.session.id,
      user: active.user,
      twoFactorEnabled: active.twoFactorEnabled,
      twoFactorVerifiedAt: active.session.twoFactorVerifiedAt,
    });
  }

  /**
   * Encerra a sessão atual no banco e registra auditoria.
   */
  async logout(rawSessionToken: string | undefined, ctx: RequestContext): Promise<Result<void, AppError>> {
    if (!rawSessionToken) {
      return ok(undefined);
    }

    const now = this.deps.clock.now();
    const sessionIdHash = this.deps.cipher.sha256Hex(rawSessionToken);
    const existing = await this.deps.repo.findActiveSessionById(sessionIdHash, now);
    await this.deps.repo.revokeSession(sessionIdHash, now);

    if (existing) {
      await this.deps.repo.appendAuditLog({
        id: generateUuidV7(now.getTime()),
        actorUserId: existing.user.id,
        action: "USER_LOGOUT",
        resourceType: "session",
        resourceId: null,
        metadataSafe: {},
        ipHash: this.hashIp(ctx.clientIp),
      });
    }

    return ok(undefined);
  }

  /**
   * Lê o perfil de contato do próprio usuário autenticado (tela `/conta`).
   *
   * @param actor Ator autenticado; exige `account:read_self`.
   * @returns Nome, e-mail de login, e-mail de contato e telefone.
   * @throws Nunca lança — falhas de RBAC retornam `err`.
   */
  async getContactProfile(
    actor: AuthenticatedActor | null,
  ): Promise<Result<UserContactProfile, AppError>> {
    const auth = assertPermission(actor, "account:read_self");
    if (!auth.ok) return auth;

    const profile = await this.deps.repo.getUserContactProfile(auth.data.user.id);
    if (!profile) {
      return err(createAppError("UNAUTHORIZED", 401, "auth.errors.unauthenticated"));
    }
    return ok(profile);
  }

  /**
   * Atualiza o perfil de contato do próprio usuário (alunos e usuários gratuitos):
   * nome, e-mail de contato e telefone. O e-mail de login (`users.email`) não muda aqui.
   *
   * @param actor Ator autenticado; exige `account:read_self`.
   * @param input `name` obrigatório; `contactEmail`/`phone` aceitam `null`/vazio para limpar.
   * @param ctx Contexto da requisição (auditoria com IP hash).
   * @returns Perfil atualizado.
   * @throws Nunca lança — falhas de RBAC retornam `err`.
   */
  async updateProfile(
    actor: AuthenticatedActor | null,
    input: UpdateProfileDto,
    ctx: RequestContext,
  ): Promise<Result<UserContactProfile, AppError>> {
    const auth = assertPermission(actor, "account:read_self");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const name = input.name.trim();
    const rawContactEmail = input.contactEmail?.trim() ?? "";
    const contactEmail = rawContactEmail.length > 0 ? normalizeEmail(rawContactEmail) : null;
    const rawPhone = input.phone?.trim() ?? "";
    const phone = rawPhone.length > 0 ? rawPhone : null;

    const currentProfile = await this.deps.repo.getUserContactProfile(auth.data.user.id);
    const rawCpf = input.cpf?.trim() ?? "";
    if (!currentProfile?.hasCpf && rawCpf.length === 0) {
      return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.cpfRequired"));
    }
    let cpfCnpjEncrypted: string | undefined;
    if (rawCpf.length > 0) {
      if (!isValidCpfOrCnpj(rawCpf)) {
        return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.cpfInvalid"));
      }
      cpfCnpjEncrypted = this.deps.cipher.encrypt(stripDocumentDigits(rawCpf));
    }

    await this.deps.repo.updateUserContactProfile(
      auth.data.user.id,
      {
        name,
        contactEmail,
        phone,
        ...(cpfCnpjEncrypted !== undefined ? { cpfCnpjEncrypted } : {}),
      },
      now,
    );
    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(now.getTime()),
      actorUserId: auth.data.user.id,
      action: "PROFILE_UPDATED",
      resourceType: "user",
      resourceId: auth.data.user.id,
      metadataSafe: { hasContactEmail: contactEmail !== null, hasPhone: phone !== null },
      ipHash: this.hashIp(ctx.clientIp),
    });

    const updated = await this.deps.repo.getUserContactProfile(auth.data.user.id);
    if (!updated) {
      return err(createAppError("UNAUTHORIZED", 401, "auth.errors.unauthenticated"));
    }
    return ok(updated);
  }

  /**
   * Inicia configuração de verificação em duas etapas (TOTP RFC 6238), retornando QR SVG gerado localmente
   * e 10 códigos de recuperação exibidos uma única vez.
   */
  async setupTotp(
    actor: AuthenticatedActor | null,
    ctx: RequestContext,
  ): Promise<Result<TotpSetupResult, AppError>> {
    const auth = assertPermission(actor, "account:read_self");
    if (!auth.ok) {
      return auth;
    }

    const now = this.deps.clock.now();
    const existing = await this.deps.repo.getTotpCredential(auth.data.user.id);
    if (existing && existing.enabledAt !== null && auth.data.twoFactorVerifiedAt === null) {
      return err(createAppError("TWO_FACTOR_REQUIRED", 403, "auth.errors.twoFactorRequired"));
    }

    const secretBase32 = this.deps.totp.generateSecretBase32();
    const secretEncrypted = this.deps.cipher.encrypt(secretBase32);
    const backupCodes = this.deps.totp.generateBackupCodes(10);
    const backupCodesHashed = backupCodes.map((code) =>
      this.deps.cipher.hmacHex(`backup:${auth.data.user.id}:${this.deps.totp.normalizeBackupCode(code)}`),
    );

    await this.deps.repo.upsertTotpCredential({
      userId: auth.data.user.id,
      secretEncrypted,
      backupCodesHashed,
      enabledAt: null,
      now,
    });

    const otpAuthUri = this.deps.totp.buildOtpAuthUri({
      issuer: this.deps.twoFactorIssuer,
      accountEmail: auth.data.user.email,
      secretBase32,
    });
    const qrSvg = await this.deps.totp.generateQrSvg(otpAuthUri);

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(now.getTime()),
      actorUserId: auth.data.user.id,
      action: "TOTP_SETUP_INITIATED",
      resourceType: "totp_credential",
      resourceId: auth.data.user.id,
      metadataSafe: {},
      ipHash: this.hashIp(ctx.clientIp),
    });

    return ok(
      Object.freeze({
        otpAuthUri,
        qrSvg,
        manualKey: secretBase32,
        backupCodes,
      }),
    );
  }

  /**
   * Valida código de 6 dígitos (ou código de recuperação), ativa 2FA se pendente e
   * rotaciona o ID da sessão com `twoFactorVerifiedAt` (previne fixação na elevação de privilégio).
   */
  async verifyTotp(
    actor: AuthenticatedActor | null,
    rawCode: string,
    ctx: RequestContext,
  ): Promise<Result<AuthSessionResult & { readonly usedBackupCode: boolean }, AppError>> {
    const auth = assertPermission(actor, "account:read_self");
    if (!auth.ok) {
      return auth;
    }

    const now = this.deps.clock.now();
    const rate = await this.deps.rateLimiter.checkAndConsume({
      key: `totp:${auth.data.user.id}`,
      maxAttempts: TOTP_MAX_ATTEMPTS,
      windowMs: TOTP_RATE_WINDOW_MS,
      lockoutMs: TOTP_RATE_LOCKOUT_MS,
      now,
    });
    if (!rate.allowed) {
      return err(
        createAppError("RATE_LIMITED", 429, "auth.errors.rateLimited", {
          retryAfterSeconds: rate.retryAfterSeconds,
        }),
      );
    }

    const credential = await this.deps.repo.getTotpCredential(auth.data.user.id);
    if (!credential) {
      return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.twoFactorNotConfigured"));
    }

    const secretResult = this.deps.cipher.decrypt(credential.secretEncrypted);
    if (!secretResult.ok) {
      return secretResult;
    }

    let verified = this.deps.totp.verifyCode(secretResult.data, rawCode, now.getTime());
    let usedBackupCode = false;

    if (!verified && credential.enabledAt !== null) {
      const normalizedBackup = this.deps.totp.normalizeBackupCode(rawCode);
      const candidateHash = this.deps.cipher.hmacHex(
        `backup:${auth.data.user.id}:${normalizedBackup}`,
      );
      const matchIndex = credential.backupCodesHashed.indexOf(candidateHash);
      if (matchIndex !== -1) {
        const remaining = credential.backupCodesHashed.filter((_, idx) => idx !== matchIndex);
        await this.deps.repo.consumeTotpBackupCode(auth.data.user.id, remaining, now);
        verified = true;
        usedBackupCode = true;
      }
    }

    if (!verified) {
      return err(createAppError("UNAUTHORIZED", 401, "auth.errors.invalidTwoFactorCode"));
    }

    await this.deps.rateLimiter.reset(`totp:${auth.data.user.id}`);

    const wasPendingActivation = credential.enabledAt === null;
    if (wasPendingActivation) {
      await this.deps.repo.enableTotpCredential(auth.data.user.id, now);
    }

    // Rotação obrigatória do ID da sessão ao elevar nível de segurança (STRIDE §1.1)
    const rawSessionToken = this.deps.cipher.generateOpaqueToken(32);
    const newSessionIdHash = this.deps.cipher.sha256Hex(rawSessionToken);
    const expiresAt = this.computeSessionExpiry(now);

    await this.deps.repo.rotateSession(
      auth.data.sessionId,
      {
        id: newSessionIdHash,
        userId: auth.data.user.id,
        expiresAt,
        twoFactorVerifiedAt: now,
        ipHash: this.hashIp(ctx.clientIp),
        userAgent: ctx.userAgent ? ctx.userAgent.slice(0, 256) : null,
      },
      now,
    );

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(now.getTime()),
      actorUserId: auth.data.user.id,
      action: wasPendingActivation ? "TOTP_ENABLED" : "TOTP_VERIFIED",
      resourceType: "session",
      resourceId: null,
      metadataSafe: { usedBackupCode },
      ipHash: this.hashIp(ctx.clientIp),
    });

    return ok(
      Object.freeze({
        user: toPublicUserProfile(auth.data.user, true),
        rawSessionToken,
        sessionExpiresAt: expiresAt,
        requiresTwoFactor: false,
        usedBackupCode,
      }),
    );
  }

  /**
   * Solicita redefinição de senha com resposta uniforme (zero enumeração de contas).
   */
  async requestPasswordReset(
    input: RequestPasswordResetDto,
    ctx: RequestContext,
  ): Promise<Result<{ readonly accepted: true }, AppError>> {
    const now = this.deps.clock.now();
    const email = normalizeEmail(input.email);

    const ipRate = await this.deps.rateLimiter.checkAndConsume({
      key: `pwdreset:ip:${ctx.clientIp}`,
      maxAttempts: 10,
      windowMs: LOGIN_RATE_WINDOW_MS,
      lockoutMs: LOGIN_RATE_LOCKOUT_MS,
      now,
    });
    if (!ipRate.allowed) {
      return err(
        createAppError("RATE_LIMITED", 429, "auth.errors.rateLimited", {
          retryAfterSeconds: ipRate.retryAfterSeconds,
        }),
      );
    }

    const botCheck = await this.deps.botProtection.verifyToken({
      token: input.turnstileToken,
      remoteIp: ctx.clientIp,
    });
    if (!botCheck.ok) {
      return botCheck;
    }

    const user = await this.deps.repo.findUserByEmail(email);
    if (user && user.anonymizedAt === null) {
      const rawToken = this.deps.cipher.generateOpaqueToken(32);
      const tokenHash = this.deps.cipher.sha256Hex(rawToken);
      await this.deps.repo.createPasswordResetToken({
        id: generateUuidV7(now.getTime()),
        userId: user.id,
        tokenHash,
        expiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MS),
      });

      const resetPath = input.locale === "it" ? "/it/redefinir-senha" : "/pt/redefinir-senha";
      const resetUrl = `${this.deps.appUrl.replace(/\/+$/u, "")}${resetPath}?token=${encodeURIComponent(rawToken)}`;

      await this.deps.emailProvider.sendPasswordResetEmail({
        toEmail: user.email,
        recipientName: user.name,
        resetUrl,
        locale: input.locale,
      });

      await this.deps.repo.appendAuditLog({
        id: generateUuidV7(now.getTime()),
        actorUserId: user.id,
        action: "PASSWORD_RESET_REQUESTED",
        resourceType: "user",
        resourceId: user.id,
        metadataSafe: {},
        ipHash: this.hashIp(ctx.clientIp),
      });
    }

    return ok({ accepted: true });
  }

  /**
   * Conclui a redefinição de senha e revoga todas as sessões anteriores do usuário.
   */
  async confirmPasswordReset(
    input: ConfirmPasswordResetDto,
    ctx: RequestContext,
  ): Promise<Result<{ readonly reset: true }, AppError>> {
    const strength = validatePasswordStrength(input.newPassword);
    if (!strength.ok) {
      return strength;
    }

    const now = this.deps.clock.now();
    const tokenHash = this.deps.cipher.sha256Hex(input.token.trim());
    const consumed = await this.deps.repo.consumePasswordResetToken(tokenHash, now);
    if (!consumed) {
      return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidOrExpiredToken"));
    }

    const passwordHash = await this.deps.passwordHasher.hash(input.newPassword);
    await this.deps.repo.updateUserPasswordHash(consumed.userId, passwordHash, now);
    await this.deps.repo.revokeAllUserSessions(consumed.userId, now);

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(now.getTime()),
      actorUserId: consumed.userId,
      action: "PASSWORD_RESET_COMPLETED",
      resourceType: "user",
      resourceId: consumed.userId,
      metadataSafe: {},
      ipHash: this.hashIp(ctx.clientIp),
    });

    return ok({ reset: true });
  }

  /**
   * Portabilidade/acesso LGPD: exporta dados pessoais do titular autenticado em JSON estruturado
   * sem hashes de senha, segredos criptográficos ou IPs brutos.
   */
  async exportPersonalData(
    actor: AuthenticatedActor | null,
    ctx: RequestContext,
  ): Promise<Result<LgpdExportPayload, AppError>> {
    const auth = assertPermission(actor, "account:lgpd_export");
    if (!auth.ok) {
      return auth;
    }

    const now = this.deps.clock.now();
    const snapshot = await this.deps.repo.collectLgpdExportData(auth.data.user.id, now);
    if (!snapshot) {
      return err(createAppError("NOT_FOUND", 404, "errors.generic"));
    }

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(now.getTime()),
      actorUserId: auth.data.user.id,
      action: "LGPD_DATA_EXPORTED",
      resourceType: "user",
      resourceId: auth.data.user.id,
      metadataSafe: {},
      ipHash: this.hashIp(ctx.clientIp),
    });

    return ok(
      Object.freeze({
        exportedAtUtc: now.toISOString(),
        policyNotice:
          "Exportação de dados pessoais fornecida nos termos da LGPD (Lei nº 13.709/2018) e GDPR. Credenciais internas e chaves de segurança não são incluídas.",
        account: Object.freeze({
          id: snapshot.user.id,
          name: snapshot.user.name,
          email: snapshot.user.email,
          role: snapshot.user.role,
          preferredLocale: snapshot.user.preferredLocale,
          emailVerifiedAt: snapshot.user.emailVerifiedAt?.toISOString() ?? null,
          birthDate: snapshot.user.birthDate,
          guardianConsentAt: snapshot.user.guardianConsentAt?.toISOString() ?? null,
          acceptedTermsAt: snapshot.user.acceptedTermsAt?.toISOString() ?? null,
          marketingConsentAt: snapshot.user.marketingConsentAt?.toISOString() ?? null,
          createdAt: snapshot.user.createdAt.toISOString(),
        }),
        linkedSignInProviders: snapshot.oauthProviders,
        activeSessionsCount: snapshot.activeSessionsCount,
        consentHistory: Object.freeze(
          snapshot.consentRecords.map((item) =>
            Object.freeze({
              policyVersion: item.policyVersion,
              locale: item.locale,
              externalMediaAccepted: item.externalMediaAccepted,
              analyticsAccepted: item.analyticsAccepted,
              marketingAccepted: item.marketingAccepted,
              decidedAt: item.decidedAt.toISOString(),
            }),
          ),
        ),
        securityActivity: Object.freeze(
          snapshot.auditTrail.map((log) =>
            Object.freeze({
              action: log.action,
              resourceType: log.resourceType,
              createdAt: log.createdAt.toISOString(),
            }),
          ),
        ),
      }),
    );
  }

  /**
   * Exclusão / anonimização PII (LGPD) com reautenticação obrigatória e preservação
   * da chave `users.id` para integridade de registros fiscais (5 anos).
   */
  async anonymizeAccount(
    actor: AuthenticatedActor | null,
    input: LgpdDeleteAccountDto,
    ctx: RequestContext,
  ): Promise<Result<{ readonly anonymized: true }, AppError>> {
    const auth = assertPermission(actor, "account:lgpd_delete");
    if (!auth.ok) {
      return auth;
    }

    if (!DELETE_CONFIRMATION_PHRASES.has(input.confirmationPhrase.trim().toUpperCase())) {
      return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidDeleteConfirmation"));
    }

    const user = auth.data.user;
    if (user.passwordHash) {
      if (!input.currentPassword) {
        return err(createAppError("UNAUTHORIZED", 401, "auth.errors.reauthRequired"));
      }
      const passwordValid = await this.deps.passwordHasher.verify(
        input.currentPassword,
        user.passwordHash,
      );
      if (!passwordValid) {
        return err(createAppError("UNAUTHORIZED", 401, "auth.errors.invalidCredentials"));
      }
    }

    const now = this.deps.clock.now();
    if (auth.data.twoFactorEnabled) {
      if (!input.totpCode) {
        return err(createAppError("TWO_FACTOR_REQUIRED", 403, "auth.errors.twoFactorRequired"));
      }
      const totpCred = await this.deps.repo.getTotpCredential(user.id);
      if (!totpCred) {
        return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
      }
      const secretResult = this.deps.cipher.decrypt(totpCred.secretEncrypted);
      if (!secretResult.ok) {
        return secretResult;
      }
      const validTotp = this.deps.totp.verifyCode(secretResult.data, input.totpCode, now.getTime());
      if (!validTotp) {
        return err(createAppError("UNAUTHORIZED", 401, "auth.errors.invalidTwoFactorCode"));
      }
    }

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(now.getTime()),
      actorUserId: user.id,
      action: "LGPD_ACCOUNT_ANONYMIZED",
      resourceType: "user",
      resourceId: user.id,
      metadataSafe: { previousRole: user.role },
      ipHash: this.hashIp(ctx.clientIp),
    });

    await this.deps.repo.anonymizeUserPii({
      userId: user.id,
      anonymizedEmail: `anonymized+${user.id}@redacted.invalid`,
      anonymizedName: "Usuário Anonimizado",
      now,
    });

    return ok({ anonymized: true });
  }

  /**
   * Consulta recente de trilha de auditoria — protegida por RBAC (`ADMIN`) + 2FA obrigatório na sessão.
   */
  async listAuditLogsForAdmin(
    actor: AuthenticatedActor | null,
    limit: number = 50,
  ): Promise<Result<readonly AuditLogRecord[], AppError>> {
    const auth = assertPermission(actor, "audit:read_logs");
    if (!auth.ok) {
      return auth;
    }

    const logs = await this.deps.repo.listRecentAuditLogs(limit);
    return ok(logs);
  }
}
