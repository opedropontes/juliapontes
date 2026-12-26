import type { MeetingProvider } from "@/domain/booking/types";
import type { CalendarProviderPort, VideoMeetingPort } from "@/domain/ports/booking.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

const ZOOM_TOKEN_URL = "https://zoom.us/oauth/token";
const ZOOM_API_BASE = "https://api.zoom.us/v2";

export interface ZoomMeetingConfig {
  readonly accountId: string | undefined;
  readonly clientId: string | undefined;
  readonly clientSecret: string | undefined;
  readonly isProductionHttps: boolean;
}

/**
 * Adaptador dual de videoconferência (`VideoMeetingPort` — ADR-0005):
 * - **Zoom** via Server-to-Server OAuth (`fetch` nativo, zero dependência SDK extra);
 * - **Google Meet** via `conferenceData` no Google Calendar.
 *
 * Em desenvolvimento local sem credenciais, gera link de demonstração seguro para validação E2E.
 */
export class CompositeVideoMeetingAdapter implements VideoMeetingPort {
  private readonly zoomConfig: ZoomMeetingConfig;
  private readonly calendarPort: CalendarProviderPort;
  private cachedZoomToken: { readonly token: string; readonly expiresAtMs: number } | null = null;

  constructor(deps: {
    readonly zoomConfig: ZoomMeetingConfig;
    readonly calendarPort: CalendarProviderPort;
  }) {
    this.zoomConfig = deps.zoomConfig;
    this.calendarPort = deps.calendarPort;
  }

  isZoomConfigured(): boolean {
    return Boolean(
      this.zoomConfig.accountId && this.zoomConfig.clientId && this.zoomConfig.clientSecret,
    );
  }

