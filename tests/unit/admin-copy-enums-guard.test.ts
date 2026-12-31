// Spec: docs/specs/0005-ux-06-ux-09-ux-20-copy-enums.md
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";

vi.mock("next-intl", async () => {
  const pt = (await import("../../messages/pt.json")).default as Record<string, unknown>;
  const lookup = (key: string): string => {
    let node: unknown = pt;
    for (const part of key.split(".")) {
      if (node && typeof node === "object" && part in (node as Record<string, unknown>)) {
        node = (node as Record<string, unknown>)[part];
      } else {
        return key;
      }
    }
    return typeof node === "string" ? node : key;
  };
  return {
    useTranslations: (namespace?: string) => (key: string) =>
      lookup(namespace ? `${namespace}.${key}` : key),
    useLocale: () => "pt",
    NextIntlClientProvider: ({ children }: { readonly children?: ReactNode }) => children ?? null,
  };
});

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { readonly href: string; readonly children?: ReactNode }) =>
    createElement("a", { href, ...rest }, children),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt/admin",
}));

import {
  bookingStatusLabelKey,
  bookingStatusTone,
} from "@/components/admin/schedule/booking-status";
import { ScheduleBookingsPanel } from "@/components/admin/schedule/ScheduleBookingsPanel";
import type { SerializedAdminBooking } from "@/components/admin/schedule/types";
import { bookingStatusEnum } from "@/infrastructure/db/schema";

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const STATUS_LABEL_PREFIX = "adminStudio.enums.bookingStatus";
const RAW_ENUM_CODE = /[A-Z]+_[A-Z_]+/u;

/** Lê um arquivo do repositório como texto UTF-8. */
function read(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

/** Lista recursivamente arquivos com a extensão indicada. */
function listFiles(dir: string, extension: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(fullPath, extension);
    return entry.name.endsWith(extension) ? [fullPath] : [];
  });
}

/** Resolve um caminho pontuado (`a.b.c`) no dicionário de mensagens. */
function messageAt(messages: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined,
      messages,
    );
}

/** Monta uma reserva serializada para o painel de Reservas. */
function booking(status: string, index: number): SerializedAdminBooking {
  return {
    id: `booking-${index}`,
    studentName: `Aluno ${index}`,
    studentEmail: `aluno${index}@exemplo.com`,
    discipline: "ITALIAN",
    startsAt: "2026-12-29T14:00:00.000Z",
    endsAt: "2026-12-29T15:00:00.000Z",
    status,
    meetingProvider: "ZOOM",
    meetingJoinUrl: null,
  };
}

