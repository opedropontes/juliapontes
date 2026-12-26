import { describe, expect, it } from "vitest";
import {
  assertWithinModificationWindow,
  computeOutboxRetryDate,
  computeReminderSchedule,
} from "@/domain/booking/reschedule-policy";
import { computeAvailableSlots } from "@/domain/booking/slot-calculator";
import {
  formatBookingDateTime,
  formatCalendarDayHeader,
  isValidIanaTimeZone,
  zonedWallTimeToUtc,
} from "@/domain/booking/timezone";
import type { AvailabilityRuleRecord } from "@/domain/booking/types";

function makeRule(overrides: Partial<AvailabilityRuleRecord> = {}): AvailabilityRuleRecord {
  const now = new Date("2027-01-01T00:00:00.000Z");
  return {
    id: "01950600-0000-7000-8000-000000000099",
    weekday: 1, // segunda-feira
    startTimeLocal: "09:00",
    endTimeLocal: "12:00",
    timezone: "America/Sao_Paulo",
    slotDurationMinutes: 60,
    bufferMinutes: 15,
    isActive: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("Domínio booking — Fusos DST, Slots, Buffer, FreeBusy e Política 24h (Fase 8)", () => {
  it("valida fusos IANA e converte horário civil respeitando horário de verão em Europe/Rome", () => {
    expect(isValidIanaTimeZone("America/Sao_Paulo")).toBe(true);
    expect(isValidIanaTimeZone("Europe/Rome")).toBe(true);
    expect(isValidIanaTimeZone("Invalid/Zone_999")).toBe(false);

    // Inverno na Itália (UTC+1)
    const winterRome = zonedWallTimeToUtc(2027, 1, 15, 10, 0, "Europe/Rome");
    expect(winterRome.toISOString()).toBe("2027-01-15T09:00:00.000Z");

    // Verão na Itália (UTC+2)
    const summerRome = zonedWallTimeToUtc(2027, 7, 15, 10, 0, "Europe/Rome");
    expect(summerRome.toISOString()).toBe("2027-07-15T08:00:00.000Z");

    // São Paulo (UTC-3 sem horário de verão): 09:00 BRT == 12:00 UTC
    const spMorning = zonedWallTimeToUtc(2027, 1, 11, 9, 0, "America/Sao_Paulo");
    expect(spMorning.toISOString()).toBe("2027-01-11T12:00:00.000Z");

    const formattedIt = formatBookingDateTime(
      spMorning,
      new Date(spMorning.getTime() + 3_600_000),
      "Europe/Rome",
      "it",
    );
    expect(formattedIt.timeRangeLocal).toBe("13:00 – 14:00");
    expect(formattedIt.fullLabel).toContain("Europe/Rome");

    const headerPt = formatCalendarDayHeader(spMorning, "America/Sao_Paulo", "pt");
    expect(headerPt.weekdayLabel.toLowerCase()).toBe("segunda-feira");
    expect(headerPt.dayMonthLabel).toBe("11 jan");

    const headerIt = formatCalendarDayHeader(
      zonedWallTimeToUtc(2026, 12, 28, 9, 0, "America/Sao_Paulo"),
      "Europe/Rome",
      "it",
    );
    expect(headerIt.weekdayLabel.toLowerCase()).toBe("lunedì");
    expect(headerIt.dayMonthLabel).toBe("28 dic");
  });

  it("gera slots livres subtraindo antecedência mínima, bloqueios, FreeBusy e buffer de reservas", () => {
    const rule = makeRule({
      weekday: 1, // segunda 2027-01-11
      startTimeLocal: "09:00",
      endTimeLocal: "12:00",
      slotDurationMinutes: 60,
      bufferMinutes: 15,
    });
    // Com 60 min + 15 min buffer em 09:00–12:00 → slots às 09:00 (12:00Z) e 10:15 (13:15Z)
    const nowUtc = new Date("2027-01-10T12:00:00.000Z");
    const fromUtc = new Date("2027-01-11T00:00:00.000Z");
    const toUtc = new Date("2027-01-12T00:00:00.000Z");

    const baseSlots = computeAvailableSlots({
      fromUtc,
      toUtc,
      nowUtc,
      minLeadHours: 6,
      studentTimezone: "America/Sao_Paulo",
      locale: "pt",
      rules: [rule],
      busyIntervals: [],
    });
    expect(baseSlots.length).toBe(2);
    expect(baseSlots[0]?.timeRangeLocal).toBe("09:00 – 10:00");
    expect(baseSlots[1]?.timeRangeLocal).toBe("10:15 – 11:15");

    // Reserva às 09:00 BRT (12:00Z–13:00Z) bloqueia o próprio slot 09:00 e respeita buffer de 15 min
    const afterBooking = computeAvailableSlots({
      fromUtc,
      toUtc,
      nowUtc,
      minLeadHours: 6,
      studentTimezone: "America/Sao_Paulo",
      locale: "pt",
      rules: [rule],
      busyIntervals: [
        {
          startsAt: new Date("2027-01-11T12:00:00.000Z"),
          endsAt: new Date("2027-01-11T13:00:00.000Z"),
          source: "BOOKING",
        },
      ],
    });
    expect(afterBooking.length).toBe(1);
    expect(afterBooking[0]?.timeRangeLocal).toBe("10:15 – 11:15");

    // Compromisso do Circolo Italiano no Google Calendar bloqueia 10:15 BRT (13:15Z–14:15Z)
    const afterGCal = computeAvailableSlots({
      fromUtc,
      toUtc,
      nowUtc,
      minLeadHours: 6,
      studentTimezone: "America/Sao_Paulo",
      locale: "pt",
      rules: [rule],
      busyIntervals: [
        {
          startsAt: new Date("2027-01-11T12:00:00.000Z"),
          endsAt: new Date("2027-01-11T13:00:00.000Z"),
          source: "BOOKING",
        },
        {
          startsAt: new Date("2027-01-11T13:00:00.000Z"),
          endsAt: new Date("2027-01-11T14:30:00.000Z"),
          source: "GOOGLE_CALENDAR",
        },
      ],
    });
    expect(afterGCal.length).toBe(0);
  });

  it("aplica política de reagendamento/cancelamento de 24h e calcula lembretes/backoff corretamente", () => {
    const now = new Date("2027-01-10T12:00:00.000Z");

    const tooClose = assertWithinModificationWindow(
      new Date("2027-01-11T11:59:00.000Z"),
      now,
      24,
    );
    expect(!tooClose.ok && tooClose.error.code === "RESCHEDULE_WINDOW_CLOSED").toBe(true);

    const exactOk = assertWithinModificationWindow(
      new Date("2027-01-11T12:00:00.000Z"),
      now,
      24,
    );
    expect(exactOk.ok).toBe(true);

    // Aula em 48h agenda os dois lembretes (-24h e -1h)
    const twoReminders = computeReminderSchedule(new Date("2027-01-12T12:00:00.000Z"), now);
    expect(twoReminders.map((r) => r.kind)).toEqual(["REMINDER_24H", "REMINDER_1H"]);

    // Aula em 10h agenda apenas o lembrete de -1h
    const oneReminder = computeReminderSchedule(new Date("2027-01-10T22:00:00.000Z"), now);
    expect(oneReminder.map((r) => r.kind)).toEqual(["REMINDER_1H"]);

    // Backoff exponencial do outbox: 1m, 5m, 15m, 60m
    expect(computeOutboxRetryDate(1, now).getTime() - now.getTime()).toBe(60_000);
    expect(computeOutboxRetryDate(2, now).getTime() - now.getTime()).toBe(5 * 60_000);
    expect(computeOutboxRetryDate(3, now).getTime() - now.getTime()).toBe(15 * 60_000);
    expect(computeOutboxRetryDate(4, now).getTime() - now.getTime()).toBe(60 * 60_000);
  });
});
