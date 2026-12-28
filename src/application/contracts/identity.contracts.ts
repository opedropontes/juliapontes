import { z } from "zod";
import { isValidCpfOrCnpj } from "@/domain/billing/cpf-cnpj";
import { parseBirthDate } from "@/domain/identity/age-policy";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/domain/identity/password-policy";

const localeSchema = z.enum(["pt", "it"]);

const emailSchema = z
  .string()
  .trim()
  .min(5)
  .max(254)
  .email();

const fullNameSchema = z
  .string()
  .trim()
  .min(2)
  .max(120);

const passwordInputSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH)
  .max(PASSWORD_MAX_LENGTH);

/**
 * Data de nascimento `YYYY-MM-DD` com calendário gregoriano validado (a idade mínima e a
 * maioridade são avaliadas no caso de uso com o relógio injetado — `assessRegistrationAge`).
 */
const birthDateSchema = z
  .string()
  .trim()
  .refine((value) => parseBirthDate(value) !== null, { message: "auth.errors.invalidBirthDate" });

/** CPF obrigatório no cadastro (decisão do PO em 28/12/2026) — aceita pontuação ou 11 dígitos. */
const cpfSchema = z
  .string()
  .trim()
  .min(11)
  .max(14)
  .refine((value) => isValidCpfOrCnpj(value), { message: "auth.errors.cpfInvalid" });

const guardianNameSchema = z.string().trim().min(2).max(120);

/**
 * Contrato Schema-First de cadastro (`POST /api/auth/register`).
 * LGPD art. 14 / GDPR art. 8: `birthDate` é obrigatória; menores de 18 anos exigem o bloco
 * completo de consentimento do responsável (`guardianConsent: true` + `guardianName` +
 * `guardianEmail`) — nunca consentimento parcial. A idade mínima (13 anos) é validada no caso
 * de uso (`assessRegistrationAge`).
 *
 * @example
 * registerUserSchema.safeParse({
 *   name: "Ana Souza", email: "ana@exemplo.com", password: "SenhaForte2026!",
 *   preferredLocale: "pt", acceptedTerms: true, birthDate: "1990-05-10",
 * });
 */
export const registerUserSchema = z
  .object({
    name: fullNameSchema,
    email: emailSchema,
    password: passwordInputSchema,
    preferredLocale: localeSchema.default("pt"),
    acceptedTerms: z.literal(true),
    birthDate: birthDateSchema,
    cpf: cpfSchema,
    guardianConsent: z.boolean().optional(),
    guardianName: guardianNameSchema.optional(),
    guardianEmail: emailSchema.optional(),
    marketingOptIn: z.boolean().default(false),
    turnstileToken: z.string().max(4096).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasGuardianBlock =
      data.guardianConsent === true ||
      data.guardianName !== undefined ||
      data.guardianEmail !== undefined;
    if (!hasGuardianBlock) {
      return;
    }

    if (data.guardianConsent !== true) {
      ctx.addIssue({
        code: "custom",
        path: ["guardianConsent"],
        message: "auth.errors.guardianConsentRequired",
      });
    }
    if (data.guardianName === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["guardianName"],
        message: "auth.errors.guardianConsentRequired",
      });
    }
    if (data.guardianEmail === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["guardianEmail"],
        message: "auth.errors.guardianConsentRequired",
      });
    }
  });

export type RegisterUserDto = z.infer<typeof registerUserSchema>;

/**
 * Contrato Schema-First de login por e-mail/senha (`POST /api/auth/login`).
 */
export const loginWithPasswordSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
    turnstileToken: z.string().max(4096).optional(),
  })
  .strict();

export type LoginWithPasswordDto = z.infer<typeof loginWithPasswordSchema>;

/**
 * Contrato Schema-First de confirmação de e-mail (`POST /api/auth/verify-email`).
 */
export const verifyEmailSchema = z
  .object({
    token: z.string().trim().min(16).max(256),
  })
  .strict();

export type VerifyEmailDto = z.infer<typeof verifyEmailSchema>;

/**
 * Contrato Schema-First de solicitação de recuperação de senha (`POST /api/auth/password-reset/request`).
 */
export const requestPasswordResetSchema = z
  .object({
    email: emailSchema,
    locale: localeSchema.default("pt"),
    turnstileToken: z.string().max(4096).optional(),
  })
  .strict();

export type RequestPasswordResetDto = z.infer<typeof requestPasswordResetSchema>;

/**
 * Contrato Schema-First de confirmação de nova senha (`POST /api/auth/password-reset/confirm`).
 */
export const confirmPasswordResetSchema = z
  .object({
    token: z.string().trim().min(16).max(256),
    newPassword: passwordInputSchema,
  })
  .strict();

export type ConfirmPasswordResetDto = z.infer<typeof confirmPasswordResetSchema>;

/**
 * Contrato Schema-First de verificação 2FA TOTP ou código de recuperação (`POST /api/auth/2fa/verify`).
 */
export const verifyTotpSchema = z
  .object({
    code: z.string().trim().min(6).max(24),
  })
  .strict();

export type VerifyTotpDto = z.infer<typeof verifyTotpSchema>;

/**
 * Contrato Schema-First de exclusão/anonimização LGPD (`POST /api/account/lgpd/delete`).
 * Exige frase explícita de confirmação e reautenticação (senha e/ou código 2FA).
 */
export const lgpdDeleteAccountSchema = z
  .object({
    confirmationPhrase: z.string().trim().min(1).max(32),
    currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH).optional(),
    totpCode: z.string().trim().min(6).max(24).optional(),
  })
  .strict();

export type LgpdDeleteAccountDto = z.infer<typeof lgpdDeleteAccountSchema>;


/**
 * Contrato Schema-First de edição do perfil de contato (`PATCH /api/account/profile`).
 * `name` é obrigatório; `contactEmail` e `phone` aceitam `null` (limpar o campo).
 */
export const updateProfileContractSchema = z
  .object({
    name: fullNameSchema,
    contactEmail: z.string().trim().email().max(180).nullable().optional(),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{8,20}$/u)
      .nullable()
      .optional(),
    cpf: z
      .string()
      .trim()
      .min(11)
      .max(14)
      .refine((value) => isValidCpfOrCnpj(value), { message: "auth.errors.cpfInvalid" })
      .nullable()
      .optional(),
  })
  .strict();

export type UpdateProfileDto = z.infer<typeof updateProfileContractSchema>;
