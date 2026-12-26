/**
 * Nome do cookie técnico de preferências de cookies (permitido sem opt-in prévio
 * por ser estritamente necessário para registrar a escolha do titular — ANPD & Garante).
 */
export const COOKIE_CONSENT_NAME = "jp_consent";

/**
 * Versão vigente da Política de Cookies. Alterar esta constante solicita nova confirmação.
 */
export const COOKIE_CONSENT_POLICY_VERSION = "2026-01";

/**
 * Duração mínima de 6 meses (180 dias) conforme diretrizes do Garante italiano e ANPD.
 */
export const COOKIE_CONSENT_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;

export interface CookieConsentCategories {
  readonly necessary: true;
  readonly externalMedia: boolean;
  readonly analytics: boolean;
  readonly marketing: boolean;
}

export interface CookieConsentDecision {
  readonly policyVersion: string;
  readonly decidedAtUtc: string;
  readonly categories: CookieConsentCategories;
}

export const DEFAULT_REJECTED_CATEGORIES: CookieConsentCategories = Object.freeze({
  necessary: true,
  externalMedia: false,
  analytics: false,
  marketing: false,
});

export const ACCEPTED_ALL_CATEGORIES: CookieConsentCategories = Object.freeze({
  necessary: true,
  externalMedia: true,
  analytics: true,
  marketing: true,
});

/**
 * Cria uma decisão de consentimento imutável no formato canônico.
 */
export function createConsentDecision(
  categories: {
    readonly externalMedia: boolean;
    readonly analytics: boolean;
    readonly marketing: boolean;
  },
  now: Date = new Date(),
): CookieConsentDecision {
  return Object.freeze({
    policyVersion: COOKIE_CONSENT_POLICY_VERSION,
    decidedAtUtc: now.toISOString(),
    categories: Object.freeze({
      necessary: true,
      externalMedia: categories.externalMedia,
      analytics: categories.analytics,
      marketing: categories.marketing,
    }),
  });
}

/**
 * Interpreta o valor bruto do cookie `jp_consent` de forma defensiva.
 */
export function parseConsentCookie(raw: string | undefined): CookieConsentDecision | null {
  if (!raw || raw.length > 1024) {
    return null;
  }

  try {
    const decoded = decodeURIComponent(raw);
    const parsed = JSON.parse(decoded) as Partial<CookieConsentDecision>;
    if (
      typeof parsed.policyVersion !== "string" ||
      typeof parsed.decidedAtUtc !== "string" ||
      !parsed.categories ||
      typeof parsed.categories !== "object"
    ) {
      return null;
    }

    const decidedMs = Date.parse(parsed.decidedAtUtc);
    if (!Number.isFinite(decidedMs)) {
      return null;
    }

    return Object.freeze({
      policyVersion: parsed.policyVersion,
      decidedAtUtc: parsed.decidedAtUtc,
      categories: Object.freeze({
        necessary: true,
        externalMedia: Boolean(parsed.categories.externalMedia),
        analytics: Boolean(parsed.categories.analytics),
        marketing: Boolean(parsed.categories.marketing),
      }),
    });
  } catch {
    return null;
  }
}

/**
 * Serializa a decisão para gravação no cookie técnico `jp_consent`.
 */
export function serializeConsentCookie(decision: CookieConsentDecision): string {
  return encodeURIComponent(JSON.stringify(decision));
}

/**
 * Determina se o banner inicial deve ser exibido (ausência de escolha, política atualizada
 * ou expiração do período de 6 meses).
 */
export function shouldShowConsentBanner(
  decision: CookieConsentDecision | null,
  now: Date = new Date(),
): boolean {
  if (!decision) {
    return true;
  }
  if (decision.policyVersion !== COOKIE_CONSENT_POLICY_VERSION) {
    return true;
  }
  const ageSeconds = (now.getTime() - Date.parse(decision.decidedAtUtc)) / 1000;
  return !Number.isFinite(ageSeconds) || ageSeconds < 0 || ageSeconds > COOKIE_CONSENT_MAX_AGE_SECONDS;
}
