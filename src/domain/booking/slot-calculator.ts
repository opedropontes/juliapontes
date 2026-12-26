import type { SupportedLocale } from "@/domain/identity/types";
import {
  formatBookingDateTime,
  getZonedDateParts,
  isValidIanaTimeZone,
  parseTimeToMinutes,
  zonedWallTimeToUtc,
} from "./timezone";
import type { AvailabilityRuleRecord, AvailableSlot, BusyInterval } from "./types";

export interface ComputeAvailableSlotsInput {
  readonly fromUtc: Date;
  readonly toUtc: Date;
  readonly nowUtc: Date;
  readonly minLeadHours: number;
  readonly studentTimezone: string;
  readonly locale: SupportedLocale;
  readonly rules: readonly AvailabilityRuleRecord[];
  readonly busyIntervals: readonly BusyInterval[];
  readonly durationMinutesOverride?: number;
}

function intervalsOverlap(aStartMs: number, aEndMs: number, bStartMs: number, bEndMs: number): boolean {
  return aStartMs < bEndMs && aEndMs > bStartMs;
}

function addCalendarDays(
  year: number,
  month: number,
  day: number,
  deltaDays: number,
): { readonly year: number; readonly month: number; readonly day: number; readonly weekday: number } {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays, 12, 0, 0, 0));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    weekday: d.getUTCDay(),
  };
}

/**
 * Calcula horários livres a partir das regras semanais ativas (no fuso da professora),
 * subtraindo antecedência mínima, bloqueios manuais, reservas `HOLD`/`CONFIRMED` (com buffer
 * de descanso em ambos os lados) e intervalos ocupados do Google Calendar FreeBusy.
 */
export function computeAvailableSlots(input: ComputeAvailableSlotsInput): readonly AvailableSlot[] {
  const activeRules = input.rules.filter((rule) => rule.isActive);
  if (activeRules.length === 0 || input.toUtc.getTime() <= input.fromUtc.getTime()) {
    return Object.freeze([]);
  }

  const studentTz = isValidIanaTimeZone(input.studentTimezone)
    ? input.studentTimezone
    : "America/Sao_Paulo";
  const minStartMs = Math.max(
    input.fromUtc.getTime(),
    input.nowUtc.getTime() + input.minLeadHours * 3_600_000,
  );
  const maxStartWindowEndMs = input.toUtc.getTime();

  // Deduplicação por timestamp de início UTC para evitar slots repetidos se regras se sobrepuserem
  const seenStarts = new Set<number>();
  const collected: Array<{ readonly startMs: number; readonly slot: AvailableSlot }> = [];

  for (const rule of activeRules) {
    const teacherTz = isValidIanaTimeZone(rule.timezone) ? rule.timezone : "America/Sao_Paulo";
    const startMinutes = parseTimeToMinutes(rule.startTimeLocal);
    const endMinutes = parseTimeToMinutes(rule.endTimeLocal);
    const durationMinutes = input.durationMinutesOverride ?? rule.slotDurationMinutes;
    const bufferMinutes = Math.max(0, rule.bufferMinutes);

    if (durationMinutes < 30 || endMinutes - startMinutes < durationMinutes) {
      continue;
    }

    // Varre dias do fuso da professora com margem de ±1 dia para cobrir diferenças de fuso
    const firstTeacherDate = getZonedDateParts(input.fromUtc, teacherTz);
    const lastTeacherDate = getZonedDateParts(input.toUtc, teacherTz);
    const startDayCursor = addCalendarDays(
      firstTeacherDate.year,
      firstTeacherDate.month,
      firstTeacherDate.day,
      -1,
    );
    const endDayLimitUtc = Date.UTC(
      lastTeacherDate.year,
      lastTeacherDate.month - 1,
      lastTeacherDate.day + 1,
      12,
      0,
      0,
      0,
    );

    const stepMinutes = durationMinutes + bufferMinutes;
    const bufferMs = bufferMinutes * 60_000;

    for (let offset = 0; offset < 40; offset++) {
      const day = addCalendarDays(
        startDayCursor.year,
        startDayCursor.month,
        startDayCursor.day,
        offset,
      );
      if (Date.UTC(day.year, day.month - 1, day.day, 12, 0, 0, 0) > endDayLimitUtc) {
        break;
      }
      if (day.weekday !== rule.weekday) {
        continue;
      }

      for (let cursorMin = startMinutes; cursorMin + durationMinutes <= endMinutes; cursorMin += stepMinutes) {
        const hour = Math.floor(cursorMin / 60);
        const minute = cursorMin % 60;
        const slotStart = zonedWallTimeToUtc(day.year, day.month, day.day, hour, minute, teacherTz);
        const slotStartMs = slotStart.getTime();
        const slotEndMs = slotStartMs + durationMinutes * 60_000;

        if (slotStartMs < minStartMs || slotEndMs > maxStartWindowEndMs) {
          continue;
        }
        if (seenStarts.has(slotStartMs)) {
          continue;
        }

        // Checa conflito contra bloqueios, reservas existentes (aplicando buffer apenas em reservas) e FreeBusy
        const conflicts = input.busyIntervals.some((busy) => {
          const busyStartMs =
            busy.source === "BOOKING" ? busy.startsAt.getTime() - bufferMs : busy.startsAt.getTime();
          const busyEndMs =
            busy.source === "BOOKING" ? busy.endsAt.getTime() + bufferMs : busy.endsAt.getTime();
          return intervalsOverlap(slotStartMs, slotEndMs, busyStartMs, busyEndMs);
        });

        if (conflicts) {
          continue;
        }

        seenStarts.add(slotStartMs);
        const slotEnd = new Date(slotEndMs);
        const formatted = formatBookingDateTime(slotStart, slotEnd, studentTz, input.locale);

        collected.push({
          startMs: slotStartMs,
          slot: Object.freeze({
            startAtUtc: slotStart.toISOString(),
            endAtUtc: slotEnd.toISOString(),
            durationMinutes,
            dateKeyLocal: formatted.dateKeyLocal,
            timeRangeLocal: formatted.timeRangeLocal,
            dayLabelLocal: formatted.dayLabelLocal,
          }),
        });
      }
    }
  }

  collected.sort((a, b) => a.startMs - b.startMs);
  return Object.freeze(collected.map((entry) => entry.slot));
}
