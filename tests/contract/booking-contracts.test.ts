import { describe, expect, it } from "vitest";
import {
  createAvailabilityBlockSchema,
  createAvailabilityRuleSchema,
  getBookingSlotsQuerySchema,
  reserveBookingSchema,
  updateBookingPolicySchema,
} from "@/application/contracts/booking.contracts";
import { generateUuidV7 } from "@/domain/shared/uuid";

describe("Contratos Schema-First — Agenda 1-a-1 & Notificações (Fase 8)", () => {
  it("rejeita campos injetados extras no payload de reserva (strict) e valida fuso IANA", () => {
    const valid = reserveBookingSchema.safeParse({
      startAtUtc: "2027-01-11T12:00:00.000Z",
      durationMinutes: 60,
      discipline: "ITALIAN",
      studentTimezone: "Europe/Rome",
      notes: "Preparação para viagem",
      idempotencyKey: generateUuidV7(),
      locale: "pt",
    });
    expect(valid.success).toBe(true);

    const malicious = reserveBookingSchema.safeParse({
      startAtUtc: "2027-01-11T12:00:00.000Z",
      durationMinutes: 60,
      discipline: "ITALIAN",
      studentTimezone: "America/Sao_Paulo",
      idempotencyKey: generateUuidV7(),
      locale: "pt",
      bypassCreditCheck: true,
    });
    expect(malicious.success).toBe(false);

    const badTz = reserveBookingSchema.safeParse({
      startAtUtc: "2027-01-11T12:00:00.000Z",
      durationMinutes: 60,
      discipline: "PORTUGUESE",
      studentTimezone: "Mars/Olympus_Mons",
      idempotencyKey: generateUuidV7(),
      locale: "pt",
    });
    expect(badTz.success).toBe(false);
  });

  it("limita consulta de slots a no máximo 31 dias e exige intervalos válidos", () => {
    expect(
      getBookingSlotsQuerySchema.safeParse({
        from: "2027-01-01T00:00:00.000Z",
        to: "2027-03-01T00:00:00.000Z",
        timezone: "America/Sao_Paulo",
      }).success,
    ).toBe(false);

    expect(
      createAvailabilityRuleSchema.safeParse({
        weekday: 1,
        startTimeLocal: "10:00",
        endTimeLocal: "10:30",
        timezone: "America/Sao_Paulo",
        slotDurationMinutes: 60,
        bufferMinutes: 15,
      }).success,
    ).toBe(false);

    expect(
      createAvailabilityBlockSchema.safeParse({
        startsAt: "2027-01-12T12:00:00.000Z",
        endsAt: "2027-01-11T12:00:00.000Z",
        reason: "Férias",
      }).success,
    ).toBe(false);

    expect(
      updateBookingPolicySchema.safeParse({
        defaultMeetingProvider: "ZOOM",
        rescheduleMinHours: 24,
        minLeadHours: 6,
        fallbackMeetingUrl: "http://insecure-link.example",
      }).success,
    ).toBe(false);
  });
});
