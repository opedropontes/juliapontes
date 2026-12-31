// Spec: docs/specs/0014-ux-19-kpi-dashboard-delta-periodo.md
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";
import { AdminDashboardClient } from "@/components/admin/AdminDashboardClient";
import { buildDashboardMonthlyRevenue } from "@/domain/admin/dashboard-kpi";
import { computeDeltaPct } from "@/domain/admin/report-metrics";
import { REPORT_PERIOD_LABEL_KEYS } from "@/domain/admin/report-period";
import type { AdminDashboardSnapshot } from "@/domain/admin/types";
import type { UserRole } from "@/domain/identity/types";

/**
 * Guarda do KPI "Resumo do Mês" do Painel do Dia (issue #150 · auditoria UX v3, §3 UX-19):
 * o card nasce no SSR com rótulo + valor + Δ% (seta + percentual assinado + tom semântico, nunca
 * só cor), o valor do período comparado ("Período anterior: R$ …") e o período explícito
 * ("Período: dd/mm/aaaa – dd/mm/aaaa") resolvidos pelo servidor com `resolveReportPeriods({
 * preset: "current_month" })` + `computeDeltaPct` — o mesmo Δ dos Relatórios comerciais.
 * O ramo não-ADMIN ("Resumo Editorial") continua sem bloco financeiro.
 */

const ROOT = resolve(import.meta.dirname, "../..");

/** Mock de `next-intl` com os rótulos REAIS de `messages/pt.json` (o markup sai como em produção). */
vi.mock("next-intl", async () => {
  const { default: pt } = await import("../../messages/pt.json");
  const lookup = (path: string): string => {
    let node: unknown = pt;
    for (const part of path.split(".")) {
      if (typeof node !== "object" || node === null) return path;
      node = (node as Record<string, unknown>)[part];
    }
    return typeof node === "string" ? node : path;
  };
  return {
    useTranslations:
      (namespace?: string) =>
      (key: string, values?: Record<string, string | number>): string => {
        const template = lookup(namespace ? `${namespace}.${key}` : key);
        if (!values) return template;
        return template.replace(/\{(\w+)\}/gu, (_, name: string) => String(values[name] ?? `{${name}}`));
      },
  };
});

vi.mock("@/i18n/navigation", async () => {
  const { createElement: h } = await import("react");
  return {
    Link: (props: { readonly href: string; readonly children?: unknown; readonly [key: string]: unknown }) => {
      const { href, children, ...rest } = props;
      return h("a", { href, ...rest }, children as never);
    },
  };
});

const NBSP = /\u00a0/gu;

/** Normaliza o espaço não separável que `Intl.NumberFormat("pt-BR", { style: "currency" })` usa. */
function normalize(html: string): string {
  return html.replace(NBSP, " ");
}

/** Instante de referência fixo (período = 01–15/12/2026; comparativo = 01–15/11/2026). */
const NOW = new Date("2026-12-15T12:00:00.000Z");

const PERIOD = {
  from: "2026-12-01T00:00:00.000Z",
  to: "2026-12-15T12:00:00.000Z",
  labelKey: REPORT_PERIOD_LABEL_KEYS.currentMonth,
} as const;

const COMPARISON = {
  from: "2026-11-01T00:00:00.000Z",
  to: "2026-11-15T12:00:00.000Z",
  labelKey: REPORT_PERIOD_LABEL_KEYS.previousMonth,
} as const;

/**
 * Snapshot completo do dashboard com o KPI mensal (R$ 2.008,00 × R$ 1.600,00 = +25,5%).
 *
 * @param overrides Campos a sobrescrever no cenário.
 * @returns Snapshot congelado pronto para o `AdminDashboardClient`.
 * @throws Nunca lança.
 * @example
 * makeSnapshot({ revenueMonthDeltaPct: null, revenuePreviousMonthCents: 0 });
 */
function makeSnapshot(overrides: Partial<AdminDashboardSnapshot> = {}): AdminDashboardSnapshot {
  return {
    revenueMonthCents: 200800,
    revenuePreviousMonthCents: 160000,
    revenueMonthDeltaPct: 25.5,
    period: PERIOD,
    comparison: COMPARISON,
    paidOrdersMonthCount: 4,
    activeStudentsCount: 3,
    pendingSubmissionsCount: 0,
    flaggedCommentsCount: 0,
    upcomingBookingsCount: 0,
    upcomingBookings: [],
    publishedPostsCount: 2,
    freeResourcesCount: 1,
    mediaAssetsCount: 5,
    contactMessagesCount: 0,
    recentAuditLogs: [],
    ...overrides,
  };
}

