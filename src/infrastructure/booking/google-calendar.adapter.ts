import type { BusyInterval, ExternalCalendarEvent } from "@/domain/booking/types";
import type { CalendarProviderPort } from "@/domain/ports/booking.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3";

/** Item cru de `events.list` do Google Calendar (somente os campos consumidos). */
interface GoogleEventDate {
  readonly dateTime?: string;
  readonly date?: string;
}

interface GoogleCalendarEventItem {
  readonly id?: string;
  readonly summary?: string;
  readonly start?: GoogleEventDate;
  readonly end?: GoogleEventDate;
  readonly htmlLink?: string;
}

/** Converte `start`/`end` do Google em `Date` (all-day `date` vira 00:00 UTC); inválido → `null`. */
function parseGoogleEventDate(value: GoogleEventDate | undefined): Date | null {
  if (!value) return null;
  const raw = value.dateTime ?? (value.date ? `${value.date}T00:00:00.000Z` : null);
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Só aceita links `https://` vindos do Google (defesa contra esquemas perigosos). */
function parseHttpsLink(value: unknown): string | null {
  return typeof value === "string" && value.startsWith("https://") ? value : null;
}

export interface GoogleCalendarAdapterConfig {
  readonly clientId: string | undefined;
  readonly clientSecret: string | undefined;
  readonly refreshToken: string | undefined;
  readonly calendarId: string | undefined;
  readonly isProductionHttps: boolean;
}

/**
 * Adaptador Google Calendar API v3 (`fetch` nativo Node 24 — ADR-0005).
 * Consulta FreeBusy (evitando conflitos com aulas do Circolo Italiano) e cria/remove
 * eventos com geração automática de sala Google Meet quando solicitado.
 *
 * Em ambiente local sem credenciais configuradas, opera com calendário de demonstração
 * seguro (sem chamadas externas). Em produção HTTPS sem credenciais, falha fechado nas criações.
 */
export class GoogleCalendarAdapter implements CalendarProviderPort {
  private readonly config: GoogleCalendarAdapterConfig;
  private cachedAccessToken: { readonly token: string; readonly expiresAtMs: number } | null = null;

  constructor(config: GoogleCalendarAdapterConfig) {
    this.config = config;
  }

  isConfigured(): boolean {
    return Boolean(
      this.config.clientId &&
        this.config.clientSecret &&
        this.config.refreshToken &&
        this.config.calendarId,
    );
  }

  private async getAccessToken(): Promise<Result<string, AppError>> {
    if (!this.isConfigured()) {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 503, "booking.errors.calendarNotConfigured"));
    }

    if (this.cachedAccessToken && this.cachedAccessToken.expiresAtMs > Date.now() + 60_000) {
      return ok(this.cachedAccessToken.token);
    }

    try {
      const body = new URLSearchParams({
        client_id: this.config.clientId!,
        client_secret: this.config.clientSecret!,
        refresh_token: this.config.refreshToken!,
        grant_type: "refresh_token",
      });

      const response = await fetch(GOOGLE_TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        return err(
          createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.calendarUnavailable"),
        );
      }

      const payload = (await response.json()) as {
        readonly access_token?: string;
        readonly expires_in?: number;
      };
      if (!payload.access_token) {
        return err(
          createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.calendarUnavailable"),
        );
      }

      this.cachedAccessToken = {
        token: payload.access_token,
        expiresAtMs: Date.now() + (payload.expires_in ?? 3500) * 1000,
      };
      return ok(payload.access_token);
    } catch {
      return err(
        createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.calendarUnavailable"),
      );
    }
  }

  async listBusyIntervals(input: {
    readonly fromUtc: Date;
    readonly toUtc: Date;
  }): Promise<Result<readonly BusyInterval[], AppError>> {
    if (!this.isConfigured()) {
      return ok(Object.freeze([]));
    }

    const tokenRes = await this.getAccessToken();
    if (!tokenRes.ok) {
      return tokenRes;
    }

    const calendarId = this.config.calendarId!;
    try {
      const response = await fetch(`${GOOGLE_CALENDAR_API_BASE}/freeBusy`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenRes.data}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          timeMin: input.fromUtc.toISOString(),
          timeMax: input.toUtc.toISOString(),
          items: [{ id: calendarId }],
        }),
        signal: AbortSignal.timeout(8_000),
      });

      if (!response.ok) {
        return err(
          createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.calendarUnavailable"),
        );
      }

      const payload = (await response.json()) as {
        readonly calendars?: Readonly<
          Record<
            string,
            { readonly busy?: readonly { readonly start?: string; readonly end?: string }[] }
          >
        >;
      };

      const busyList = payload.calendars?.[calendarId]?.busy ?? [];
      const parsed: BusyInterval[] = [];
      for (const item of busyList) {
        if (!item.start || !item.end) continue;
        const startsAt = new Date(item.start);
        const endsAt = new Date(item.end);
        if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) continue;
        if (endsAt.getTime() <= startsAt.getTime()) continue;
        parsed.push(Object.freeze({ startsAt, endsAt, source: "GOOGLE_CALENDAR" as const }));
      }

      return ok(Object.freeze(parsed));
    } catch {
      return err(
        createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.calendarUnavailable"),
      );
    }
  }

  async createCalendarEvent(input: {
    readonly bookingId: string;
    readonly title: string;
    readonly description: string;
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly attendeeEmail: string;
    readonly attendeeName: string;
    readonly createGoogleMeet: boolean;
    readonly meetingJoinUrl?: string | null;
  }): Promise<
    Result<{ readonly eventId: string; readonly googleMeetUrl: string | null }, AppError>
  > {
    if (!this.isConfigured()) {
      if (this.config.isProductionHttps) {
        return err(
          createAppError("EXTERNAL_PROVIDER_ERROR", 503, "booking.errors.calendarNotConfigured"),
        );
      }
      const shortCode = input.bookingId.replaceAll("-", "").slice(-10);
      return ok({
        eventId: `demo-gcal-${shortCode}`,
        googleMeetUrl: input.createGoogleMeet
          ? `https://meet.google.com/demo-${shortCode.slice(0, 3)}-${shortCode.slice(3, 7)}-${shortCode.slice(7, 10)}`
          : null,
      });
    }

    const tokenRes = await this.getAccessToken();
    if (!tokenRes.ok) return tokenRes;

    const calendarId = encodeURIComponent(this.config.calendarId!);
    const conferenceQuery = input.createGoogleMeet ? "?conferenceDataVersion=1" : "";

    const body: Record<string, unknown> = {
      summary: input.title,
      description: input.meetingJoinUrl
        ? `${input.description}\n\nSala da aula: ${input.meetingJoinUrl}`
        : input.description,
      start: { dateTime: input.startsAt.toISOString() },
      end: { dateTime: input.endsAt.toISOString() },
      attendees: [{ email: input.attendeeEmail, displayName: input.attendeeName }],
    };

    if (input.createGoogleMeet) {
      body.conferenceData = {
        createRequest: {
          requestId: input.bookingId,
          conferenceSolutionKey: { type: "hangoutsMeet" },
        },
      };
    }

    try {
      const response = await fetch(
        `${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarId}/events${conferenceQuery}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenRes.data}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(10_000),
        },
      );

      if (!response.ok) {
        return err(
          createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.calendarUnavailable"),
        );
      }

      const payload = (await response.json()) as {
        readonly id?: string;
        readonly hangoutLink?: string;
      };
      if (!payload.id) {
        return err(
          createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.calendarUnavailable"),
        );
      }

      return ok({
        eventId: payload.id,
        googleMeetUrl: payload.hangoutLink ?? null,
      });
    } catch {
      return err(
        createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.calendarUnavailable"),
      );
    }
  }

  async deleteCalendarEvent(eventId: string): Promise<Result<void, AppError>> {
    if (!eventId || eventId.startsWith("demo-gcal-") || !this.isConfigured()) {
      return ok(undefined);
    }

    const tokenRes = await this.getAccessToken();
    if (!tokenRes.ok) return tokenRes;

    const calendarId = encodeURIComponent(this.config.calendarId!);
    try {
      const response = await fetch(
        `${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarId}/events/${encodeURIComponent(eventId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${tokenRes.data}` },
          signal: AbortSignal.timeout(10_000),
        },
      );

      // 404/410 são idempotentes (evento já removido anteriormente)
      if (!response.ok && response.status !== 404 && response.status !== 410) {
        return err(
          createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.calendarUnavailable"),
        );
      }
      return ok(undefined);
    } catch {
      return err(
        createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.calendarUnavailable"),
      );
    }
  }

  /**
   * Lista os eventos do calendário configurado via `events.list` (`singleEvents=true`,
   * `orderBy=startTime`) no intervalo `[fromUtc, toUtc]`.
   *
   * Itens sem início válido são ignorados; `summary` vazio vira `"Google Calendar"`; `htmlLink`
   * fora de `https://` vira `null`; evento de dia inteiro (`start.date`) usa 00:00 UTC.
   *
   * @param range Intervalo UTC (`timeMin`/`timeMax`).
   * @returns Eventos normalizados ou `EXTERNAL_PROVIDER_ERROR 502` em falha/timeout do Google.
   * @throws Nunca lança — erros de rede/timeout viram `Result`.
   * @example
   * const res = await adapter.listCalendarEvents({ fromUtc, toUtc });
   * if (res.ok) res.data; // [{ id, title, startsAt, endsAt, htmlLink }]
   */
  async listCalendarEvents(range: {
    readonly fromUtc: Date;
    readonly toUtc: Date;
  }): Promise<Result<readonly ExternalCalendarEvent[], AppError>> {
    if (!this.isConfigured()) {
      return ok(Object.freeze([]));
    }

    const tokenRes = await this.getAccessToken();
    if (!tokenRes.ok) return tokenRes;

    const calendarId = encodeURIComponent(this.config.calendarId!);
    const query = new URLSearchParams({
      timeMin: range.fromUtc.toISOString(),
      timeMax: range.toUtc.toISOString(),
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "250",
    });

    try {
      const response = await fetch(
        `${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarId}/events?${query.toString()}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${tokenRes.data}` },
          signal: AbortSignal.timeout(8_000),
        },
      );

      if (!response.ok) {
        return err(
          createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.calendarUnavailable"),
        );
      }

      const payload = (await response.json()) as {
        readonly items?: readonly (GoogleCalendarEventItem | null)[];
      };

      const parsed: ExternalCalendarEvent[] = [];
      for (const item of payload.items ?? []) {
        if (!item?.id) continue;
        const startsAt = parseGoogleEventDate(item.start);
        if (!startsAt) continue;
        const endsAt = parseGoogleEventDate(item.end);
        const summary = typeof item.summary === "string" ? item.summary.trim() : "";
        parsed.push(
          Object.freeze({
            id: item.id,
            title: summary || "Google Calendar",
            startsAt,
            endsAt: endsAt && endsAt.getTime() > startsAt.getTime() ? endsAt : null,
            htmlLink: parseHttpsLink(item.htmlLink),
          }),
        );
      }

      return ok(Object.freeze(parsed));
    } catch {
      return err(
        createAppError("EXTERNAL_PROVIDER_ERROR", 502, "booking.errors.calendarUnavailable"),
      );
    }
  }
}
