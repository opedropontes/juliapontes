/**
 * Códigos canônicos de erro de negócio e infraestrutura da plataforma.
 * Mapeados de `docs/architecture/contratos-schema-first.md`.
 */
export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "TWO_FACTOR_REQUIRED"
  | "FORBIDDEN"
  | "BOT_CHECK_FAILED"
  | "NOT_FOUND"
  | "CONFLICT_SLOT_UNAVAILABLE"
  | "CONFLICT_COHORT_FULL"
  | "INSUFFICIENT_CREDITS"
  | "RESCHEDULE_WINDOW_CLOSED"
  | "COUPON_INVALID"
  | "AI_QUOTA_EXCEEDED"
  | "RATE_LIMITED"
  | "PAYLOAD_TOO_LARGE"
  | "EXTERNAL_PROVIDER_ERROR"
  | "INTERNAL_ERROR";

/**
 * Erro explícito e seguro para fronteiras HTTP/UI (nunca expõe stack trace ou PII).
 */
export interface AppError {
  readonly code: ErrorCode;
  readonly httpStatus: number;
  readonly messageKey: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

/**
 * Result pattern discriminado para eliminar falhas silenciosas no domínio e casos de uso.
 */
export type Result<T, E extends AppError = AppError> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: E };

/**
 * Constrói um `Result` de sucesso imutável.
 */
export function ok<T>(data: T): Result<T, never> {
  return Object.freeze({ ok: true, data });
}

/**
 * Constrói um `Result` de falha imutável com `AppError` padronizado.
 */
export function err<E extends AppError>(error: E): Result<never, E> {
  return Object.freeze({ ok: false, error: Object.freeze(error) });
}

/**
 * Auxiliar para construir erros canônicos garantindo consistência de status HTTP.
 */
export function createAppError(
  code: ErrorCode,
  httpStatus: number,
  messageKey: string,
  details?: Readonly<Record<string, unknown>>,
): AppError {
  return details
    ? Object.freeze({ code, httpStatus, messageKey, details: Object.freeze({ ...details }) })
    : Object.freeze({ code, httpStatus, messageKey });
}
