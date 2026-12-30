import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GoogleCalendarAdapter,
  type GoogleCalendarAdapterConfig,
} from "@/infrastructure/booking/google-calendar.adapter";

const CONFIG: GoogleCalendarAdapterConfig = {
  clientId: "client-id",
  clientSecret: "client-secret",
  refreshToken: "refresh-token",
  calendarId: "primary",
  isProductionHttps: false,
};

const FROM_UTC = new Date("2026-12-28T03:00:00.000Z");
const TO_UTC = new Date("2027-01-04T02:59:59.999Z");

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GoogleCalendarAdapter.listCalendarEvents (Agenda — Fase D3)", () => {
  it("lista events.list do calendário primário com timeMin/timeMax/singleEvents e mapeia os itens", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url === "https://oauth2.googleapis.com/token") {
        return jsonResponse({ access_token: "tok-123", expires_in: 3600 });
      }
      return jsonResponse({
        items: [
          {
            id: "evt-1",
            summary: "Aula de italiano",
            start: { dateTime: "2026-12-29T14:00:00-03:00" },
            end: { dateTime: "2026-12-29T15:00:00-03:00" },
            htmlLink: "https://www.google.com/calendar/event?eid=evt-1",
          },
          { id: "evt-sem-inicio", summary: "Ignorado" },
          {
            id: "evt-3",
            summary: "   ",
            start: { date: "2026-12-30" },
            end: { date: "2026-12-31" },
            htmlLink: "javascript:alert(1)",
          },
          {
            id: "evt-4",
            summary: "Sem fim",
            start: { dateTime: "2026-12-30T10:00:00.000Z" },
          },
        ],
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new GoogleCalendarAdapter(CONFIG);
    const res = await adapter.listCalendarEvents({ fromUtc: FROM_UTC, toUtc: TO_UTC });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toEqual([
        {
          id: "evt-1",
          title: "Aula de italiano",
          startsAt: new Date("2026-12-29T14:00:00-03:00"),
          endsAt: new Date("2026-12-29T15:00:00-03:00"),
          htmlLink: "https://www.google.com/calendar/event?eid=evt-1",
        },
        {
          id: "evt-3",
          title: "Google Calendar",
          startsAt: new Date("2026-12-30T00:00:00.000Z"),
          endsAt: new Date("2026-12-31T00:00:00.000Z"),
          htmlLink: null,
        },
        {
          id: "evt-4",
          title: "Sem fim",
          startsAt: new Date("2026-12-30T10:00:00.000Z"),
          endsAt: null,
          htmlLink: null,
        },
      ]);
    }

    const eventsCall = fetchMock.mock.calls.find(([input]) =>
      String(input).includes("/calendars/primary/events"),
    );
    expect(eventsCall).toBeDefined();
    const [url, init] = eventsCall as [RequestInfo | URL, RequestInit | undefined];
    const parsed = new URL(String(url));
    expect(parsed.pathname).toBe("/calendar/v3/calendars/primary/events");
    expect(parsed.searchParams.get("timeMin")).toBe(FROM_UTC.toISOString());
    expect(parsed.searchParams.get("timeMax")).toBe(TO_UTC.toISOString());
    expect(parsed.searchParams.get("singleEvents")).toBe("true");
    expect(parsed.searchParams.get("orderBy")).toBe("startTime");
    expect(init?.method ?? "GET").toBe("GET");
    expect((init?.headers as Record<string, string>)["Authorization"]).toBe("Bearer tok-123");
  });

  it("resposta não-OK do Google vira EXTERNAL_PROVIDER_ERROR 502", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "https://oauth2.googleapis.com/token") {
        return jsonResponse({ access_token: "tok-123", expires_in: 3600 });
      }
      return new Response("upstream down", { status: 500 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new GoogleCalendarAdapter(CONFIG);
    const res = await adapter.listCalendarEvents({ fromUtc: FROM_UTC, toUtc: TO_UTC });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("EXTERNAL_PROVIDER_ERROR");
      expect(res.error.httpStatus).toBe(502);
    }
  });

  it("timeout/exceção do fetch vira EXTERNAL_PROVIDER_ERROR 502", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("The operation was aborted", "TimeoutError");
      }),
    );

    const adapter = new GoogleCalendarAdapter(CONFIG);
    const res = await adapter.listCalendarEvents({ fromUtc: FROM_UTC, toUtc: TO_UTC });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("EXTERNAL_PROVIDER_ERROR");
      expect(res.error.httpStatus).toBe(502);
    }
  });

  it("sem credenciais devolve lista vazia sem chamar o fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new GoogleCalendarAdapter({
      ...CONFIG,
      clientId: undefined,
      clientSecret: undefined,
      refreshToken: undefined,
      calendarId: undefined,
    });
    const res = await adapter.listCalendarEvents({ fromUtc: FROM_UTC, toUtc: TO_UTC });

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
