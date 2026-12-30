import { describe, expect, it } from "vitest";
import {
  formatSaoPauloDateKey,
  getAgendaRange,
  getMonthDayKeys,
  getMonthGridCells,
  getWeekDayKeys,
  groupAgendaEventsByDateKey,
  parseAgendaAnchor,
  parseAgendaView,
  resolveAgendaQuery,
  shiftAgendaAnchor,
} from "@/domain/admin/agenda-calendar";
import type { AgendaEvent } from "@/domain/admin/agenda";

// Quarta-feira 30/12/2026, 09:00 em America/Sao_Paulo (UTC-3).
const NOW = new Date("2026-12-30T12:00:00.000Z");
// Semana civil em America/Sao_Paulo: segunda 28/12 00:00 → domingo 03/01 23:59:59.999.
const WEEK_FROM = "2026-12-28T03:00:00.000Z";
const WEEK_TO = "2027-01-04T02:59:59.999Z";

describe("Agenda — helpers de calendário em America/Sao_Paulo (Fase D4, #124)", () => {
  it("parseAgendaView aceita somente 'week' | 'month' (default 'week')", () => {
    expect(parseAgendaView("month")).toBe("month");
    expect(parseAgendaView("week")).toBe("week");
    expect(parseAgendaView(["month", "week"])).toBe("month");
    for (const raw of [undefined, "", "year", "MONTH", ["week", "month"], []]) {
      expect(parseAgendaView(raw), `valor inválido: ${JSON.stringify(raw)}`).toBe("week");
    }
  });

  it("parseAgendaAnchor aceita YYYY-MM-DD real e cai para 'hoje' em São Paulo quando ausente/inválido", () => {
    expect(parseAgendaAnchor("2026-12-15", NOW)).toBe("2026-12-15");
    expect(parseAgendaAnchor(["2026-12-15"], NOW)).toBe("2026-12-15");

    for (const raw of [
      undefined,
      "",
      "abc",
      "15/12/2026",
      "2026-13-01",
      "2026-02-30",
      "2026-12-15T00:00:00Z",
    ]) {
      expect(parseAgendaAnchor(raw, NOW), `valor inválido: ${JSON.stringify(raw)}`).toBe(
        "2026-12-30",
      );
    }

    // 2026-12-31T02:00:00Z ainda é 30/12 23:00 em São Paulo.
    expect(parseAgendaAnchor(undefined, new Date("2026-12-31T02:00:00.000Z"))).toBe(
      "2026-12-30",
    );
  });

  it("resolveAgendaQuery sem parâmetros usa semana atual (segunda 00:00 → domingo 23:59:59.999)", () => {
    const query = resolveAgendaQuery({}, NOW);

    expect(query.view).toBe("week");
    expect(query.anchorIso).toBe("2026-12-30");
    expect(query.fromIso).toBe(WEEK_FROM);
    expect(query.toIso).toBe(WEEK_TO);
    expect(query.dayKeys).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
  });

  it("resolveAgendaQuery em domingo mantém a semana de segunda a domingo", () => {
    const query = resolveAgendaQuery({ view: "week", date: "2027-01-03" }, NOW);

    expect(query.anchorIso).toBe("2027-01-03");
    expect(query.fromIso).toBe(WEEK_FROM);
    expect(query.toIso).toBe(WEEK_TO);
    expect(query.dayKeys[0]).toBe("2026-12-28");
    expect(query.dayKeys[6]).toBe("2027-01-03");
  });

  it("resolveAgendaQuery em 'month' cobre do 1º dia 00:00 ao último dia 23:59:59.999", () => {
    const query = resolveAgendaQuery({ view: "month", date: "2026-12-15" }, NOW);

    expect(query.view).toBe("month");
    expect(query.anchorIso).toBe("2026-12-15");
    expect(query.fromIso).toBe("2026-12-01T03:00:00.000Z");
    expect(query.toIso).toBe("2027-01-01T02:59:59.999Z");
    expect(query.dayKeys).toHaveLength(31);
    expect(query.dayKeys[0]).toBe("2026-12-01");
    expect(query.dayKeys[30]).toBe("2026-12-31");
  });

  it("resolveAgendaQuery em fevereiro bissexto (2028-02) inclui o dia 29", () => {
    const query = resolveAgendaQuery({ view: "month", date: "2028-02-10" }, NOW);

    expect(query.fromIso).toBe("2028-02-01T03:00:00.000Z");
    expect(query.toIso).toBe("2028-03-01T02:59:59.999Z");
    expect(query.dayKeys).toHaveLength(29);
    expect(query.dayKeys[28]).toBe("2028-02-29");
  });

  it("resolveAgendaQuery com data inválida cai na semana de hoje", () => {
    const query = resolveAgendaQuery({ view: "month", date: "2026-02-30" }, NOW);

    expect(query.view).toBe("month");
    expect(query.anchorIso).toBe("2026-12-30");
    expect(query.fromIso).toBe("2026-12-01T03:00:00.000Z");
    expect(query.toIso).toBe("2027-01-01T02:59:59.999Z");
  });

  it("getAgendaRange devolve o intervalo UTC exato para semana e mês", () => {
    expect(getAgendaRange("week", "2026-12-30")).toEqual({ fromIso: WEEK_FROM, toIso: WEEK_TO });
    expect(getAgendaRange("month", "2026-12-15")).toEqual({
      fromIso: "2026-12-01T03:00:00.000Z",
      toIso: "2027-01-01T02:59:59.999Z",
    });
  });

  it("shiftAgendaAnchor navega ±7 dias na semana e ±1 mês no mês (com clamp do último dia)", () => {
    expect(shiftAgendaAnchor("week", "2026-12-30", 1)).toBe("2027-01-06");
    expect(shiftAgendaAnchor("week", "2026-12-30", -1)).toBe("2026-12-23");
    expect(shiftAgendaAnchor("week", "2026-12-28", -1)).toBe("2026-12-21");

    expect(shiftAgendaAnchor("month", "2026-12-15", 1)).toBe("2027-01-15");
    expect(shiftAgendaAnchor("month", "2026-12-15", -1)).toBe("2026-11-15");
    expect(shiftAgendaAnchor("month", "2026-01-31", 1)).toBe("2026-02-28");
    expect(shiftAgendaAnchor("month", "2026-03-31", -1)).toBe("2026-02-28");
    expect(shiftAgendaAnchor("month", "2028-01-31", 1)).toBe("2028-02-29");
  });

  it("getWeekDayKeys sempre devolve 7 dias de segunda a domingo", () => {
    expect(getWeekDayKeys("2026-12-30")).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
    // Segunda-feira pertence à própria semana.
    expect(getWeekDayKeys("2026-12-28")[0]).toBe("2026-12-28");
    expect(getWeekDayKeys("2026-12-28")).toHaveLength(7);
  });

  it("getMonthDayKeys lista todos os dias do mês (28, 29 e 31 dias)", () => {
    expect(getMonthDayKeys("2026-02-10")).toHaveLength(28);
    expect(getMonthDayKeys("2028-02-10")).toHaveLength(29);
    expect(getMonthDayKeys("2028-02-10")[28]).toBe("2028-02-29");
    expect(getMonthDayKeys("2026-12-15")).toHaveLength(31);
  });

  it("getMonthGridCells alinha o dia 1º na coluna do seu dia da semana (semana começa na segunda)", () => {
    // Dezembro/2026 começa numa terça-feira → 1 célula vazia antes do dia 1.
    const dec = getMonthGridCells("2026-12-15");
    expect(dec).toHaveLength(35);
    expect(dec[0]).toBeNull();
    expect(dec[1]).toBe("2026-12-01");
    expect(dec[31]).toBe("2026-12-31");
    expect(dec.slice(32)).toEqual([null, null, null]);

    // Novembro/2026 começa num domingo → 6 células vazias; 6 + 30 = 36 → 42 células (6 semanas).
    const nov = getMonthGridCells("2026-11-15");
    expect(nov).toHaveLength(42);
    expect(nov.slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(nov[6]).toBe("2026-11-01");

    // Fevereiro/2027 começa numa segunda-feira e tem 28 dias → 28 células exatas.
    const feb = getMonthGridCells("2027-02-10");
    expect(feb).toHaveLength(28);
    expect(feb[0]).toBe("2027-02-01");
    expect(feb.filter((cell) => cell !== null)).toEqual(getMonthDayKeys("2027-02-10"));
  });

  it("formatSaoPauloDateKey converte instantes UTC para a data civil em São Paulo", () => {
    expect(formatSaoPauloDateKey("2026-12-29T02:59:59.999Z")).toBe("2026-12-28");
    expect(formatSaoPauloDateKey("2026-12-29T03:00:00.000Z")).toBe("2026-12-29");
    expect(formatSaoPauloDateKey("2026-12-31T02:59:59.999Z")).toBe("2026-12-30");
    expect(formatSaoPauloDateKey("2026-12-31T03:00:00.000Z")).toBe("2026-12-31");
  });

  it("groupAgendaEventsByDateKey agrupa pelo dia civil de São Paulo preservando a ordem", () => {
    const events: readonly AgendaEvent[] = [
      {
        id: "lesson101:1",
        kind: "LESSON_101",
        title: "Aula cedo",
        startsAt: "2026-12-29T02:00:00.000Z", // 28/12 23:00 em São Paulo
      },
      {
        id: "correction:1",
        kind: "CORRECTION_DUE",
        title: "Correção",
        startsAt: "2026-12-29T14:00:00.000Z", // 29/12 11:00 em São Paulo
      },
      {
        id: "live-class:1",
        kind: "LIVE_CLASS",
        title: "Aula ao vivo",
        startsAt: "2026-12-29T22:00:00.000Z", // 29/12 19:00 em São Paulo
      },
    ];

    const grouped = groupAgendaEventsByDateKey(events);

    expect(grouped.get("2026-12-28")?.map((e) => e.id)).toEqual(["lesson101:1"]);
    expect(grouped.get("2026-12-29")?.map((e) => e.id)).toEqual([
      "correction:1",
      "live-class:1",
    ]);
    expect(grouped.has("2026-12-30")).toBe(false);
  });
});
