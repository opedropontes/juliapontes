// Spec: docs/specs/0013-ux-16-raios-estudio.md
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AdminBreadcrumb } from "@/components/admin/ui/AdminBreadcrumb";
import { AdminPagination } from "@/components/admin/ui/AdminPagination";
import { AdminTitleEditButton } from "@/components/admin/ui/AdminTitleEditButton";
import { ModuleSwitch } from "@/components/admin/ui/ModuleSwitch";
import { SegmentedControl } from "@/components/admin/ui/SegmentedControl";

/**
 * Guarda de raios e cores literais do Estúdio (issue #150 · auditoria UX v3, §3 UX-16):
 * em `src/components/admin/**` todo utilitário `rounded*` pertence à escala do "Caderno Modular"
 * (`rounded-control` 10px, `rounded-card` 12px, `rounded-bento` 16px, `rounded-pill` 999px) ou é
 * reset `rounded-none` (0px dos `jp-table-wrap`); `rounded-sm`/`rounded-md` (escala do site
 * público/EAD), `rounded-lg/full/[…]`, `rounded` puro e raios por lado reprovam — inclusive em
 * variante (`focus-visible:`, `file:`, `sm:`). Zero `bg-white*` (cor literal): badges sobre
 * acento usam `bg-[var(--admin-on-accent)]/20` e o polegar do switch usa tokens.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const ADMIN_COMPONENTS = join(ROOT, "src/components/admin");
const designSystem = readFileSync(join(ROOT, "docs/design/design-system.md"), "utf8");
const commercialE2e = readFileSync(join(ROOT, "tests/e2e/admin-commercial.spec.ts"), "utf8");

vi.mock("next-intl", () => ({
  useTranslations:
    () =>
    (key: string, values?: Record<string, string | number>): string =>
      values ? `${key} ${Object.values(values).join(",")}` : key,
}));

vi.mock("@/i18n/navigation", async () => {
  const { createElement: h } = await import("react");
  return {
    Link: (props: { readonly href: string; readonly children?: unknown; readonly [key: string]: unknown }) => {
      const { href, children, ...rest } = props;
      return h("a", { href, ...rest }, children as never);
    },
  };
});

/** Escala de raios do Estúdio (DS §5) + reset `rounded-none` (0px). */
const STUDIO_RADIUS: ReadonlySet<string> = new Set([
  "rounded-control",
  "rounded-card",
  "rounded-bento",
  "rounded-pill",
  "rounded-none",
]);

/**
 * Utilitário `rounded*` com prefixo de variante opcional (`focus-visible:`, `file:`, `sm:`)
 * e sufixo livre (`-sm`, `-t-md`, `-[4px]`). O lookbehind/lookahead impede casar `border-rounded`…
 */
