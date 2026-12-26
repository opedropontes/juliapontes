import { z } from "zod";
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
 * Contrato Schema-First de cadastro (`POST /api/auth/register`).
 */
export const registerUserSchema = z
  .object({
    name: fullNameSchema,
    email: emailSchema,
    password: passwordInputSchema,
    preferredLocale: localeSchema.default("pt"),
    acceptedTerms: z.literal(true),
    marketingOptIn: z.boolean().default(false),
    turnstileToken: z.string().max(4096).optional(),
  })
  .strict();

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
