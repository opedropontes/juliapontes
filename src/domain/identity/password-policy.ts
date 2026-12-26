import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

/**
 * Comprimento mínimo obrigatório de senha conforme contrato Schema-First (§2.2).
 */
export const PASSWORD_MIN_LENGTH = 12;

/**
 * Comprimento máximo aceito para prevenir DoS no algoritmo Argon2id.
 */
export const PASSWORD_MAX_LENGTH = 128;

/**
 * Normaliza e-mail para armazenamento e busca case-insensitive.
 */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * Valida força mínima de senha no domínio puro.
 * Aceita qualquer caractere Unicode (inclusive espaços e frases-senha) sem bloquear colagem.
 */
export function validatePasswordStrength(password: string): Result<string, AppError> {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return err(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.passwordTooShort", {
        minLength: PASSWORD_MIN_LENGTH,
      }),
    );
  }

  if (password.length > PASSWORD_MAX_LENGTH) {
    return err(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.passwordTooLong", {
        maxLength: PASSWORD_MAX_LENGTH,
      }),
    );
  }

  const hasLowercase = /\p{Ll}/u.test(password);
  const hasUppercase = /\p{Lu}/u.test(password);
  const hasDigit = /\d/.test(password);

  if (!hasLowercase || !hasUppercase || !hasDigit) {
    return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.passwordWeak"));
  }

  return ok(password);
}
