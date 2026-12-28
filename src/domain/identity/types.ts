/**
 * Papéis RBAC canônicos do domínio de identidade.
 */
export type UserRole = "ADMIN" | "EDITOR" | "STUDENT";

/**
 * Idiomas suportados pela plataforma.
 */
export type SupportedLocale = "pt" | "it";

/**
 * Representação imutável de um usuário no domínio.
 */
export interface UserRecord {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly passwordHash: string | null;
  readonly role: UserRole;
  readonly preferredLocale: SupportedLocale;
  readonly emailVerifiedAt: Date | null;
  readonly phone: string | null;
  /** CPF/CNPJ criptografado (`users.cpf_cnpj_encrypted`); `null`/ausente em OAuth/legados. */
  readonly cpfCnpjEncrypted?: string | null;
  /** Data de nascimento `YYYY-MM-DD` (LGPD art. 14); `null` para contas legadas/OAuth. */
  readonly birthDate: string | null;
  /** Nome do responsável legal que consentiu com o cadastro de menor de 18 anos. */
  readonly guardianName: string | null;
  /** E-mail do responsável legal (PII de terceiro usada apenas como prova de consentimento). */
  readonly guardianEmail: string | null;
  /** Instante do consentimento destacado do responsável legal (`null` para maiores/legados). */
  readonly guardianConsentAt: Date | null;
  readonly acceptedTermsAt: Date | null;
  readonly marketingConsentAt: Date | null;
  readonly anonymizedAt: Date | null;
  /** Desativado pelo admin (`users.disabled_at`); `null`/ausente = ativo. */
  readonly disabledAt?: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * Projeção segura do usuário para respostas HTTP/UI (sem hashes nem campos criptografados).
 */
export interface PublicUserProfile {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly role: UserRole;
  readonly preferredLocale: SupportedLocale;
  readonly emailVerified: boolean;
  readonly hasPassword: boolean;
  readonly twoFactorEnabled: boolean;
  readonly createdAt: string;
}

/**
 * Sessão persistida no PostgreSQL (`id` é o hash SHA-256 do token do cookie).
 */
export interface SessionRecord {
  readonly id: string;
  readonly userId: string;
  readonly expiresAt: Date;
  readonly twoFactorVerifiedAt: Date | null;
  readonly ipHash: string;
  readonly userAgent: string | null;
  readonly revokedAt: Date | null;
  readonly createdAt: Date;
}

/**
 * Ator autenticado resolvido na camada de aplicação (nunca confia somente em middleware).
 */
export interface AuthenticatedActor {
  readonly sessionId: string;
  readonly user: UserRecord;
  readonly twoFactorEnabled: boolean;
  readonly twoFactorVerifiedAt: Date | null;
}

/**
 * Vínculo OAuth externo (ex.: Google).
 */
export interface OAuthAccountRecord {
  readonly id: string;
  readonly userId: string;
  readonly provider: "google";
  readonly providerAccountId: string;
  readonly email: string;
  readonly createdAt: Date;
}

/**
 * Credencial TOTP armazenada para um usuário.
 */
export interface TotpCredentialRecord {
  readonly userId: string;
  readonly secretEncrypted: string;
  readonly backupCodesHashed: readonly string[];
  readonly enabledAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * Registro imutável de auditoria (append-only, sem PII sensível).
 */
export interface AuditLogRecord {
  readonly id: string;
  readonly actorUserId: string | null;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string | null;
  readonly metadataSafe: Readonly<Record<string, unknown>>;
  readonly ipHash: string | null;
  readonly createdAt: Date;
}

/**
 * Registro imutável de consentimento LGPD/GDPR.
 */
export interface ConsentRecord {
  readonly id: string;
  readonly userId: string | null;
  readonly policyVersion: string;
  readonly locale: SupportedLocale;
  readonly externalMediaAccepted: boolean;
  readonly analyticsAccepted: boolean;
  readonly marketingAccepted: boolean;
  readonly decidedAt: Date;
}

/**
 * Projeção segura de perfil público a partir de `UserRecord`.
 */
export function toPublicUserProfile(
  user: UserRecord,
  twoFactorEnabled: boolean,
): PublicUserProfile {
  return Object.freeze({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    preferredLocale: user.preferredLocale,
    emailVerified: user.emailVerifiedAt !== null,
    hasPassword: user.passwordHash !== null,
    twoFactorEnabled,
    createdAt: user.createdAt.toISOString(),
  });
}