const RADIUS_TOKEN = /(?<![\w-])(?:(?:[a-z][a-z-]*:)+)?rounded(?:-[^\s"'`{};]+)?(?![\w-])/gu;

/** Cor literal branca no fundo (`bg-white`, `bg-white/20`, `hover:bg-white/10`). */
const BG_WHITE_TOKEN = /(?<![\w-])(?:(?:[a-z][a-z-]*:)+)?bg-white(?:\/\d+)?(?![\w-])/gu;

/**
 * Tokens de raio fora da escala do Estúdio presentes numa string de classes.
 *
 * @param className String de classes Tailwind (ou linha-fonte do componente).
 * @returns Tokens infratores na ordem de aparição (vazio quando todos são da escala).
 * @throws Nunca lança.
 * @example
 * offScaleRadiusTokens("rounded-md border");                  // => ["rounded-md"]
 * offScaleRadiusTokens("focus-visible:rounded-control");      // => []
 * offScaleRadiusTokens("inline-flex rounded-t-sm");           // => ["rounded-t-sm"]
 */
function offScaleRadiusTokens(className: string): string[] {
  const offenders: string[] = [];
  for (const match of className.matchAll(RADIUS_TOKEN)) {
    const token = match[0];
    const base = token.slice(token.lastIndexOf(":") + 1);
    if (!STUDIO_RADIUS.has(base)) offenders.push(token);
  }
  return offenders;
}

/**
 * Ocorrências de cor literal `bg-white*` numa string de classes.
 *
 * @param className String de classes Tailwind (ou linha-fonte do componente).
 * @returns Tokens `bg-white…` na ordem de aparição (vazio quando não há cor literal).
 * @throws Nunca lança.
 * @example
 * bgWhiteTokens("bg-white/20 text-current");                  // => ["bg-white/20"]
 * bgWhiteTokens("bg-[var(--admin-on-accent)]/20 text-white"); // => []
 */
function bgWhiteTokens(className: string): string[] {
  return [...className.matchAll(BG_WHITE_TOKEN)].map((match) => match[0]);
}

interface AdminSource {
  readonly file: string;
  readonly source: string;
  readonly lines: readonly string[];
}

/**
 * Lê recursivamente os arquivos `.ts`/`.tsx` de `src/components/admin/**`.
 *
 * @returns Pares caminho relativo ao repo (`src/components/admin/…`), conteúdo e linhas.
 * @throws Propaga erro do sistema de arquivos quando o diretório não existe.
 * @example
 * collectAdminSources().length; // => 1xx
 */
function collectAdminSources(): AdminSource[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) return walk(full);
      return /\.(?:ts|tsx)$/u.test(entry.name) ? [full] : [];
    });

  return walk(ADMIN_COMPONENTS).map((abs) => {
    const source = readFileSync(abs, "utf8");
    return {
      file: relative(ROOT, abs).replaceAll("\\", "/"),
      source,
      lines: source.split("\n"),
    };
  });
}

interface TokenOffender {
  readonly file: string;
  readonly line: number;
  readonly token: string;
}

interface TokenScan {
  readonly total: number;
  readonly filesWithTokens: ReadonlySet<string>;
  readonly offenders: readonly TokenOffender[];
}

/**
 * Varre o texto-fonte dos componentes do Estúdio à procura de tokens de raio fora da escala.
 *
 * @param sources Arquivos do Estúdio (`collectAdminSources`).
 * @returns Total de tokens, arquivos com raio e infratores `file:line: token`.
 * @throws Nunca lança.
 * @example
 * scanRadiusTokens(sources).offenders; // => [] depois da UX-16
 */
function scanRadiusTokens(sources: readonly AdminSource[]): TokenScan {
  const filesWithTokens = new Set<string>();
  const offenders: TokenOffender[] = [];
  let total = 0;
  for (const { file, lines } of sources) {
    lines.forEach((line, index) => {
      for (const match of line.matchAll(RADIUS_TOKEN)) {
        total += 1;
        filesWithTokens.add(file);
        const token = match[0];
        const base = token.slice(token.lastIndexOf(":") + 1);
        if (!STUDIO_RADIUS.has(base)) offenders.push({ file, line: index + 1, token });
      }
    });
  }
  return { total, filesWithTokens, offenders };
}

/**
 * Varre o texto-fonte dos componentes do Estúdio à procura de `bg-white*`.
 *
 * @param sources Arquivos do Estúdio (`collectAdminSources`).
 * @returns Infratores `file:line: token`.
 * @throws Nunca lança.
 * @example
 * scanBgWhiteTokens(sources); // => [] depois da UX-16
 */
function scanBgWhiteTokens(sources: readonly AdminSource[]): TokenOffender[] {
  const offenders: TokenOffender[] = [];
  for (const { file, lines } of sources) {
    lines.forEach((line, index) => {
      for (const match of line.matchAll(BG_WHITE_TOKEN)) {
        offenders.push({ file, line: index + 1, token: match[0] });
      }
    });
  }
  return offenders;
}

const SOURCES = collectAdminSources();
const RADIUS_SCAN = scanRadiusTokens(SOURCES);

/** Fonte de um arquivo do Estúdio pelo sufixo do caminho. */
function sourceOf(file: string): string {
  const found = SOURCES.find((item) => item.file.endsWith(`/${file}`));
  if (!found) throw new Error(`arquivo do Estúdio não encontrado: ${file}`);
  return found.source;
}