/**
 * Renderiza o Painel do Dia no SSR (markup real, não só fonte).
 *
 * @param snapshot Snapshot do dashboard.
 * @param role Papel do ator (`ADMIN` mostra o Resumo do Mês; `EDITOR` o Resumo Editorial).
 * @returns HTML com espaços normalizados.
 * @throws Propaga erro de render do React.
 * @example
 * const html = renderCard(makeSnapshot(), "ADMIN");
 */
function renderCard(snapshot: AdminDashboardSnapshot, role: UserRole = "ADMIN"): string {
  return normalize(
    renderToStaticMarkup(
      createElement(AdminDashboardClient, { locale: "pt", role, snapshot, modules: [] }),
    ),
  );
}

describe("UX-19 — builder puro do KPI mensal (FR-001)", () => {
  // FR-001
  it("resolve o período do mês corrente e o mesmo trecho do mês anterior (clamp em 31/03 → 28/02)", () => {
    const kpi = buildDashboardMonthlyRevenue(20000, 15000, new Date("2026-03-31T12:00:00.000Z"));

    expect(kpi.period).toEqual({
      from: "2026-03-01T00:00:00.000Z",
      to: "2026-03-31T12:00:00.000Z",
      labelKey: "adminStudio.reports.period.currentMonth",
    });
    expect(kpi.comparison).toEqual({
      from: "2026-02-01T00:00:00.000Z",
      to: "2026-02-28T12:00:00.000Z",
      labelKey: "adminStudio.reports.period.previousMonth",
    });
    expect(kpi.revenueMonthCents).toBe(20000);
    expect(kpi.revenuePreviousMonthCents).toBe(15000);
    expect(kpi.revenueMonthDeltaPct).toBe(33.33);
  });

  // FR-001
  it("atravessa a virada de ano: janeiro compara com o mesmo trecho de dezembro do ano anterior", () => {
    const kpi = buildDashboardMonthlyRevenue(0, 5000, new Date("2026-01-10T05:00:00.000Z"));

    expect(kpi.period.from).toBe("2026-01-01T00:00:00.000Z");
    expect(kpi.period.to).toBe("2026-01-10T05:00:00.000Z");
    expect(kpi.comparison.from).toBe("2025-12-01T00:00:00.000Z");
    expect(kpi.comparison.to).toBe("2025-12-10T05:00:00.000Z");
    expect(kpi.revenueMonthDeltaPct).toBe(-100);
  });

  // FR-001
  it("calcula o Δ% com computeDeltaPct: positivo, negativo, zero e null sem base anterior", () => {
    expect(buildDashboardMonthlyRevenue(10000, 8000, NOW).revenueMonthDeltaPct).toBe(25);
    expect(buildDashboardMonthlyRevenue(10000, 12500, NOW).revenueMonthDeltaPct).toBe(-20);
    expect(buildDashboardMonthlyRevenue(10000, 10000, NOW).revenueMonthDeltaPct).toBe(0);
    expect(buildDashboardMonthlyRevenue(10000, 0, NOW).revenueMonthDeltaPct).toBeNull();
    expect(buildDashboardMonthlyRevenue(0, 0, NOW).revenueMonthDeltaPct).toBeNull();
    expect(buildDashboardMonthlyRevenue(200800, 160000, NOW).revenueMonthDeltaPct).toBe(
      computeDeltaPct(200800, 160000),
    );
  });
});

