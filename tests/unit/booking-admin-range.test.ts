import { describe, expect, it, vi } from "vitest";
import { BookingService, type BookingServiceDeps } from "@/application/booking/booking.service";
import type { OutboxProcessorService } from "@/application/notifications/outbox-processor.service";
import type { PrivateLessonBookingRecord } from "@/domain/booking/types";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import type {
  BookingRepositoryPort,
  CalendarProviderPort,
  VideoMeetingPort,
} from "@/domain/ports/booking.ports";
import type { SecretCipherPort } from "@/domain/ports/security.ports";

const NOW = new Date("2026-12-30T12:00:00.000Z");
const FROM_ISO = "2026-12-28T03:00:00.000Z";
const TO_ISO = "2027-01-04T02:59:59.999Z";

const BOOKING_ID = "01950a00-0000-7000-8000-000000000101";

function makeActor(role: UserRole, twoFactorVerified = role === "ADMIN"): AuthenticatedActor {
  return {
    sessionId: "sessao-teste",
    twoFactorEnabled: role === "ADMIN",
    twoFactorVerifiedAt: twoFactorVerified ? NOW : null,
    user: {
      id: `${role.toLowerCase()}-1`,
      name: "Ator Teste",
      email: `${role.toLowerCase()}-1@juliapontes.test`,
      passwordHash: null,
      emailVerifiedAt: NOW,
      role,
      preferredLocale: "pt",
      phone: null,
      birthDate: null,
      guardianName: null,
      guardianEmail: null,
      guardianConsentAt: null,
      acceptedTermsAt: NOW,
      marketingConsentAt: null,
      anonymizedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    },
  };
}

const ADMIN = makeActor("ADMIN");
const ADMIN_NO_2FA = makeActor("ADMIN", false);
const EDITOR = makeActor("EDITOR");

function bookingRecord(overrides: Partial<PrivateLessonBookingRecord> = {}): PrivateLessonBookingRecord {
  return {
    id: BOOKING_ID,
    studentUserId: "01950a00-0000-7000-8000-000000000401",
    studentName: "Maria Rossi",
    studentEmail: "maria@juliapontes.test",
    discipline: "ITALIAN",
    startsAt: new Date("2026-12-29T14:00:00.000Z"),
    endsAt: new Date("2026-12-29T15:00:00.000Z"),
    studentTimezone: "America/Sao_Paulo",
    status: "CONFIRMED",
    holdExpiresAt: null,
    meetingProvider: "ZOOM",
    meetingJoinUrl: null,
    meetingExternalId: null,
    googleCalendarEventId: null,
    studentNotes: null,
    idempotencyKey: "idem-range-1",
    rescheduledFromBookingId: null,
    canceledAt: null,
    createdAt: new Date("2026-12-01T10:00:00.000Z"),
    updatedAt: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function makeService(
  listAdminBookingsInRange: BookingRepositoryPort["listAdminBookingsInRange"] = vi.fn(async () => [
    bookingRecord(),
  ]),
) {
  const deps: BookingServiceDeps = {
    repo: {
      listAdminBookingsInRange,
      appendAuditLog: vi.fn(async () => undefined),
    } as unknown as BookingRepositoryPort,
    calendarPort: { isConfigured: () => false } as unknown as CalendarProviderPort,
    videoMeetingPort: {} as unknown as VideoMeetingPort,
    outboxProcessor: {} as unknown as OutboxProcessorService,
    cipher: { hmacHex: () => null } as unknown as SecretCipherPort,
    clock: { now: () => NOW },
    defaultPolicy: {
      defaultMeetingProvider: "ZOOM",
      rescheduleMinHours: 24,
      minLeadHours: 6,
      fallbackMeetingUrl: null,
    },
    logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  };
  return { service: new BookingService(deps), listAdminBookingsInRange };
}

describe("BookingService.listAdminBookingsInRange (Aulas 101 — Fase D3)", () => {
  it("ADMIN com 2FA recebe as reservas do intervalo e o repositório é chamado com datas UTC", async () => {
    const { service, listAdminBookingsInRange } = makeService();

    const res = await service.listAdminBookingsInRange(ADMIN, FROM_ISO, TO_ISO);

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual([bookingRecord()]);
    expect(listAdminBookingsInRange).toHaveBeenCalledWith(
      new Date(FROM_ISO),
      new Date(TO_ISO),
    );
  });

  it("exige booking:manage_schedule (EDITOR → FORBIDDEN; ADMIN sem 2FA → TWO_FACTOR_REQUIRED; sem ator → UNAUTHORIZED)", async () => {
    const cases = [
      [null, "UNAUTHORIZED"],
      [EDITOR, "FORBIDDEN"],
      [ADMIN_NO_2FA, "TWO_FACTOR_REQUIRED"],
    ] as const;

    for (const [actor, code] of cases) {
      const { service, listAdminBookingsInRange } = makeService();
      const res = await service.listAdminBookingsInRange(actor, FROM_ISO, TO_ISO);

      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe(code);
      expect(listAdminBookingsInRange).not.toHaveBeenCalled();
    }
  });

  it("recusa ISO inválido ou intervalo invertido com VALIDATION_ERROR 400 sem chamar o repositório", async () => {
    for (const [fromIso, toIso] of [
      ["não-é-data", TO_ISO],
      [FROM_ISO, "lixo"],
      [TO_ISO, FROM_ISO],
      [FROM_ISO, FROM_ISO],
    ] as const) {
      const { service, listAdminBookingsInRange } = makeService();
      const res = await service.listAdminBookingsInRange(ADMIN, fromIso, toIso);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe("VALIDATION_ERROR");
        expect(res.error.httpStatus).toBe(400);
        expect(res.error.messageKey).toBe("booking.errors.invalidDateRange");
      }
      expect(listAdminBookingsInRange).not.toHaveBeenCalled();
    }
  });

  it("propaga o erro do repositório sem engolir (rejeita a promessa)", async () => {
    const { service } = makeService(async () => {
      throw new Error("db down");
    });

    await expect(service.listAdminBookingsInRange(ADMIN, FROM_ISO, TO_ISO)).rejects.toThrow(
      "db down",
    );
  });

  it("devolve lista vazia quando o intervalo não tem reservas", async () => {
    const { service } = makeService(async () => []);

    const res = await service.listAdminBookingsInRange(ADMIN, FROM_ISO, TO_ISO);

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual([]);
  });
});
