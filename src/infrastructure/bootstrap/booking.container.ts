import { BookingService } from "@/application/booking/booking.service";
import {
  parseEnv,
  resolveCryptoSecrets,
  resolveEffectiveAppUrl,
  type AppEnv,
} from "@/application/env";
import { OutboxProcessorService } from "@/application/notifications/outbox-processor.service";
import type { BookingPolicySettings } from "@/domain/booking/types";
import type { CalendarProviderPort } from "@/domain/ports/booking.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { GoogleCalendarAdapter } from "@/infrastructure/booking/google-calendar.adapter";
import { PgBookingRepository } from "@/infrastructure/booking/pg-booking.repository";
import { CompositeVideoMeetingAdapter } from "@/infrastructure/booking/zoom-meeting.adapter";
import { PgCatalogBillingRepository } from "@/infrastructure/billing/pg-catalog-billing.repository";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { ResendEmailAdapter } from "@/infrastructure/email/resend-email.adapter";
import { createLogger } from "@/infrastructure/logging/logger";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";

export interface BookingRuntimeContainer {
  readonly env: AppEnv;
  readonly bookingService: BookingService;
  readonly outboxProcessor: OutboxProcessorService;
  /** Porta do Google Calendar usada pelo booking e pela Agenda do Estúdio. */
  readonly calendarPort: CalendarProviderPort;
  readonly isProductionHttps: boolean;
}

/**
 * Composição hexagonal dos módulos `booking` e `notifications` (ADR-0005).
 */
export function createBookingContainer(
  rawEnv: Readonly<Record<string, string | undefined>> = process.env,
  options?: { readonly requestOrigin?: string | null },
): Result<BookingRuntimeContainer, AppError> {
  const envResult = parseEnv(rawEnv);
  if (!envResult.ok) return envResult;

  const env = envResult.data;
  if (!env.DATABASE_URL) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.unavailable"));
  }

  const secretsResult = resolveCryptoSecrets(env);
  if (!secretsResult.ok) return secretsResult;

  const isProductionHttps = env.NODE_ENV === "production" && env.APP_URL.startsWith("https://");
  const effectiveAppUrl = resolveEffectiveAppUrl(env.APP_URL, options?.requestOrigin);

  const defaultPolicy: BookingPolicySettings = Object.freeze({
    defaultMeetingProvider: env.BOOKING_DEFAULT_MEETING_PROVIDER,
    rescheduleMinHours: env.BOOKING_RESCHEDULE_MIN_HOURS,
    minLeadHours: env.BOOKING_MIN_LEAD_HOURS,
    fallbackMeetingUrl: null,
  });

  const repo = new PgBookingRepository(env.DATABASE_URL);
  const cipher = new AesSecretCipherAdapter(secretsResult.data);
  const calendarPort = new GoogleCalendarAdapter({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    refreshToken: env.GOOGLE_CALENDAR_REFRESH_TOKEN,
    calendarId: env.GOOGLE_CALENDAR_ID,
    isProductionHttps,
  });
  const videoMeetingPort = new CompositeVideoMeetingAdapter({
    zoomConfig: {
      accountId: env.ZOOM_ACCOUNT_ID,
      clientId: env.ZOOM_CLIENT_ID,
      clientSecret: env.ZOOM_CLIENT_SECRET,
      isProductionHttps,
    },
    calendarPort,
  });
  const emailPort = new ResendEmailAdapter({
    apiKey: env.RESEND_API_KEY,
    fromAddress: env.EMAIL_FROM,
    isProductionHttps,
  });

  const clock = new SystemClockAdapter();
  const logger = createLogger({ level: env.LOG_LEVEL });
  const outboxProcessor = new OutboxProcessorService({
    repo,
    videoMeetingPort,
    emailPort,
    billingEmailPort: emailPort,
    orderPaidNotifications: new PgCatalogBillingRepository(env.DATABASE_URL),
    clock,
    appUrl: effectiveAppUrl,
    defaultPolicy,
    logger,
  });

  const bookingService = new BookingService({
    repo,
    calendarPort,
    videoMeetingPort,
    outboxProcessor,
    cipher,
    clock,
    defaultPolicy,
    logger,
  });

  return ok(
    Object.freeze({
      env,
      bookingService,
      outboxProcessor,
      calendarPort,
      isProductionHttps,
    }),
  );
}
