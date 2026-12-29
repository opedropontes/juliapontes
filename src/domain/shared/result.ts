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
  | "PRODUCT_ALREADY_EXISTS"
  | "CONFLICT_SLOT_UNAVAILABLE"
  | "CONFLICT_COHORT_FULL"
  | "LESSON_IN_USE"
  | "INSUFFICIENT_CREDITS"
  | "RESCHEDULE_WINDOW_CLOSED"
  | "COUPON_INVALID"
  | "CPF_REQUIRED"
  | "FORMATION_MIN_COURSES"
  | "PREREQUISITE_NOT_MET"
  | "PREREQUISITE_CYCLE"
  | "AI_QUOTA_EXCEEDED"
  | "RATE_LIMITED"
  | "PAYLOAD_TOO_LARGE"
  | "EXTERNAL_PROVIDER_ERROR"
  | "INTERNAL_ERROR";

/**
 * Erro explícito e seguro para fronteiras HTTP/UI (nunca expõe stack trace ou PII).
 */
export interface AppError {
  /** Código canônico do erro (`ErrorCode`, catálogo em `docs/architecture/contratos-schema-first.md`). */
  readonly code: ErrorCode;
  /** Status HTTP devolvido pela fronteira HTTP para este erro. */
  readonly httpStatus: number;
  /** Chave i18n da mensagem segura (`messages/pt.json` e `messages/it.json`). */
  readonly messageKey: string;
  /** Detalhes estruturados opcionais (nunca incluir stack trace ou PII). */
  readonly details?: Readonly<Record<string, unknown>>;
}

/**
 * Result pattern discriminado para eliminar falhas silenciosas no domínio e casos de uso.
 */
export type Result<T, E extends AppError = AppError> =
  | {
      /** Discriminante: `true` indica sucesso. */
      readonly ok: true;
      /** Valor produzido no caso de sucesso. */
      readonly data: T;
    }
  | {
      /** Discriminante: `false` indica falha. */
      readonly ok: false;
      /** Erro canônico no caso de falha. */
      readonly error: E;
    };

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
