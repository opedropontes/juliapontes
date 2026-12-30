import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AgendaEvent } from "@/domain/admin/agenda";

const pushed = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) =>
    namespace ? `${namespace}.${key}` : key,
  useLocale: () => "pt",
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    children,
    ...rest
  }: {
    readonly href: string;
    readonly children?: unknown;
  }) => createElement("a", { href, ...rest }, children as never),
  useRouter: () => ({ push: pushed.push }),
}));

import { AgendaClient } from "@/components/admin/agenda/AgendaClient";
import type { AgendaView } from "@/domain/admin/agenda-calendar";

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const CLIENT_PATH = "src/components/admin/agenda/AgendaClient.tsx";

const LESSON: AgendaEvent = {
  id: "lesson101:01950a00-0000-7000-8000-000000000101",
  kind: "LESSON_101",
  title: "Maria Rossi",
  startsAt: "2026-12-29T14:00:00.000Z", // 29/12 11:00 em São Paulo
  endsAt: "2026-12-29T15:00:00.000Z",
  href: "/admin/ensino/aulas-101",
};

const LIVE: AgendaEvent = {
  id: "live-class:01950a00-0000-7000-8000-000000000201",
  kind: "LIVE_CLASS",
  title: "Aula aberta: pronúncia",
  startsAt: "2026-12-30T22:30:00.000Z", // 30/12 19:30 em São Paulo
  endsAt: "2026-12-30T23:59:00.000Z",
  href: "/admin/ensino/aulas-ao-vivo",
};

const CORRECTION: AgendaEvent = {
  id: "correction:01950a00-0000-7000-8000-000000000301",
  kind: "CORRECTION_DUE",
  title: "Maria Rossi — Redação 3",
  startsAt: "2026-12-31T12:00:00.000Z", // 31/12 09:00 em São Paulo
  href: "/admin/ensino/correcoes",
  overdue: true,
};

const GCAL: AgendaEvent = {
  id: "google-calendar:gcal-evt-1",
  kind: "GOOGLE_CALENDAR",
  title: "Reunião do Circolo",
  startsAt: "2027-01-02T15:00:00.000Z", // 02/01 12:00 em São Paulo
  endsAt: "2027-01-02T16:00:00.000Z",
  href: "https://www.google.com/calendar/event?eid=abc",
};

function renderClient(
  events: readonly AgendaEvent[],
  view: AgendaView,
  anchorIso: string,
): string {
  return renderToStaticMarkup(createElement(AgendaClient, { events, view, anchorIso }));
}

function readClientSource(): string {
  return readFileSync(join(REPO_ROOT, CLIENT_PATH), "utf8");
}

function countMatches(html: string, pattern: RegExp): number {
  return [...html.matchAll(pattern)].length;
}

