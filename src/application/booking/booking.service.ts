import type {
  CancelBookingInput,
  CreateAvailabilityBlockInput,
  CreateAvailabilityRuleInput,
  RescheduleBookingInput,
  ReserveBookingInput,
  UpdateBookingPolicyInput,
} from "@/application/contracts/booking.contracts";
import type { RequestContext } from "@/application/identity/identity.service";
import type { OutboxProcessorService } from "@/application/notifications/outbox-processor.service";
import {
  assertWithinModificationWindow,
  computeReminderSchedule,
} from "@/domain/booking/reschedule-policy";
import { computeAvailableSlots } from "@/domain/booking/slot-calculator";
import type {
  AdminScheduleOverview,
  AvailabilityBlockRecord,
  AvailabilityRuleRecord,
  AvailableSlot,
  BookingPolicySettings,
  BusyInterval,
  PrivateLessonBookingRecord,
  StudentBookingDashboard,
} from "@/domain/booking/types";
import { assertPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor, SupportedLocale } from "@/domain/identity/types";
import type {
  BookingRepositoryPort,
  CalendarProviderPort,
  VideoMeetingPort,
} from "@/domain/ports/booking.ports";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { LoggerPort } from "@/domain/ports/logger.port";
import type { SecretCipherPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";

export interface BookingServiceDeps {
  readonly repo: BookingRepositoryPort;
  readonly calendarPort: CalendarProviderPort;
  readonly videoMeetingPort: VideoMeetingPort;
  readonly outboxProcessor: OutboxProcessorService;
  readonly cipher: SecretCipherPort;
  readonly clock: ClockPort;
  readonly defaultPolicy: BookingPolicySettings;
  /** Logger estruturado injetado pelo container (aplicação não importa infrastructure). */
  readonly logger: LoggerPort;
}

/**
 * Casos de uso dos módulos `booking` e `notifications` (ADR-0005).
 * Toda autorização é validada na camada de aplicação (defesa em profundidade).
 */
export class BookingService {
  private readonly deps: BookingServiceDeps;

  constructor(deps: BookingServiceDeps) {
    this.deps = deps;
  }

  private async collectBusyIntervals(
    fromUtc: Date,
    toUtc: Date,
  ): Promise<Result<readonly BusyInterval[], AppError>> {
    const [blocks, bookings, gcalRes] = await Promise.all([
      this.deps.repo.listAvailabilityBlocks(fromUtc, toUtc),
      this.deps.repo.listActiveBookingsInRange(fromUtc, toUtc),
      this.deps.calendarPort.listBusyIntervals({ fromUtc, toUtc }),
    ]);

    const intervals: BusyInterval[] = [];
    for (const block of blocks) {
      intervals.push({ startsAt: block.startsAt, endsAt: block.endsAt, source: "BLOCK" });
    }
    for (const booking of bookings) {
      intervals.push({ startsAt: booking.startsAt, endsAt: booking.endsAt, source: "BOOKING" });
    }
    if (gcalRes.ok) {
      intervals.push(...gcalRes.data);
    } else if (this.deps.calendarPort.isConfigured()) {
      // Se o Google Calendar estiver configurado e falhar temporariamente, falha fechado na reserva
      return gcalRes;
    }

    return ok(Object.freeze(intervals));
  }

  // ============================================================================
  // Fluxos do Aluno (`/aluno/agenda` & `/api/booking/**`)
  // ============================================================================

  async listAvailableSlots(
    actor: AuthenticatedActor | null,
    input: {
      readonly fromUtc: Date;
      readonly toUtc: Date;
      readonly timezone: string;
      readonly locale: SupportedLocale;
    },
  ): Promise<Result<{ readonly slots: readonly AvailableSlot[]; readonly policy: BookingPolicySettings }, AppError>> {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const [policy, rules, busyRes] = await Promise.all([
      this.deps.repo.getBookingPolicy(this.deps.defaultPolicy),
      this.deps.repo.listAvailabilityRules(true),
      this.collectBusyIntervals(input.fromUtc, input.toUtc),
    ]);

    if (!busyRes.ok) {
      return busyRes;
    }

    const slots = computeAvailableSlots({
      fromUtc: input.fromUtc,
      toUtc: input.toUtc,
      nowUtc: this.deps.clock.now(),
      minLeadHours: policy.minLeadHours,
      studentTimezone: input.timezone,
      locale: input.locale,
      rules,
      busyIntervals: busyRes.data,
    });

    return ok(Object.freeze({ slots, policy }));
  }

  async getStudentBookingDashboard(
    actor: AuthenticatedActor | null,
  ): Promise<Result<StudentBookingDashboard, AppError>> {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const [creditBalance, policy, bookings, ledgerEntries] = await Promise.all([
      this.deps.repo.getCreditBalance(auth.data.user.id),
      this.deps.repo.getBookingPolicy(this.deps.defaultPolicy),
      this.deps.repo.listStudentBookings(auth.data.user.id, 30),
      this.deps.repo.listCreditLedgerEntries(auth.data.user.id, 20),
    ]);

    return ok(
      Object.freeze({
        creditBalance,
        policy,
        externalCalendarConnected: this.deps.calendarPort.isConfigured(),
        externalVideoConnected: this.deps.videoMeetingPort.isZoomConfigured(),
        bookings,
        ledgerEntries,
      }),
    );
  }

  async reserveLesson(
    actor: AuthenticatedActor | null,
    input: ReserveBookingInput,
  ): Promise<
    Result<{ readonly booking: PrivateLessonBookingRecord; readonly creditBalance: number }, AppError>
  > {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const startsAt = new Date(input.startAtUtc);
    const endsAt = new Date(startsAt.getTime() + input.durationMinutes * 60_000);

    const [policy, rules] = await Promise.all([
      this.deps.repo.getBookingPolicy(this.deps.defaultPolicy),
      this.deps.repo.listAvailabilityRules(true),
    ]);

    // Revalida janela exata + FreeBusy em tempo real antes de debitar crédito
    const windowFrom = new Date(startsAt.getTime() - 2 * 3_600_000);
    const windowTo = new Date(endsAt.getTime() + 2 * 3_600_000);
    const busyRes = await this.collectBusyIntervals(windowFrom, windowTo);
    if (!busyRes.ok) return busyRes;

    const available = computeAvailableSlots({
      fromUtc: windowFrom,
      toUtc: windowTo,
      nowUtc: now,
      minLeadHours: policy.minLeadHours,
      studentTimezone: input.studentTimezone,
      locale: input.locale,
      rules,
      busyIntervals: busyRes.data,
      durationMinutesOverride: input.durationMinutes,
    });

    const matchesValidSlot = available.some(
      (slot) => Date.parse(slot.startAtUtc) === startsAt.getTime(),
    );
    if (!matchesValidSlot) {
      return err(createAppError("CONFLICT_SLOT_UNAVAILABLE", 409, "booking.errors.slotUnavailable"));
    }

    const bookingId = generateUuidV7();
    const createMeetingJobId = generateUuidV7();
    const reminders = computeReminderSchedule(startsAt, now).map((item) => ({
      id: generateUuidV7(),
      kind: item.kind,
      runAt: item.runAt,
    }));

    const txRes = await this.deps.repo.createBookingWithCreditDebitTransaction({
      bookingId,
      studentUserId: auth.data.user.id,
      studentEmail: auth.data.user.email,
      studentName: auth.data.user.name,
      discipline: input.discipline,
      startsAt,
      endsAt,
      studentTimezone: input.studentTimezone,
      meetingProvider: policy.defaultMeetingProvider,
      studentNotes: input.notes?.trim() ? input.notes.trim() : null,
      idempotencyKey: input.idempotencyKey,
      locale: input.locale,
      reminderJobs: reminders,
      createMeetingJobId,
      confirmationEmailJobId: generateUuidV7(),
      ledgerDebitId: generateUuidV7(),
    });

    if (!txRes.ok) return txRes;

    // Dreno imediato em melhor esforço para gerar link da sala mesmo sem worker separado
    // em dev: primeiro o job desta reserva (o FIFO pode ser faminto pelo backlog de
    // e-mails ORDER_PAID antigos), depois o backlog geral.
    try {
      await this.deps.outboxProcessor.processJobsByIds([createMeetingJobId]);
      await this.deps.outboxProcessor.processPendingJobs(4);
    } catch (error) {
      // Worker retomará o job pendente via backoff exponencial
      this.deps.logger.warn("booking.outbox_drain_failed", { action: "reserve", error });
    }

    const refreshed =
      (await this.deps.repo.getBookingById(txRes.data.booking.id)) ?? txRes.data.booking;
    return ok({ booking: refreshed, creditBalance: txRes.data.creditBalance });
  }

  async rescheduleLesson(
    actor: AuthenticatedActor | null,
    bookingId: string,
    input: RescheduleBookingInput,
  ): Promise<
    Result<{ readonly booking: PrivateLessonBookingRecord; readonly creditBalance: number }, AppError>
  > {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const existing = await this.deps.repo.getBookingById(bookingId);
    // Anti-IDOR: aluno só reagenda a própria aula
    if (!existing || existing.studentUserId !== auth.data.user.id) {
      return err(createAppError("NOT_FOUND", 404, "booking.errors.bookingNotFound"));
    }

    const now = this.deps.clock.now();
    const policy = await this.deps.repo.getBookingPolicy(this.deps.defaultPolicy);
    const windowCheck = assertWithinModificationWindow(
      existing.startsAt,
      now,
      policy.rescheduleMinHours,
    );
    if (!windowCheck.ok) return windowCheck;

    const durationMinutes = Math.max(
      30,
      Math.round((existing.endsAt.getTime() - existing.startsAt.getTime()) / 60_000),
    );
    const newStartsAt = new Date(input.newStartAtUtc);
    const newEndsAt = new Date(newStartsAt.getTime() + durationMinutes * 60_000);

    // Revalida FreeBusy e grade para o novo horário
    const windowFrom = new Date(newStartsAt.getTime() - 2 * 3_600_000);
    const windowTo = new Date(newEndsAt.getTime() + 2 * 3_600_000);
    const [rules, busyRes] = await Promise.all([
      this.deps.repo.listAvailabilityRules(true),
      this.collectBusyIntervals(windowFrom, windowTo),
    ]);
    if (!busyRes.ok) return busyRes;

    const available = computeAvailableSlots({
      fromUtc: windowFrom,
      toUtc: windowTo,
      nowUtc: now,
      minLeadHours: policy.minLeadHours,
      studentTimezone: input.studentTimezone,
      locale: input.locale,
      rules,
      busyIntervals: busyRes.data,
      durationMinutesOverride: durationMinutes,
    });

    if (!available.some((slot) => Date.parse(slot.startAtUtc) === newStartsAt.getTime())) {
      return err(createAppError("CONFLICT_SLOT_UNAVAILABLE", 409, "booking.errors.slotUnavailable"));
    }

    const newBookingId = generateUuidV7();
    const cancelOldMeetingJobId = generateUuidV7();
    const createMeetingJobId = generateUuidV7();
    const emailJobId = generateUuidV7();
    const reminders = computeReminderSchedule(newStartsAt, now).map((item) => ({
      id: generateUuidV7(),
      kind: item.kind,
      runAt: item.runAt,
    }));

    const txRes = await this.deps.repo.rescheduleBookingTransaction({
      oldBookingId: existing.id,
      newBookingId,
      studentUserId: auth.data.user.id,
      studentEmail: auth.data.user.email,
      studentName: auth.data.user.name,
      newStartsAt,
      newEndsAt,
      studentTimezone: input.studentTimezone,
      meetingProvider: policy.defaultMeetingProvider,
      locale: input.locale,
      newIdempotencyKey: generateUuidV7(),
      reminderJobs: reminders,
      cancelOldMeetingJobId,
      createMeetingJobId,
      emailJobId,
    });

    if (!txRes.ok) return txRes;

    try {
      await this.deps.outboxProcessor.processJobsByIds([cancelOldMeetingJobId, createMeetingJobId]);
      await this.deps.outboxProcessor.processPendingJobs(5);
    } catch (error) {
      // Worker retomará
      this.deps.logger.warn("booking.outbox_drain_failed", { action: "reschedule", error });
    }

    const refreshed =
      (await this.deps.repo.getBookingById(txRes.data.booking.id)) ?? txRes.data.booking;
    return ok({ booking: refreshed, creditBalance: txRes.data.creditBalance });
  }

  async cancelLesson(
    actor: AuthenticatedActor | null,
    bookingId: string,
    input: CancelBookingInput,
  ): Promise<
    Result<{ readonly booking: PrivateLessonBookingRecord; readonly creditBalance: number }, AppError>
  > {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const existing = await this.deps.repo.getBookingById(bookingId);
    const isAdmin =
      auth.data.user.role === "ADMIN" && auth.data.twoFactorVerifiedAt !== null;

    // Anti-IDOR: apenas o próprio aluno ou ADMIN com 2FA
    if (!existing || (!isAdmin && existing.studentUserId !== auth.data.user.id)) {
      return err(createAppError("NOT_FOUND", 404, "booking.errors.bookingNotFound"));
    }

    const now = this.deps.clock.now();
    const policy = await this.deps.repo.getBookingPolicy(this.deps.defaultPolicy);
    const isTeacherCancel = isAdmin && existing.studentUserId !== auth.data.user.id;

    if (!isTeacherCancel) {
      const windowCheck = assertWithinModificationWindow(
        existing.startsAt,
        now,
        policy.rescheduleMinHours,
      );
      if (!windowCheck.ok) return windowCheck;
    }

    const fullBooking = await this.deps.repo.getBookingWithStudentById(existing.id);
    const cancelMeetingJobId = generateUuidV7();
    const emailJobId = generateUuidV7();

    const txRes = await this.deps.repo.cancelBookingWithRefundTransaction({
      bookingId: existing.id,
      studentUserId: existing.studentUserId,
      studentEmail: fullBooking?.studentEmail ?? auth.data.user.email,
      studentName: fullBooking?.studentName ?? auth.data.user.name,
      status: isTeacherCancel ? "CANCELED_BY_TEACHER" : "CANCELED_BY_STUDENT",
      refundCredit: true,
      refundLedgerId: generateUuidV7(),
      reason: input.reason?.trim() ? input.reason.trim() : null,
      locale: input.locale,
      cancelMeetingJobId,
      emailJobId,
      now,
    });

    if (!txRes.ok) return txRes;

    try {
      await this.deps.outboxProcessor.processJobsByIds([cancelMeetingJobId, emailJobId]);
      await this.deps.outboxProcessor.processPendingJobs(4);
    } catch (error) {
      // Worker retomará
      this.deps.logger.warn("booking.outbox_drain_failed", { action: "cancel", error });
    }

    return txRes;
  }

  // ============================================================================
  // Gestão Administrativa (`/admin/agenda` — `ADMIN` + 2FA obrigatório)
  // ============================================================================

  async getAdminScheduleOverview(
    actor: AuthenticatedActor | null,
    includeDeleted = false,
  ): Promise<Result<AdminScheduleOverview, AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;

    const [policy, rules, blocks, bookings, outboxSummary] = await Promise.all([
      this.deps.repo.getBookingPolicy(this.deps.defaultPolicy),
      this.deps.repo.listAvailabilityRules(false, includeDeleted),
      this.deps.repo.listUpcomingAvailabilityBlocks(40, includeDeleted),
      this.deps.repo.listAdminBookings(50),
      this.deps.repo.getOutboxQueueSummary(),
    ]);

    return ok(
      Object.freeze({
        policy,
        rules,
        blocks,
        bookings,
        outboxSummary,
        googleCalendarConfigured: this.deps.calendarPort.isConfigured(),
        zoomConfigured: this.deps.videoMeetingPort.isZoomConfigured(),
      }),
    );
  }

  /**
   * Lista as reservas de Aulas 101 com `starts_at` no intervalo `[fromIso, toIso]` (inclusivo).
   *
   * @param actor Ator autenticado; exige `booking:manage_schedule` (ADMIN com 2FA).
   * @param fromIso Início do intervalo em ISO-8601.
   * @param toIso Fim do intervalo em ISO-8601 (estritamente posterior a `fromIso`).
   * @returns Reservas ordenadas por `starts_at` crescente (com nome/e-mail do aluno).
   * @throws Nunca lança — ISO inválido ou intervalo invertido vira `400 VALIDATION_ERROR`.
   * @example
   * const res = await bookingService.listAdminBookingsInRange(admin, fromIso, toIso);
   * if (res.ok) res.data.map((b) => b.startsAt.toISOString());
   */
  async listAdminBookingsInRange(
    actor: AuthenticatedActor | null,
    fromIso: string,
    toIso: string,
  ): Promise<Result<readonly PrivateLessonBookingRecord[], AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;

    const from = new Date(fromIso);
    const to = new Date(toIso);
    if (
      Number.isNaN(from.getTime()) ||
      Number.isNaN(to.getTime()) ||
      to.getTime() <= from.getTime()
    ) {
      return err(createAppError("VALIDATION_ERROR", 400, "booking.errors.invalidDateRange"));
    }

    return ok(await this.deps.repo.listAdminBookingsInRange(from, to));
  }

  async addAvailabilityRule(
    actor: AuthenticatedActor | null,
    input: CreateAvailabilityRuleInput,
    reqCtx?: RequestContext,
  ): Promise<Result<AvailabilityRuleRecord, AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;

    const created = await this.deps.repo.createAvailabilityRule({
      id: generateUuidV7(),
      weekday: input.weekday,
      startTimeLocal: input.startTimeLocal,
      endTimeLocal: input.endTimeLocal,
      timezone: input.timezone,
      slotDurationMinutes: input.slotDurationMinutes,
      bufferMinutes: input.bufferMinutes,
    });

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(),
      actorUserId: auth.data.user.id,
      action: "BOOKING_RULE_CREATED",
      resourceType: "availability_rule",
      resourceId: created.id,
      metadataSafe: {
        weekday: created.weekday,
        startTimeLocal: created.startTimeLocal,
        endTimeLocal: created.endTimeLocal,
        timezone: created.timezone,
      },
      ipHash: reqCtx ? this.deps.cipher.hmacHex(reqCtx.clientIp) : null,
    });

    return ok(created);
  }

  async removeAvailabilityRule(
    actor: AuthenticatedActor | null,
    ruleId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;

    const deleted = await this.deps.repo.deleteAvailabilityRule(ruleId);
    if (!deleted) {
      return err(createAppError("NOT_FOUND", 404, "booking.errors.ruleNotFound"));
    }

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(),
      actorUserId: auth.data.user.id,
      action: "BOOKING_RULE_DELETED",
      resourceType: "availability_rule",
      resourceId: ruleId,
      metadataSafe: {},
      ipHash: reqCtx ? this.deps.cipher.hmacHex(reqCtx.clientIp) : null,
    });

    return ok(undefined);
  }

  async restoreAvailabilityRule(
    actor: AuthenticatedActor | null,
    ruleId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;

    if (!this.deps.repo.restoreAvailabilityRule) {
      return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    }
    const restored = await this.deps.repo.restoreAvailabilityRule(ruleId);
    if (!restored) {
      return err(createAppError("NOT_FOUND", 404, "booking.errors.ruleNotFound"));
    }

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(),
      actorUserId: auth.data.user.id,
      action: "BOOKING_RULE_RESTORED",
      resourceType: "availability_rule",
      resourceId: ruleId,
      metadataSafe: {},
      ipHash: reqCtx ? this.deps.cipher.hmacHex(reqCtx.clientIp) : null,
    });

    return ok(undefined);
  }

  async addAvailabilityBlock(
    actor: AuthenticatedActor | null,
    input: CreateAvailabilityBlockInput,
    reqCtx?: RequestContext,
  ): Promise<Result<AvailabilityBlockRecord, AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;

    const created = await this.deps.repo.createAvailabilityBlock({
      id: generateUuidV7(),
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      reason: input.reason,
      createdByUserId: auth.data.user.id,
    });

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(),
      actorUserId: auth.data.user.id,
      action: "BOOKING_BLOCK_CREATED",
      resourceType: "availability_block",
      resourceId: created.id,
      metadataSafe: {
        startsAt: created.startsAt.toISOString(),
        endsAt: created.endsAt.toISOString(),
      },
      ipHash: reqCtx ? this.deps.cipher.hmacHex(reqCtx.clientIp) : null,
    });

    return ok(created);
  }

  async removeAvailabilityBlock(
    actor: AuthenticatedActor | null,
    blockId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;

    const deleted = await this.deps.repo.deleteAvailabilityBlock(blockId);
    if (!deleted) {
      return err(createAppError("NOT_FOUND", 404, "booking.errors.blockNotFound"));
    }

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(),
      actorUserId: auth.data.user.id,
      action: "BOOKING_BLOCK_DELETED",
      resourceType: "availability_block",
      resourceId: blockId,
      metadataSafe: {},
      ipHash: reqCtx ? this.deps.cipher.hmacHex(reqCtx.clientIp) : null,
    });

    return ok(undefined);
  }

  async restoreAvailabilityBlock(
    actor: AuthenticatedActor | null,
    blockId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;

    if (!this.deps.repo.restoreAvailabilityBlock) {
      return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    }
    const restored = await this.deps.repo.restoreAvailabilityBlock(blockId);
    if (!restored) {
      return err(createAppError("NOT_FOUND", 404, "booking.errors.blockNotFound"));
    }

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(),
      actorUserId: auth.data.user.id,
      action: "BOOKING_BLOCK_RESTORED",
      resourceType: "availability_block",
      resourceId: blockId,
      metadataSafe: {},
      ipHash: reqCtx ? this.deps.cipher.hmacHex(reqCtx.clientIp) : null,
    });

    return ok(undefined);
  }

  async updateBookingPolicy(
    actor: AuthenticatedActor | null,
    input: UpdateBookingPolicyInput,
    reqCtx?: RequestContext,
  ): Promise<Result<BookingPolicySettings, AppError>> {
    const auth = assertPermission(actor, "booking:manage_schedule");
    if (!auth.ok) return auth;

    const nextPolicy: BookingPolicySettings = Object.freeze({
      defaultMeetingProvider: input.defaultMeetingProvider,
      rescheduleMinHours: input.rescheduleMinHours,
      minLeadHours: input.minLeadHours,
      fallbackMeetingUrl: input.fallbackMeetingUrl?.trim() ? input.fallbackMeetingUrl.trim() : null,
    });

    await this.deps.repo.saveBookingPolicy(nextPolicy, auth.data.user.id);
    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(),
      actorUserId: auth.data.user.id,
      action: "BOOKING_POLICY_UPDATED",
      resourceType: "site_settings",
      resourceId: "booking_policy",
      metadataSafe: {
        defaultMeetingProvider: nextPolicy.defaultMeetingProvider,
        rescheduleMinHours: nextPolicy.rescheduleMinHours,
        minLeadHours: nextPolicy.minLeadHours,
        hasFallbackUrl: Boolean(nextPolicy.fallbackMeetingUrl),
      },
      ipHash: reqCtx ? this.deps.cipher.hmacHex(reqCtx.clientIp) : null,
    });

    return ok(nextPolicy);
  }
}