describe("UX-16 — escala de raios do Estúdio em src/components/admin/** (FR-001)", () => {
  // FR-001
  it("classificador aceita control/card/bento/pill/none (inclusive variantes) e reprova sm/md/outros", () => {
    for (const ok of [
      "rounded-control border",
      "rounded-card bg-[var(--admin-surface)]",
      "rounded-bento p-4",
      "rounded-pill px-2",
      "rounded-none border-0",
      "focus-visible:rounded-control",
      "file:rounded-control file:border",
      "sm:rounded-card",
    ]) {
      expect(offScaleRadiusTokens(ok), `deveria aceitar: ${ok}`).toEqual([]);
    }
    for (const bad of [
      "rounded-sm border",
      "rounded-md border",
      "rounded",
      "rounded-lg",
      "rounded-full",
      "rounded-2xl",
      "rounded-[4px]",
      "rounded-t-md",
      "rounded-s-sm",
      "focus-visible:rounded-sm",
      "sm:rounded-md",
      "md:hover:rounded-xl",
    ]) {
      expect(offScaleRadiusTokens(bad), `deveria reprovar: ${bad}`).toEqual([bad.split(" ")[0]]);
    }
  });

  // FR-001
  it("nenhum utilitário de raio fora da escala em src/components/admin/** (sm/md/outros = 0)", () => {
    const offenders = RADIUS_SCAN.offenders.map(
      (item) => `${item.file}:${item.line}: ${item.token}`,
    );
    expect(
      offenders,
      "raios fora da escala do Estúdio (use rounded-control/card/bento/pill/none)",
    ).toEqual([]);
  });

  // FR-001
  it("a varredura cobre todos os 159+ arquivos do Estúdio e ≥ 300 tokens de raio (≥ 90 arquivos com raio)", () => {
    expect(SOURCES.length).toBeGreaterThanOrEqual(150);
    expect(RADIUS_SCAN.total).toBeGreaterThanOrEqual(300);
    expect(RADIUS_SCAN.filesWithTokens.size).toBeGreaterThanOrEqual(90);
    for (const file of [
      "ui/AdminPagination.tsx",
      "ui/AdminBreadcrumb.tsx",
      "ui/AdminStudioFrame.tsx",
      "ui/AdminTitleEditButton.tsx",
      "ui/SegmentedControl.tsx",
      "MediaLibraryModal.tsx",
      "commercial/reports/ReportsRevenueChart.tsx",
    ]) {
      expect(
        RADIUS_SCAN.filesWithTokens.has(
          SOURCES.find((item) => item.file.endsWith(`/${file}`))?.file ?? file,
        ),
        `${file} sem tokens de raio na varredura`,
      ).toBe(true);
    }
  });
});