describe("Agenda — AgendaClient semanal/mensal (Fase D4, #124)", () => {
  it("semana: 7 colunas (segunda → domingo), hora + título + badge por kind e data-view='week'", () => {
    const html = renderClient([LESSON, LIVE, CORRECTION, GCAL], "week", "2026-12-30");

    expect(html).toContain('data-view="week"');
    expect(countMatches(html, /data-day="/gu)).toBe(7);
    for (const day of [
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]) {
      expect(html, `coluna do dia ${day}`).toContain(`data-day="${day}"`);
    }

    // Cabeçalho: rótulo do intervalo + toggle Semana | Mês + ‹ Hoje ›
    expect(html).toContain("28/12/2026 – 03/01/2027");
    expect(html).toContain("adminStudio.agenda.week");
    expect(html).toContain("adminStudio.agenda.month");
    expect(html).toContain('role="radiogroup"');
    expect(html).toMatch(/aria-checked="true"[^>]*>[^<]*<span[^>]*>adminStudio\.agenda\.week/u);
    expect(html).toContain('aria-label="adminStudio.agenda.prev"');
    expect(html).toContain('aria-label="adminStudio.agenda.next"');
    expect(html).toContain(">adminStudio.agenda.today</button>");

    // Horas no fuso de São Paulo (UTC-3)
    expect(html).toContain(">11:00</span>");
    expect(html).toContain(">19:30</span>");
    expect(html).toContain(">09:00</span>");
    expect(html).toContain(">12:00</span>");

    // Títulos + badges por kind
    expect(html).toContain("Maria Rossi");
    expect(html).toContain("Aula aberta: pronúncia");
    expect(html).toContain("Maria Rossi — Redação 3");
    expect(html).toContain("Reunião do Circolo");
    expect(html).toContain("adminStudio.agenda.kinds.lesson101");
    expect(html).toContain("adminStudio.agenda.kinds.liveClass");
    expect(html).toContain("adminStudio.agenda.kinds.correctionDue");
    expect(html).toContain("adminStudio.agenda.kinds.googleCalendar");

    // Destaque de vencida só no evento overdue
    expect(html).toContain("adminStudio.agenda.overdue");
    expect(countMatches(html, /adminStudio\.agenda\.overdue/gu)).toBe(1);

    // Links internos via Link i18n; externo (Google Agenda) em nova aba
    expect(html).toContain('href="/admin/ensino/aulas-101"');
    expect(html).toContain('href="/admin/ensino/aulas-ao-vivo"');
    expect(html).toContain('href="/admin/ensino/correcoes"');
    expect(html).toMatch(
      /<a[^>]*href="https:\/\/www\.google\.com\/calendar\/event\?eid=abc"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/u,
    );

    expect(html).not.toContain("adminStudio.agenda.empty");
  });

  it("mês: grade 7 colunas com número do dia, até 3 chips e hover com todos os eventos", () => {
    const many: AgendaEvent[] = Array.from({ length: 5 }, (_, i) => ({
      id: `lesson101:m${i + 1}`,
      kind: "LESSON_101" as const,
      title: `Evento do dia ${i + 1}`,
      startsAt: `2026-12-29T${String(10 + i).padStart(2, "0")}:00:00.000Z`,
      href: "/admin/ensino/aulas-101",
    }));
    const html = renderClient([...many, CORRECTION], "month", "2026-12-15");

    expect(html).toContain('data-view="month"');
    expect(html).toContain("dezembro de 2026");
    // 31 dias do mês (dez/2026) + 4 células vazias alinhadas -> 35 células de grade
    expect(countMatches(html, /data-day="/gu)).toBe(31);
    expect(html).toContain('data-day="2026-12-29"');

    // Até 3 chips visíveis + indicador "+2"
    expect(html).toContain("Evento do dia 1");
    expect(html).toContain("Evento do dia 2");
    expect(html).toContain("Evento do dia 3");
    expect(html).toContain(">+2</span>");

    // Hover (group-hover) revela a lista completa no dia com mais de 3 eventos
    expect(html).toContain("group-hover:flex");
    const day29 = html.slice(html.indexOf('data-day="2026-12-29"'));
    const cell29 = day29.slice(0, day29.indexOf('data-day="2026-12-30"'));
    expect(cell29).toContain("Evento do dia 4");
    expect(cell29).toContain("Evento do dia 5");
    // title nativo do dia lista todos os eventos (fallback sem CSS hover)
    expect(cell29).toContain(
      "Evento do dia 1 · Evento do dia 2 · Evento do dia 3 · Evento do dia 4 · Evento do dia 5",
    );

    // Dia com 1 evento não mostra "+N" nem popover (31/12 é a última célula de dez/2026)
    const cell31 = html.slice(html.indexOf('data-day="2026-12-31"'));
    expect(cell31).not.toContain(">+");
    expect(cell31).not.toContain("group-hover:flex");
    expect(cell31).toContain("Maria Rossi — Redação 3");
  });

  it("período sem eventos mostra a mensagem de vazio (i18n) mantendo a grade", () => {
    const html = renderClient([], "week", "2026-12-30");

    expect(html).toContain('data-view="week"');
    expect(html).toContain("adminStudio.agenda.empty");
    expect(countMatches(html, /data-day="/gu)).toBe(7);
  });

  it("fonte: client navega com router.push('/admin/agenda?view=…&date=…'), SegmentedControl e data-view", () => {
    const source = readClientSource();

    expect(source.trimStart().startsWith('"use client";')).toBe(true);
    expect(source).toContain('from "@/components/admin/ui"');
    expect(source).toContain("SegmentedControl");
    expect(source).toContain('from "@/i18n/navigation"');
    expect(source).toContain("useRouter");
    expect(source).toContain("router.push(`/admin/agenda?view=${nextView}&date=${nextAnchor}`)");
    expect(source).toContain("data-view={view}");
    expect(source).toContain("shiftAgendaAnchor");
    expect(source).toContain("getSaoPauloToday");
    expect(source).toContain("overdue");
  });
});
