import { describe, expect, it } from "vitest";
import {
  ADULT_AGE_YEARS,
  MINIMUM_ACCOUNT_AGE_YEARS,
  assessRegistrationAge,
  calculateAgeYears,
  parseBirthDate,
} from "@/domain/identity/age-policy";

describe("Política de idade no cadastro (LGPD art. 14 / juliapontes#41)", () => {
  it("declara idade mínima de 13 anos e maioridade de 18 anos", () => {
    expect(MINIMUM_ACCOUNT_AGE_YEARS).toBe(13);
    expect(ADULT_AGE_YEARS).toBe(18);
  });

  it("calcula idade em UTC respeitando o dia exato do aniversário", () => {
    const ref = new Date("2026-12-27T12:00:00.000Z");
    expect(calculateAgeYears("2008-12-27", ref)).toBe(18);
    expect(calculateAgeYears("2008-12-28", ref)).toBe(17);
    expect(calculateAgeYears("2013-12-27", ref)).toBe(13);
    expect(calculateAgeYears("2013-12-28", ref)).toBe(12);
    expect(calculateAgeYears("2000-02-29", new Date("2026-02-28T12:00:00.000Z"))).toBe(25);
    expect(calculateAgeYears("2000-02-29", new Date("2026-03-01T12:00:00.000Z"))).toBe(26);
  });

  it("rejeita formato ou data de calendário inválida", () => {
    expect(parseBirthDate("1990-05-10")).not.toBeNull();
    expect(parseBirthDate("2026-02-31")).toBeNull();
    expect(parseBirthDate("2026-13-01")).toBeNull();
    expect(parseBirthDate("2026-00-10")).toBeNull();
    expect(parseBirthDate("27/12/1990")).toBeNull();
    expect(parseBirthDate("1990-5-1")).toBeNull();
    expect(calculateAgeYears("2026-02-31", new Date("2026-12-27T12:00:00.000Z"))).toBeNull();
  });

  it("bloqueia cadastro abaixo da idade mínima, mesmo com consentimento de responsável", () => {
    const res = assessRegistrationAge("2014-12-27", new Date("2026-12-27T12:00:00.000Z"));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("VALIDATION_ERROR");
      expect(res.error.httpStatus).toBe(400);
      expect(res.error.messageKey).toBe("auth.errors.minimumAgeRequired");
    }
  });

  it("marca menores de 18 anos como dependentes de consentimento de responsável", () => {
    const now = new Date("2026-12-27T12:00:00.000Z");

    const minimum = assessRegistrationAge("2013-12-27", now);
    expect(minimum.ok).toBe(true);
    if (minimum.ok) expect(minimum.data).toEqual({ ageYears: 13, isMinor: true });

    const almostAdult = assessRegistrationAge("2008-12-28", now);
    expect(almostAdult.ok).toBe(true);
    if (almostAdult.ok) expect(almostAdult.data).toEqual({ ageYears: 17, isMinor: true });

    const adult = assessRegistrationAge("2008-12-27", now);
    expect(adult.ok).toBe(true);
    if (adult.ok) expect(adult.data).toEqual({ ageYears: 18, isMinor: false });
  });

  it("rejeita data futura, idade implausível e entrada malformada como data inválida", () => {
    const now = new Date("2026-12-27T12:00:00.000Z");
    for (const bad of ["2027-01-01", "1900-01-01", "2026-02-31", "abc", ""]) {
      const res = assessRegistrationAge(bad, now);
      expect(res.ok, bad).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe("VALIDATION_ERROR");
        expect(res.error.messageKey).toBe("auth.errors.invalidBirthDate");
      }
    }
  });
});