describe("UX-16 — raios por papel nos componentes do Estúdio (FR-002)", () => {
  // FR-002
  it("AdminPagination: select e botões (anterior, páginas, próximo) em rounded-control, sem rounded-md", () => {
    const source = sourceOf("ui/AdminPagination.tsx");
    expect(source).not.toMatch(/(?<![\w-])rounded-(?:sm|md)(?![\w-])/u);
    expect(source.match(/(?<![\w-])rounded-control(?![\w-])/gu)?.length ?? 0).toBeGreaterThanOrEqual(4);
  });

  // FR-002
  it("AdminBreadcrumb: link da trilha em rounded-control e AdminStudioFrame: botão de colapsar em rounded-control", () => {
    const breadcrumb = sourceOf("ui/AdminBreadcrumb.tsx");
    expect(breadcrumb).toContain('className="inline-flex min-h-control-sm items-center rounded-control px-1');
    const frame = sourceOf("ui/AdminStudioFrame.tsx");
    expect(frame).toContain("items-center justify-center rounded-control text-[var(--admin-text-muted)]");
    expect(frame).not.toMatch(/(?<![\w-])rounded-(?:sm|md)(?![\w-])/u);
  });

  // FR-002
  it("AdminTitleEditButton: foco visível em focus-visible:rounded-control (sem rounded-sm)", () => {
    const source = sourceOf("ui/AdminTitleEditButton.tsx");
    expect(source).toContain("focus-visible:rounded-control");
    expect(source).not.toContain("focus-visible:rounded-sm");
  });

  // FR-002
  it("ReportsRevenueChart: barra do gráfico em rounded-control (sem rounded-sm)", () => {
    const source = sourceOf("commercial/reports/ReportsRevenueChart.tsx");
    expect(source).toContain('className="w-full rounded-control bg-[var(--admin-accent)]"');
    expect(source).not.toContain("rounded-sm");
  });

  // FR-002
  it("MediaLibraryModal: cards e skeletons em rounded-card (≥ 8) e AgendaClient: células/evento em rounded-card", () => {
    const modal = sourceOf("MediaLibraryModal.tsx");
    expect(modal.match(/(?<![\w-])rounded-card(?![\w-])/gu)?.length ?? 0).toBeGreaterThanOrEqual(8);
    expect(modal).not.toMatch(/(?<![\w-])rounded-(?:sm|md)(?![\w-])/u);

    const agenda = sourceOf("agenda/AgendaClient.tsx");
    expect(agenda).not.toMatch(/(?<![\w-])rounded-(?:sm|md)(?![\w-])/u);
    expect(agenda.match(/(?<![\w-])rounded-card(?![\w-])/gu)?.length ?? 0).toBeGreaterThanOrEqual(4);
  });

  // FR-002
  it("chips/badges em rounded-pill e miniaturas/previews em rounded-card", () => {
    const curriculum = sourceOf("builder/CourseBuilderCurriculumTab.tsx");
    expect(curriculum).toContain("inline-block rounded-pill bg-[var(--admin-accent-soft)]");
    expect(curriculum).not.toMatch(/(?<![\w-])rounded-(?:sm|md)(?![\w-])/u);

    const materials = sourceOf("content/ContentMaterialsPanel.tsx");
    expect(materials).toContain('className="h-10 w-10 rounded-card object-cover"');
    expect(materials).toContain("rounded-pill border border-[var(--admin-border)] px-1.5");

    const brand = sourceOf("appearance/AppearanceBrandPanel.tsx");
    expect(brand).toContain("previewClassName: \"h-10 w-auto max-w-full rounded-card bg-[var(--color-surface)] p-1\"");
    expect(brand).toContain("file:rounded-control");
    expect(brand).not.toMatch(/(?<![\w-])rounded-(?:sm|md)(?![\w-])/u);
  });
});

describe("UX-16 — zero bg-white* no Estúdio (FR-003)", () => {
  // FR-003
  it("classificador reprova bg-white e bg-white/20 (inclusive variante) e aceita o token de on-accent", () => {
    for (const ok of [
      "bg-[var(--admin-on-accent)]/20 text-current",
      "bg-[var(--admin-surface)]",
      "text-white",
      "bg-[var(--admin-on-accent)]",
    ]) {
      expect(bgWhiteTokens(ok), `deveria aceitar: ${ok}`).toEqual([]);
    }
    expect(bgWhiteTokens("bg-white")).toEqual(["bg-white"]);
    expect(bgWhiteTokens("bg-white/20 text-current")).toEqual(["bg-white/20"]);
    expect(bgWhiteTokens("hover:bg-white/10")).toEqual(["hover:bg-white/10"]);
  });

  // FR-003
  it("nenhum bg-white* em src/components/admin/** e badge sobre acento em bg-[var(--admin-on-accent)]/20", () => {
    const offenders = scanBgWhiteTokens(SOURCES).map(
      (item) => `${item.file}:${item.line}: ${item.token}`,
    );
    expect(offenders, "cor literal bg-white* no Estúdio (use token --admin-*)").toEqual([]);

    const frame = sourceOf("ui/AdminStudioFrame.tsx");
    expect(frame).toContain("bg-[var(--admin-on-accent)]/20 text-[var(--admin-on-accent)]");
    const segmented = sourceOf("ui/SegmentedControl.tsx");
    expect(segmented).toContain('"bg-[var(--admin-on-accent)]/20 text-current"');
  });

  // FR-003
  it("ModuleSwitch: polegar com tokens (on-accent ligado, text-muted desligado), sem bg-white", () => {
    const source = sourceOf("ui/ModuleSwitch.tsx");
    expect(source).not.toContain("bg-white");
    expect(source).toContain("translate-x-5 bg-[var(--admin-on-accent)]");
    expect(source).toContain("translate-x-1 bg-[var(--admin-text-muted)]");
  });
});

