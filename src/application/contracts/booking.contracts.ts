import { z } from "zod";
import { BOOKING_DISCIPLINES } from "@/domain/booking/types";
import { isValidIanaTimeZone, parseTimeToMinutes } from "@/domain/booking/timezone";

const ianaTimezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine(isValidIanaTimeZone, "Fuso horário inválido.");

const hhmmSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u, "Use o formato HH:mm.");

/**
 * Query de busca de horários livres (`GET /api/booking/slots`).
 */
export const getBookingSlotsQuerySchema = z
  .object({
    from: z.string().datetime({ offset: true }),
    to: z.string().datetime({ offset: true }),
    timezone: ianaTimezoneSchema.default("America/Sao_Paulo"),
  })
  .strict()
  .superRefine((val, ctx) => {
    const fromMs = Date.parse(val.from);
    const toMs = Date.parse(val.to);
    if (toMs <= fromMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["to"],
        message: "A data final deve ser posterior à data inicial.",
      });
    }
    if (toMs - fromMs > 32 * 24 * 3_600_000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["to"],
        message: "Consulte no máximo 31 dias por vez.",
      });
    }
  });

/**
 * Reserva atômica de aula particular 1-a-1 (`POST /api/booking/reserve`).
 */
export const reserveBookingSchema = z
  .object({
    startAtUtc: z.string().datetime({ offset: true }),
    durationMinutes: z.coerce.number().int().min(30).max(120).default(60),
    discipline: z.enum(BOOKING_DISCIPLINES),
    studentTimezone: ianaTimezoneSchema.default("America/Sao_Paulo"),
    notes: z.string().trim().max(500).optional(),
    idempotencyKey: z.string().uuid(),
    locale: z.enum(["pt", "it"]).default("pt"),
  })
  .strict();

export type ReserveBookingInput = z.infer<typeof reserveBookingSchema>;

/**
 * Reagendamento de aula 1-a-1 (`POST /api/booking/[bookingId]/reschedule`).
 */
export const rescheduleBookingSchema = z
  .object({
    newStartAtUtc: z.string().datetime({ offset: true }),
    studentTimezone: ianaTimezoneSchema.default("America/Sao_Paulo"),
    locale: z.enum(["pt", "it"]).default("pt"),
  })
  .strict();

export type RescheduleBookingInput = z.infer<typeof rescheduleBookingSchema>;

/**
 * Cancelamento de aula 1-a-1 (`POST /api/booking/[bookingId]/cancel`).
 */
export const cancelBookingSchema = z
  .object({
    reason: z.string().trim().max(300).optional(),
    locale: z.enum(["pt", "it"]).default("pt"),
  })
  .strict();

export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;

/**
 * Cadastro de regra semanal recorrente de disponibilidade (`POST /api/admin/booking/rules`).
 */
export const createAvailabilityRuleSchema = z
  .object({
    weekday: z.coerce.number().int().min(0).max(6),
    startTimeLocal: hhmmSchema,
    endTimeLocal: hhmmSchema,
    timezone: ianaTimezoneSchema.default("America/Sao_Paulo"),
    slotDurationMinutes: z.coerce.number().int().min(30).max(120).default(60),
    bufferMinutes: z.coerce.number().int().min(0).max(60).default(15),
  })
  .strict()
  .superRefine((val, ctx) => {
    const startMin = parseTimeToMinutes(val.startTimeLocal);
    const endMin = parseTimeToMinutes(val.endTimeLocal);
    if (endMin - startMin < val.slotDurationMinutes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endTimeLocal"],
        message: "O horário final deve comportar ao menos uma aula completa.",
      });
    }
  });

export type CreateAvailabilityRuleInput = z.infer<typeof createAvailabilityRuleSchema>;

/**
 * Bloqueio manual de férias, feriado ou compromisso (`POST /api/admin/booking/blocks`).
 */
export const createAvailabilityBlockSchema = z
  .object({
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    reason: z.string().trim().min(3).max(200),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (Date.parse(val.endsAt) <= Date.parse(val.startsAt)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endsAt"],
        message: "O término deve ser posterior ao início.",
      });
    }
  });

export type CreateAvailabilityBlockInput = z.infer<typeof createAvailabilityBlockSchema>;

/**
 * Política geral de agendamento (`PUT /api/admin/booking/policy`).
 */
export const updateBookingPolicySchema = z
  .object({
    defaultMeetingProvider: z.enum(["ZOOM", "GOOGLE_MEET"]),
    rescheduleMinHours: z.coerce.number().int().min(1).max(168),
    minLeadHours: z.coerce.number().int().min(1).max(72),
    fallbackMeetingUrl: z
      .string()
      .trim()
      .max(300)
      .optional()
      .refine((value) => {
        if (!value) return true;
        try {
          return new URL(value).protocol === "https:";
        } catch {
          return false;
        }
      }, "O link reserva precisa começar com https://."),
  })
  .strict();

export type UpdateBookingPolicyInput = z.infer<typeof updateBookingPolicySchema>;
