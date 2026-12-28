import { ORDER_PAID_EMAIL_KIND } from "@/domain/billing/order-paid-email";
import { computeOutboxRetryDate } from "@/domain/booking/reschedule-policy";
import type {
  BookingEmailKind,
  BookingPolicySettings,
  MeetingProvider,
  OutboxJobRecord,
} from "@/domain/booking/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type {
  BookingNotificationEmailPort,
  BookingRepositoryPort,
  VideoMeetingPort,
} from "@/domain/ports/booking.ports";
import type {
  BillingNotificationEmailPort,
  OrderPaidNotificationPort,
} from "@/domain/ports/billing.ports";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { LoggerPort } from "@/domain/ports/logger.port";

export interface OutboxProcessorDeps {
  readonly repo: BookingRepositoryPort;
  readonly videoMeetingPort: VideoMeetingPort;
  readonly emailPort: BookingNotificationEmailPort;
  readonly billingEmailPort: BillingNotificationEmailPort;
  readonly orderPaidNotifications: OrderPaidNotificationPort;
  readonly clock: ClockPort;
  readonly appUrl: string;
  readonly defaultPolicy: BookingPolicySettings;
  /** Logger estruturado injetado pelo container (aplicação não importa infrastructure). */
  readonly logger: LoggerPort;
}

export interface OutboxBatchSummary {
  readonly claimed: number;
  readonly completed: number;
  readonly failed: number;
}

/**
 * Processador transacional da fila `outbox_jobs` (ADR-0005 / Pilar 2).
 * Garante entrega eventual idempotente de criação/remoção de reuniões Zoom/Meet,
 * e-mails de confirmação/reagendamento/cancelamento, e-mails pós-pagamento (`ORDER_PAID`),
 * lembretes (`-24h` / `-1h`) e quarentena em `DEAD_LETTER` com backoff exponencial.
 */
export class OutboxProcessorService {
  private readonly deps: OutboxProcessorDeps;

  constructor(deps: OutboxProcessorDeps) {
    this.deps = deps;
  }

  async processPendingJobs(limit = 10): Promise<OutboxBatchSummary> {
    const now = this.deps.clock.now();
    const jobs = await this.deps.repo.claimDueOutboxJobs(now, limit);
    return this.runJobs(jobs);
  }

  /**
   * Reivindica e executa apenas os jobs indicados, sem passar pela fila FIFO.
   * O dreno imediato das ações de booking usa este caminho para o job recém-criado
   * (`CREATE_MEETING_LINK`, e-mail da ação) não ficar faminto atrás do backlog de
   * e-mails `ORDER_PAID` de checkouts antigos.
   *
   * @param jobIds Ids dos jobs criados na transação da ação (duplicados/vazios são ignorados).
   * @returns Resumo do lote; ids já processados ou ausentes não entram em `claimed`.
   * @throws Propaga erros de infraestrutura do repositório (claim/marcação).
   * @example
   * const summary = await outboxProcessor.processJobsByIds([createMeetingJobId]);
   * // => { claimed: 1, completed: 1, failed: 0 }
   */
  async processJobsByIds(jobIds: readonly string[]): Promise<OutboxBatchSummary> {
    const ids = [...new Set(jobIds.filter((id) => id.length > 0))];
    if (ids.length === 0) return Object.freeze({ claimed: 0, completed: 0, failed: 0 });
    const jobs = await this.deps.repo.claimOutboxJobsByIds(ids, this.deps.clock.now());
    return this.runJobs(jobs);
  }

  private async runJobs(jobs: readonly OutboxJobRecord[]): Promise<OutboxBatchSummary> {
    let completed = 0;
    let failed = 0;

    for (const job of jobs) {
      try {
        await this.executeJob(job);
        await this.deps.repo.markOutboxJobCompleted(job.id, this.deps.clock.now());
        completed += 1;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Erro desconhecido ao processar job.";
        await this.deps.repo.markOutboxJobFailed({
          jobId: job.id,
          attempts: job.attempts,
          maxAttempts: job.maxAttempts,
          errorMessage: message,
          nextRunAt: computeOutboxRetryDate(job.attempts, this.deps.clock.now()),
        });
        failed += 1;
      }
    }

    return Object.freeze({ claimed: jobs.length, completed, failed });
  }