describe("UX-16 — prova de SSR dos primitivos (FR-006)", () => {
  // FR-006
  it("SegmentedControl: badge da pílula selecionada usa bg-[var(--admin-on-accent)]/20 e o não selecionado usa surface-muted", () => {
    const html = renderToStaticMarkup(
      createElement(SegmentedControl<string>, {
        label: "Período",
        value: "month",
        onChange: () => undefined,
        options: [
          { value: "month", label: "Mês", badge: 4 },
          { value: "quarter", label: "Trimestre", badge: 2 },
        ],
      }),
    );
    expect(html).not.toContain("bg-white");
    expect(html).toContain("bg-[var(--admin-on-accent)]/20 text-current");
    expect(html).toContain("bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]");
    expect(html).toContain("rounded-pill");
  });

  // FR-006
  it("ModuleSwitch: sem bg-white nos dois estados; polegar em on-accent (ligado) e text-muted (desligado)", () => {
    const on = renderToStaticMarkup(
      createElement(ModuleSwitch, { checked: true, onChange: () => undefined, label: "Ativo", statusText: "Ativo" }),
    );
    expect(on).not.toContain("bg-white");
    expect(on).toContain("bg-[var(--admin-on-accent)]");
    expect(on).toContain("rounded-pill");

    const off = renderToStaticMarkup(
      createElement(ModuleSwitch, { checked: false, onChange: () => undefined, label: "Inativo" }),
    );
    expect(off).not.toContain("bg-white");
    expect(off).toContain("bg-[var(--admin-text-muted)]");
  });

  // FR-006
  it("AdminTitleEditButton: renderiza focus-visible:rounded-control, sem rounded-sm/md", () => {
    const html = renderToStaticMarkup(
      createElement(AdminTitleEditButton, {
        label: "ITALIA10",
        editTooltipPrefix: "Editar",
        onClick: () => undefined,
      }),
    );
    expect(html).toContain("focus-visible:rounded-control");
    expect(html).not.toContain("rounded-sm");
    expect(html).not.toContain("rounded-md");
  });

  // FR-006
  it("AdminPagination: select e botões renderizam rounded-control, sem rounded-md", () => {
    const html = renderToStaticMarkup(
      createElement(AdminPagination, {
        totalItems: 37,
        page: 1,
        pageSize: 10,
        onPageChange: () => undefined,
        onPageSizeChange: () => undefined,
      }),
    );
    expect(html).not.toContain("rounded-md");
    expect(html).not.toContain("rounded-sm");
    expect(html.match(/rounded-control/gu)?.length ?? 0).toBeGreaterThanOrEqual(4);
    expect(html).toContain("<select");
    expect(html).toContain('aria-current="page"');
  });

  // FR-006
  it("AdminBreadcrumb: trilha renderiza link em rounded-control e mantém aria-current na página atual", () => {
    const html = renderToStaticMarkup(
      createElement(AdminBreadcrumb, {
        ariaLabel: "Trilha",
        items: [
          { label: "Início", href: "/admin" },
          { label: "Relatórios" },
        ],
      }),
    );
    expect(html).not.toContain("rounded-sm");
    expect(html).toContain("rounded-control");
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('href="/admin"');
  });
});

describe("UX-16 — DS §5 e prova de runtime (FR-004, FR-005)", () => {
  // FR-004
  it("design-system.md §5 registra a escala de raios do Estúdio, o badge com on-accent e cita a guarda", () => {
    expect(designSystem).toContain("UX-16");
    expect(designSystem).toContain("rounded-none");
    expect(designSystem).toContain("bg-[var(--admin-on-accent)]/20");
    expect(designSystem).toContain("admin-radius-guard.test.ts");
  });

  // FR-005
  it("e2e admin-commercial mede o raio computado de <main> em /admin/relatorios contra {0, 10, 12, 16, 999}px", () => {
    expect(commercialE2e).toContain("offScaleRadii");
    expect(commercialE2e).toContain("borderTopLeftRadius");
    expect(commercialE2e).toContain("[0, 10, 12, 16, 999]");
    expect(commercialE2e).toContain("raios fora da escala do Estúdio em /admin/relatorios");
  });
});