  private async getZoomAccessToken(): Promise<Result<string, AppError>> {
    if (!this.isZoomConfigured()) {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 503, "booking.errors.meetingUnavailable"));
    }

    if (this.cachedZoomToken && this.cachedZoomToken.expiresAtMs > Date.now() + 60_000) {
      return ok(this.cachedZoomToken.token);
    }

    try {
      const credentials = Buffer.from(
        `${this.zoomConfig.clientId!}:${this.zoomConfig.clientSecret!}`,
        "utf8",
      ).toString("base64");

      const response = await fetch(
        `${ZOOM_TOKEN_URL}?grant_type=account_credentials&account_id=${encodeURIComponent(this.zoomConfig.accountId!)}`,
        {
          method: "POST",
          headers: { Authorization: `Basic ${credentials}` },
          signal: AbortSignal.timeout(10_000),
        },
      );

      if (!response.ok) {
        return err(
          createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.meetingUnavailable"),
        );
      }

      const payload = (await response.json()) as {
        readonly access_token?: string;
        readonly expires_in?: number;
      };
      if (!payload.access_token) {
        return err(
          createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.meetingUnavailable"),
        );
      }

      this.cachedZoomToken = {
        token: payload.access_token,
        expiresAtMs: Date.now() + (payload.expires_in ?? 3500) * 1000,
      };
      return ok(payload.access_token);
    } catch {
      return err(
        createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.meetingUnavailable"),
      );
    }
  }

  async createMeetingRoom(input: {
    readonly provider: MeetingProvider;
    readonly bookingId: string;
    readonly topic: string;
    readonly startsAt: Date;
    readonly durationMinutes: number;
    readonly attendeeEmail: string;
    readonly attendeeName: string;
    readonly fallbackMeetingUrl: string | null;
  }): Promise<
    Result<
      {
        readonly joinUrl: string;
        readonly externalId: string | null;
        readonly calendarEventId: string | null;
      },
      AppError
    >
  > {
    const endsAt = new Date(input.startsAt.getTime() + input.durationMinutes * 60_000);

    if (input.provider === "GOOGLE_MEET") {
      const eventRes = await this.calendarPort.createCalendarEvent({
        bookingId: input.bookingId,
        title: input.topic,
        description: `Aula particular 1-a-1 com ${input.attendeeName}.`,
        startsAt: input.startsAt,
        endsAt,
        attendeeEmail: input.attendeeEmail,
        attendeeName: input.attendeeName,
        createGoogleMeet: true,
      });

      if (!eventRes.ok) {
        if (input.fallbackMeetingUrl) {
          return ok({
            joinUrl: input.fallbackMeetingUrl,
            externalId: null,
            calendarEventId: null,
          });
        }
        return eventRes;
      }

      const joinUrl = eventRes.data.googleMeetUrl ?? input.fallbackMeetingUrl;
      if (!joinUrl) {
        return err(
          createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.meetingUnavailable"),
        );
      }

      return ok({
        joinUrl,
        externalId: null,
        calendarEventId: eventRes.data.eventId,
      });
    }

    // Provedor ZOOM
    let joinUrl: string | null = null;
    let externalId: string | null = null;

    if (this.isZoomConfigured()) {
      const tokenRes = await this.getZoomAccessToken();
      if (tokenRes.ok) {
        try {
          const response = await fetch(`${ZOOM_API_BASE}/users/me/meetings`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${tokenRes.data}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              topic: input.topic,
              type: 2, // reunião agendada
              start_time: input.startsAt.toISOString(),
              duration: input.durationMinutes,
              timezone: "UTC",
              settings: {
                waiting_room: true,
                join_before_host: false,
                mute_upon_entry: false,
              },
            }),
            signal: AbortSignal.timeout(10_000),
          });

          if (response.ok) {
            const payload = (await response.json()) as {
              readonly id?: number | string;
              readonly join_url?: string;
            };
            if (payload.join_url) {
              joinUrl = payload.join_url;
              externalId = payload.id !== undefined ? String(payload.id) : null;
            }
          }
        } catch {
          joinUrl = null;
        }
      }
    }

    if (!joinUrl && input.fallbackMeetingUrl) {
      joinUrl = input.fallbackMeetingUrl;
    }

    if (!joinUrl) {
      if (this.zoomConfig.isProductionHttps) {
        return err(
          createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.meetingUnavailable"),
        );
      }
      const shortCode = input.bookingId.replaceAll("-", "").slice(-10);
      joinUrl = `https://zoom.us/j/demo-${shortCode}`;
      externalId = `demo-zoom-${shortCode}`;
    }

    // Registra o evento na agenda Google Calendar da professora (melhor esforço se falhar)
    let calendarEventId: string | null = null;
    const calRes = await this.calendarPort.createCalendarEvent({
      bookingId: input.bookingId,
      title: input.topic,
      description: `Aula particular 1-a-1 com ${input.attendeeName}.`,
      startsAt: input.startsAt,
      endsAt,
      attendeeEmail: input.attendeeEmail,
      attendeeName: input.attendeeName,
      createGoogleMeet: false,
      meetingJoinUrl: joinUrl,
    });
    if (calRes.ok) {
      calendarEventId = calRes.data.eventId;
    }

    return ok({ joinUrl, externalId, calendarEventId });
  }

  async deleteMeetingRoom(input: {
    readonly provider: MeetingProvider;
    readonly externalId: string | null;
    readonly calendarEventId: string | null;
  }): Promise<Result<void, AppError>> {
    if (input.calendarEventId) {
      await this.calendarPort.deleteCalendarEvent(input.calendarEventId);
    }

    if (
      input.provider === "ZOOM" &&
      input.externalId &&
      !input.externalId.startsWith("demo-zoom-") &&
      this.isZoomConfigured()
    ) {
      const tokenRes = await this.getZoomAccessToken();
      if (!tokenRes.ok) return tokenRes;

      try {
        const response = await fetch(
          `${ZOOM_API_BASE}/meetings/${encodeURIComponent(input.externalId)}`,
          {
            method: "DELETE",
            headers: { Authorization: `Bearer ${tokenRes.data}` },
            signal: AbortSignal.timeout(10_000),
          },
        );
        if (!response.ok && response.status !== 404) {
          return err(
            createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.meetingUnavailable"),
          );
        }
      } catch {
        return err(
          createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.meetingUnavailable"),
        );
      }
    }

    return ok(undefined);
  }
}