  private async executeJob(job: OutboxJobRecord): Promise<void> {
    const payload = job.payloadJson;

    // E-mail pós-pagamento (Contrato §2.3 / fluxo crítico §2): lê o pedido atual e só envia
    // enquanto ele permanecer PAID (estornos/chargebacks anteriores ao envio são ignorados).
    if (job.jobType === "SEND_EMAIL" && payload.kind === ORDER_PAID_EMAIL_KIND) {
      const orderId = typeof payload.orderId === "string" ? payload.orderId.trim() : "";
      if (!orderId) {
        throw new Error("Job SEND_EMAIL ORDER_PAID sem orderId no payload.");
      }

      const context = await this.deps.orderPaidNotifications.findOrderPaidNotificationContext(
        orderId,
      );
      if (!context) return;

      const emailRes = await this.deps.billingEmailPort.sendOrderPaidEmail({
        toEmail: context.toEmail,
        recipientName: context.recipientName,
        locale: context.locale,
        productTitle: context.productTitle,
        totalCents: context.totalCents,
        paymentMethod: context.paymentMethod,
        installments: context.installments,
        accessUrl: `${this.deps.appUrl}/${context.locale}/conta`,
      });

      if (!emailRes.ok) {
        throw new Error(`Falha ao enviar e-mail ORDER_PAID (${emailRes.error.code}).`);
      }
      return;
    }

    if (job.jobType === "CREATE_MEETING_LINK") {
      const bookingId = String(payload.bookingId ?? "");
      if (!bookingId) return;

      const booking = await this.deps.repo.getBookingWithStudentById(bookingId);
      // Ignora caso a reserva já tenha sido cancelada/reagendada antes do worker rodar
      if (!booking || booking.status !== "CONFIRMED") return;

      const policy = await this.deps.repo.getBookingPolicy(this.deps.defaultPolicy);
      const durationMinutes = Math.max(
        30,
        Math.round((booking.endsAt.getTime() - booking.startsAt.getTime()) / 60_000),
      );
      const disciplineLabel = booking.discipline === "PORTUGUESE" ? "Português" : "Italiano";

      const roomRes = await this.deps.videoMeetingPort.createMeetingRoom({
        provider: booking.meetingProvider,
        bookingId: booking.id,
        topic: `Aula particular (${disciplineLabel}) · ${booking.studentName ?? "Aluno"}`,
        startsAt: booking.startsAt,
        durationMinutes,
        attendeeEmail: booking.studentEmail ?? "aluno@juliapontes.com.br",
        attendeeName: booking.studentName ?? "Aluno",
        fallbackMeetingUrl: policy.fallbackMeetingUrl,
      });

      if (!roomRes.ok) {
        throw new Error(`Falha ao criar sala de reunião (${roomRes.error.code}).`);
      }

      await this.deps.repo.updateBookingMeetingDetails({
        bookingId: booking.id,
        meetingJoinUrl: roomRes.data.joinUrl,
        meetingExternalId: roomRes.data.externalId,
        googleCalendarEventId: roomRes.data.calendarEventId,
      });

      if (payload.sendConfirmationEmail && booking.studentEmail) {
        const locale: SupportedLocale = payload.locale === "it" ? "it" : "pt";
        const emailKind: BookingEmailKind =
          payload.emailKind === "RESCHEDULED" ? "RESCHEDULED" : "CONFIRMED";
        const manageUrl = `${this.deps.appUrl}/${locale}/aluno/agenda`;

        const emailRes = await this.deps.emailPort.sendBookingEmail({
          kind: emailKind,
          toEmail: booking.studentEmail,
          recipientName: booking.studentName ?? "Aluno",
          locale,
          discipline: booking.discipline,
          startsAt: booking.startsAt,
          endsAt: booking.endsAt,
          timezone: booking.studentTimezone,
          meetingJoinUrl: roomRes.data.joinUrl,
          meetingProvider: booking.meetingProvider,
          manageUrl,
        });
        if (!emailRes.ok) {
          // Não derruba o job se a sala já foi gravada; apenas registra falha de envio para retry separado
          this.deps.logger.warn("outbox.booking_email_failed", {
            bookingId: booking.id,
            emailKind,
            errorCode: emailRes.error.code,
          });
        }
      }
      return;
    }

    if (job.jobType === "CANCEL_MEETING_EVENT") {
      const provider: MeetingProvider =
        payload.provider === "GOOGLE_MEET" ? "GOOGLE_MEET" : "ZOOM";
      const externalId = typeof payload.externalId === "string" ? payload.externalId : null;
      const calendarEventId =
        typeof payload.calendarEventId === "string" ? payload.calendarEventId : null;

      const delRes = await this.deps.videoMeetingPort.deleteMeetingRoom({
        provider,
        externalId,
        calendarEventId,
      });
      if (!delRes.ok) {
        throw new Error(`Falha ao cancelar reunião externa (${delRes.error.code}).`);
      }
      return;
    }

    if (job.jobType === "SEND_EMAIL" || job.jobType === "SEND_LESSON_REMINDER") {
      const bookingId = String(payload.bookingId ?? "");
      if (!bookingId) return;

      const booking = await this.deps.repo.getBookingWithStudentById(bookingId);
      if (!booking || !booking.studentEmail) return;

      // Lembretes só devem ser enviados se a reserva continuar ativa/confirmada!
      if (job.jobType === "SEND_LESSON_REMINDER" && booking.status !== "CONFIRMED") {
        return;
      }

      const locale: SupportedLocale = payload.locale === "it" ? "it" : "pt";
      const rawKind = String(payload.kind ?? "CONFIRMED");
      const kind: BookingEmailKind =
        rawKind === "RESCHEDULED" ||
        rawKind === "CANCELED" ||
        rawKind === "REMINDER_24H" ||
        rawKind === "REMINDER_1H"
          ? rawKind
          : "CONFIRMED";
      const manageUrl = `${this.deps.appUrl}/${locale}/aluno/agenda`;

      const emailRes = await this.deps.emailPort.sendBookingEmail({
        kind,
        toEmail: booking.studentEmail,
        recipientName: booking.studentName ?? "Aluno",
        locale,
        discipline: booking.discipline,
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        timezone: booking.studentTimezone,
        meetingJoinUrl: booking.meetingJoinUrl,
        meetingProvider: booking.meetingProvider,
        manageUrl,
        reason: typeof payload.reason === "string" ? payload.reason : null,
      });

      if (!emailRes.ok) {
        throw new Error(`Falha ao enviar e-mail ${kind} (${emailRes.error.code}).`);
      }
      return;
    }
  }
}