describe("UX-19 — card 'Resumo do Mês' com Δ e período (FR-003)", () => {
  // FR-003
  it("mostra valor, badge de Δ% positivo (▲ +25,5%), período anterior e o período explícito", () => {
    const html = renderCard(makeSnapshot());

    expect(html).toContain("Resumo do Mês");
    expect(html).toContain("Sobre o resumo financeiro do mês");
    expect(html).toContain("R$ 2.008,00");
    expect(html).toContain('<span aria-hidden="true">▲</span>');
    expect(html).toContain("<span>+25,5%</span>");
    expect(html).toContain("bg-[var(--admin-positive-soft)]");
    expect(html).toContain("text-[var(--admin-positive)]");
    expect(html).toContain("Período anterior: R$ 1.600,00");
    expect(html).toContain("Período: 01/12/2026 – 15/12/2026");
    // linha de metadados e layout existentes preservados
    expect(html).toContain("4 pedidos pagos · 3 alunos · 2 artigos");
  });

  // FR-003
  it("tom negativo usa ▼ e --admin-alert; zero e sem base usam • e o tom neutro (sem Infinity/NaN)", () => {
    const negative = renderCard(
      makeSnapshot({
        revenueMonthCents: 50000,
        revenuePreviousMonthCents: 80000,
        revenueMonthDeltaPct: -37.5,
      }),
    );
    expect(negative).toContain('<span aria-hidden="true">▼</span>');
    expect(negative).toContain("<span>-37,5%</span>");
    expect(negative).toContain("text-[var(--admin-alert)]");
    expect(negative).toContain("Período anterior: R$ 800,00");

    const zero = renderCard(makeSnapshot({ revenueMonthDeltaPct: 0 }));
    expect(zero).toContain('<span aria-hidden="true">•</span>');
    expect(zero).toContain("<span>0%</span>");
    expect(zero).toContain("bg-[var(--admin-surface-muted)]");

    const noBase = renderCard(
      makeSnapshot({ revenuePreviousMonthCents: 0, revenueMonthDeltaPct: null }),
    );
    expect(noBase).toContain('<span aria-hidden="true">•</span>');
    expect(noBase).toContain("<span>—</span>");
    expect(noBase).toContain("Período anterior: R$ 0,00");
    expect(noBase).not.toContain("Infinity");
    expect(noBase).not.toContain("NaN");
  });

  // FR-003
  it("ramo não-ADMIN continua 'Resumo Editorial', sem bloco financeiro de Δ/período", () => {
    const html = renderCard(makeSnapshot(), "EDITOR");

    expect(html).toContain("Resumo Editorial");
    expect(html).not.toContain("Resumo do Mês");
    expect(html).not.toContain("Período anterior");
    expect(html).not.toContain("Período: 01/12/2026");
    expect(html).not.toContain(">▲<");
    expect(html).not.toContain(">▼<");
  });
});

describe("UX-19 — i18n do KPI (FR-004)", () => {
  // FR-004
  it("adiciona adminStudio.dashboard.summaryPeriod em pt e it com paridade e reutiliza reports.previousValue", () => {
    expect(ptMessages.adminStudio.dashboard.summaryPeriod).toBe("Período: {period}");
    expect(itMessages.adminStudio.dashboard.summaryPeriod).toBe("Periodo: {period}");
    expect(Object.keys(ptMessages.adminStudio.dashboard).sort()).toEqual(
      Object.keys(itMessages.adminStudio.dashboard).sort(),
    );
    expect(ptMessages.adminStudio.reports.previousValue).toBe("Período anterior: {value}");
    expect(itMessages.adminStudio.reports.previousValue).toBe("Periodo precedente: {value}");
  });

  // FR-004
  it("o card consome as chaves existentes/reutilizadas em vez de duplicar texto", () => {
    const source = readFileSync(join(ROOT, "src/components/admin/AdminDashboardClient.tsx"), "utf8");
    expect(source).toContain('t("dashboard.summaryPeriod"');
    expect(source).toContain('t("reports.previousValue"');
  });
});

describe("UX-19 — regra no Design System (FR-006)", () => {
  // FR-006
  it("DS §5 registra KPI = label + valor + Δ + período e cita a guarda e o e2e", () => {
    const ds = readFileSync(join(ROOT, "docs/design/design-system.md"), "utf8");
    const section = ds.slice(ds.indexOf("## 5."), ds.indexOf("## 6."));

    expect(section).toContain("UX-19");
    expect(section).toContain("tests/unit/admin-dashboard-kpi-delta.test.ts");
    expect(section).toContain("admin-studio");
    expect(section).toContain("Resumo do Mês");
    expect(section).toContain("formatReportDeltaView");
  });
});
