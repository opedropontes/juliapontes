import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

/**
 * Idade mínima para criar conta própria na plataforma (LGPD art. 14 — melhor interesse da criança
 * e alinhamento internacional/COPPA: abaixo de 13 anos o cadastro é bloqueado).
 */
export const MINIMUM_ACCOUNT_AGE_YEARS = 13;

/**
 * Idade a partir da qual o cadastro dispensa consentimento de responsável legal (LGPD art. 14;
 * GDPR art. 8 / D.Lgs. 101/2018). Entre 13 e 17 anos o consentimento destacado é obrigatório.
 */
export const ADULT_AGE_YEARS = 18;

/** Idade máxima plausível para uma data de nascimento (rejeita valores absurdos como 1900). */
const MAX_PLAUSIBLE_AGE_YEARS = 120;

/** Menor ano aceito para data de nascimento (sanidade de entrada). */
const MIN_BIRTH_YEAR = 1900;

const BIRTH_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u;

export interface ParsedBirthDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/**
 * Faz o parse estrito de uma data de nascimento `YYYY-MM-DD` validando o calendário gregoriano
 * em UTC (rejeita `2026-02-31`, `2026-13-01`, formatos locais etc.).
 *
 * @param value Data em formato ISO `YYYY-MM-DD`.
 * @returns Componentes numéricos quando válida, ou `null` quando o formato/calendário é inválido.
 *
 * @example
 * parseBirthDate("1990-05-10"); // { year: 1990, month: 5, day: 10 }
 * parseBirthDate("2026-02-31"); // null
 */
export function parseBirthDate(value: string): ParsedBirthDate | null {
  const match = BIRTH_DATE_PATTERN.exec(value);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < MIN_BIRTH_YEAR || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }

  return Object.freeze({ year, month, day });
}

/**
 * Calcula a idade completa em anos (UTC) na data de referência, respeitando o dia exato do
 * aniversário. Em anos não bissextos, quem nasceu em 29/02 completa aniversário em 01/03.
 *
 * @param birthDate Data de nascimento `YYYY-MM-DD`.
 * @param reference Instante de referência (relógio injetado).
 * @returns Idade em anos ou `null` se a data for inválida.
 *
 * @example
 * calculateAgeYears("2008-12-27", new Date("2026-12-27T12:00:00Z")); // 18
 */
export function calculateAgeYears(birthDate: string, reference: Date): number | null {
  const parsed = parseBirthDate(birthDate);
  if (!parsed) {
    return null;
  }

  const refYear = reference.getUTCFullYear();
  const refMonth = reference.getUTCMonth() + 1;
  const refDay = reference.getUTCDate();

  let age = refYear - parsed.year;
  if (refMonth < parsed.month || (refMonth === parsed.month && refDay < parsed.day)) {
    age -= 1;
  }
  return age;
}

export interface RegistrationAgeAssessment {
  readonly ageYears: number;
  /** `true` para 13–17 anos: exige consentimento destacado de responsável legal no cadastro. */
  readonly isMinor: boolean;
}

/**
 * Avalia a idade declarada no cadastro contra a política LGPD/GDPR da plataforma:
 * data inválida/futura/implausível → `auth.errors.invalidBirthDate`; abaixo da idade mínima →
 * `auth.errors.minimumAgeRequired`; 13–17 anos → `isMinor: true` (consentimento obrigatório).
 *
 * @param birthDate Data de nascimento `YYYY-MM-DD` informada no cadastro.
 * @param now Instante do cadastro (relógio injetado do caso de uso).
 * @returns Idade calculada e flag de menoridade, ou `AppError` `VALIDATION_ERROR` (400).
 *
 * @example
 * const gate = assessRegistrationAge("2012-06-10", new Date("2026-12-26T12:00:00Z"));
 * if (gate.ok && gate.data.isMinor) {
 *   // exigir guardianConsent + guardianName + guardianEmail
 * }
 */
export function assessRegistrationAge(
  birthDate: string,
  now: Date,
): Result<RegistrationAgeAssessment, AppError> {
  const parsed = parseBirthDate(birthDate);
  const ageYears = parsed ? calculateAgeYears(birthDate, now) : null;
  if (!parsed || ageYears === null) {
    return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidBirthDate"));
  }

  if (ageYears < 0 || ageYears > MAX_PLAUSIBLE_AGE_YEARS) {
    return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidBirthDate"));
  }

  if (ageYears < MINIMUM_ACCOUNT_AGE_YEARS) {
    return err(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.minimumAgeRequired", {
        minimumAgeYears: MINIMUM_ACCOUNT_AGE_YEARS,
      }),
    );
  }

  return ok(Object.freeze({ ageYears, isMinor: ageYears < ADULT_AGE_YEARS }));
}
