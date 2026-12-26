import type { SupportedLocale } from "@/domain/identity/types";
import type { AppError, Result } from "@/domain/shared/result";

/**
 * Porta hexagonal de hash seguro de senhas (implementação v1: Argon2id nativo Node/OpenSSL 3.5).
 */
export interface PasswordHasherPort {
  hash(plainPassword: string): Promise<string>;
  verify(plainPassword: string, encodedHash: string): Promise<boolean>;
}

/**
 * Porta hexagonal de criptografia autenticada em repouso (AES-256-GCM) e hashing determinístico.
 */
export interface SecretCipherPort {
  encrypt(plaintext: string): string;
  decrypt(ciphertext: string): Result<string, AppError>;
  sha256Hex(value: string): string;
  hmacHex(value: string): string;
  generateOpaqueToken(byteLength?: number): string;
}

/**
 * Porta hexagonal para 2FA baseado em TOTP (RFC 6238) e códigos de recuperação.
 */
export interface TotpProviderPort {
  generateSecretBase32(): string;
  buildOtpAuthUri(input: {
    readonly issuer: string;
    readonly accountEmail: string;
    readonly secretBase32: string;
  }): string;
  generateQrSvg(otpAuthUri: string): Promise<string>;
  verifyCode(secretBase32: string, code: string, nowMs?: number): boolean;
  generateBackupCodes(count?: number): readonly string[];
  normalizeBackupCode(rawCode: string): string;
}

/**
 * Perfil autenticado retornado pelo provedor OAuth externo.
 */
export interface OAuthUserProfile {
  readonly provider: "google";
  readonly providerAccountId: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly name: string;
}

/**
 * Porta hexagonal para OAuth 2.0 com PKCE (Google).
 */
export interface OAuthProviderPort {
  isConfigured(): boolean;
  createAuthorizationRequest(input: {
    readonly redirectUri: string;
    readonly locale: SupportedLocale;
  }): {
    readonly authorizationUrl: string;
    readonly state: string;
    readonly codeVerifier: string;
  };
  exchangeCodeForProfile(input: {
    readonly code: string;
    readonly codeVerifier: string;
    readonly redirectUri: string;
  }): Promise<Result<OAuthUserProfile, AppError>>;
}

/**
 * Porta hexagonal de proteção anti-bot (Cloudflare Turnstile).
 */
export interface BotProtectionPort {
  verifyToken(input: {
    readonly token: string | undefined;
    readonly remoteIp?: string;
  }): Promise<Result<void, AppError>>;
}

/**
 * Porta hexagonal para envio de e-mails transacionais bilíngues (`PT-BR`/`IT`).
 */
export interface EmailProviderPort {
  sendVerificationEmail(input: {
    readonly toEmail: string;
    readonly recipientName: string;
    readonly verificationUrl: string;
    readonly locale: SupportedLocale;
  }): Promise<Result<void, AppError>>;
  sendPasswordResetEmail(input: {
    readonly toEmail: string;
    readonly recipientName: string;
    readonly resetUrl: string;
    readonly locale: SupportedLocale;
  }): Promise<Result<void, AppError>>;
}

/**
 * Porta hexagonal de rate limiting e proteção contra força bruta.
 */
export interface RateLimiterPort {
  checkAndConsume(input: {
    readonly key: string;
    readonly maxAttempts: number;
    readonly windowMs: number;
    readonly lockoutMs: number;
    readonly now: Date;
  }): Promise<{ readonly allowed: boolean; readonly retryAfterSeconds: number }>;
  reset(key: string): Promise<void>;
}