/** Texto visível (tags removidas, espaços colapsados) de um trecho de HTML. */
function visibleText(html: string): string {
  return html
    .replace(/<[^>]+>/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

describe("UX-06 — status de reserva traduzidos em Aulas 101 › Reservas", () => {
  it("FR-001: todo membro do enum booking_status tem chave i18n humana em pt e it", () => {
    expect(bookingStatusEnum.enumValues.length).toBeGreaterThanOrEqual(7);
    for (const status of bookingStatusEnum.enumValues) {
      const key = bookingStatusLabelKey(status);
      expect(key, `status ${status}`).toBe(`${STATUS_LABEL_PREFIX}.${status}`);
      for (const [locale, messages] of [
        ["pt", ptMessages],
        ["it", itMessages],
      ] as const) {
        const label = messageAt(messages, key);
        expect(typeof label, `${locale} ${key} ausente`).toBe("string");
        expect(String(label), `${locale} ${key} não pode ser o código`).not.toBe(status);
        expect(String(label), `${locale} ${key} não pode ter código cru`).not.toMatch(RAW_ENUM_CODE);
        expect(String(label).trim().length, `${locale} ${key} vazio`).toBeGreaterThan(0);
      }
    }
  });

  it("FR-001: status fora do enum (futuro ou legado CANCELLED) cai no fallback humano, nunca no código", () => {
    for (const unknown of ["SOMETHING_NEW", "CANCELLED", ""]) {
      const key = bookingStatusLabelKey(unknown);
      expect(key, `status ${JSON.stringify(unknown)}`).toBe(`${STATUS_LABEL_PREFIX}.UNKNOWN`);
      expect(key).not.toContain(unknown || "CANCELLED");
    }
    for (const messages of [ptMessages, itMessages]) {
      const label = messageAt(messages, `${STATUS_LABEL_PREFIX}.UNKNOWN`);
      expect(typeof label).toBe("string");
      expect(String(label)).not.toMatch(RAW_ENUM_CODE);
    }
  });

  it("FR-001: a tabela de Reservas renderiza os rótulos traduzidos e nenhum código cru", () => {
    const statuses = [...bookingStatusEnum.enumValues, "SOMETHING_NEW"];
    const markup = renderToStaticMarkup(
      createElement(ScheduleBookingsPanel, {
        locale: "pt",
        bookings: statuses.map((status, index) => booking(status, index)),
      }),
    );

    const tbody = /<tbody[^>]*>([\s\S]*?)<\/tbody>/u.exec(markup)?.[1] ?? "";
    expect(tbody, "tbody ausente no markup").not.toBe("");
    const tableText = visibleText(tbody);

    expect(tableText).not.toMatch(RAW_ENUM_CODE);
    expect(tableText).not.toContain("SOMETHING_NEW");
    for (const status of bookingStatusEnum.enumValues) {
      const label = String(messageAt(ptMessages, `${STATUS_LABEL_PREFIX}.${status}`));
      expect(tableText, `rótulo de ${status}`).toContain(label);
    }
    expect(tableText).toContain(String(messageAt(ptMessages, `${STATUS_LABEL_PREFIX}.UNKNOWN`)));
  });

  it("FR-001: o filtro de status lista todos os membros do enum com o rótulo traduzido", () => {
    const markup = renderToStaticMarkup(
      createElement(ScheduleBookingsPanel, {
        locale: "pt",
        bookings: [booking("CONFIRMED", 0)],
      }),
    );
    const select = /<select[^>]*>([\s\S]*?)<\/select>/u.exec(markup)?.[1] ?? "";
    expect(select, "select de status ausente").not.toBe("");
    for (const status of bookingStatusEnum.enumValues) {
      expect(select, `option ${status}`).toContain(`value="${status}"`);
      const label = String(messageAt(ptMessages, `${STATUS_LABEL_PREFIX}.${status}`));
      expect(select, `rótulo de ${status}`).toContain(label);
    }
    expect(select).not.toContain('value="CANCELLED"');
  });

  it("FR-001: o tom do badge classifica confirmadas/concluídas (positivo), canceladas/ausência (alerta) e demais (neutro)", () => {
    expect(bookingStatusTone("CONFIRMED")).toBe("positive");
    expect(bookingStatusTone("COMPLETED")).toBe("positive");
    expect(bookingStatusTone("CANCELED_BY_STUDENT")).toBe("alert");
    expect(bookingStatusTone("CANCELED_BY_TEACHER")).toBe("alert");
    expect(bookingStatusTone("NO_SHOW")).toBe("alert");
    expect(bookingStatusTone("HOLD")).toBe("neutral");
    expect(bookingStatusTone("RESCHEDULED")).toBe("neutral");
    expect(bookingStatusTone("SOMETHING_NEW")).toBe("neutral");

    const markup = renderToStaticMarkup(
      createElement(ScheduleBookingsPanel, {
        locale: "pt",
        bookings: [booking("CANCELED_BY_STUDENT", 0)],
      }),
    );
    expect(markup).toContain("--admin-alert-soft");
  });
});

describe("UX-09 — subtítulo uma única vez por página", () => {
  it("FR-002: os painéis de Formações, Módulos e Relatórios não repetem o subtítulo do shell", () => {
    const panels: ReadonlyArray<readonly [string, string]> = [
      ["src/components/admin/teaching/FormationsPanel.tsx", "adminStudio.formations.subtitle"],
      ["src/components/admin/teaching/ModulesPanel.tsx", "adminStudio.modules.subtitle"],
      ["src/components/admin/commercial/CommercialReportsPanel.tsx", "adminStudio.reports.subtitle"],
    ];
    for (const [file, key] of panels) {
      expect(read(file), `${file} ainda repete ${key}`).not.toContain(key);
    }
  });

  it("FR-002: Formações, Módulos e Relatórios passam o subtítulo ao shell; Aulas ao Vivo usa o título da área", () => {
    expect(read("src/app/[locale]/admin/ensino/formacoes/page.tsx")).toContain(
      'subtitle={tStudio("formations.subtitle")}',
    );
    expect(read("src/app/[locale]/admin/ensino/modulos/page.tsx")).toContain(
      'subtitle={tStudio("modules.subtitle")}',
    );
    expect(read("src/app/[locale]/admin/relatorios/page.tsx")).toContain(
      'subtitle={tStudio("reports.subtitle")}',
    );

    const live = read("src/app/[locale]/admin/ensino/aulas-ao-vivo/page.tsx");
    expect(live).toContain('title={tStudio("navLiveClasses")}');
    const studioShell = /<AdminStudioShell[\s\S]*?<\/AdminStudioShell>/u.exec(live)?.[0] ?? "";
    expect(studioShell, "AdminStudioShell ausente na página").not.toBe("");
    expect(studioShell, "shell de Aulas ao Vivo não deve repetir subtitle").not.toContain(
      "subtitle=",
    );
    expect(studioShell).toContain("<EmptyStateCard");
    expect(studioShell).toContain('tStudio("comingSoon.title")');
    expect(studioShell).toContain('tStudio("comingSoon.body")');
  });
});

describe("UX-20 — ícone Lucide no lugar do glifo ✦", () => {
  it("FR-003: nenhum arquivo de src/ usa o glifo ✦ como ícone", () => {
    const offenders = listFiles(join(REPO_ROOT, "src"), ".tsx")
      .concat(listFiles(join(REPO_ROOT, "src"), ".ts"))
      .filter((file) => readFileSync(file, "utf8").includes("✦"))
      .map((file) => file.replace(REPO_ROOT, "").replace(/\\/gu, "/"));
    expect(offenders).toEqual([]);
  });

  it("FR-003: Aulas ao Vivo usa o ícone Lucide Video (20px, aria-hidden) no EmptyStateCard", () => {
    const live = read("src/app/[locale]/admin/ensino/aulas-ao-vivo/page.tsx");
    expect(live).toMatch(/import\s*\{[^}]*\bVideo\b[^}]*\}\s*from\s*"lucide-react"/u);
    expect(live).toMatch(/<EmptyStateCard\s+icon=\{<Video[^>]*aria-hidden="true"[^>]*\/>\}/u);
    expect(live).toMatch(/<Video[^>]*className="h-5 w-5"/u);
  });

  it("FR-003: o estado vazio de produtos também usa ícone Lucide (sem glifo decorativo)", () => {
    const products = read("src/components/admin/commercial/products/ProductsClient.tsx");
    expect(products).toMatch(/import\s*\{[^}]*\bPackage\b[^}]*\}\s*from\s*"lucide-react"/u);
    expect(products).toMatch(/<EmptyStateCard\s+icon=\{<Package[^>]*aria-hidden="true"[^>]*\/>\}/u);
  });
});
