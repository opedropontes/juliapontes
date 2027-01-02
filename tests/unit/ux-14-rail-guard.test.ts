// Spec: docs/specs/0017-estudio-v3-uiux-navegacao.md
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";

/**
 * Guarda unitária do rail do Estúdio (spec 0017 · T-B · UX-02/UX-14, FR-006 a FR-011).
 * O comportamento de teclado/hover e a largura medida em runtime são provados no e2e
 * `tests/e2e/admin-nav-rail.spec.ts`; aqui ficam as garantias estáticas (leitura de fonte):
 * 72px sem resquício de 76px, tooltip `role="tooltip"` com `aria-describedby` e `Escape`,
 * `role="group"` por grupo com separador, `navBadgeCount` no nome acessível e no tooltip,
 * headings i18n dos 8 grupos e a regra registrada no design system (§6 e §9).
 */

const ROOT = resolve(import.meta.dirname, "../..");
const SRC_DIR = join(ROOT, "src");
const ADMIN_DIR = join(ROOT, "src/components/admin");
const DESIGN_SYSTEM_PATH = join(ROOT, "docs/design/design-system.md");
const ADMIN_WIDTH_GUARD_PATH = join(ROOT, "tests/unit/admin-width-guard.test.ts");
const ADMIN_STUDIO_SPEC_PATH = join(ROOT, "tests/e2e/admin-studio.spec.ts");
const ADMIN_NAV_TEST_PATH = join(ROOT, "tests/unit/admin-nav.test.ts");

/** Os 8 headings dos grupos ADMIN/EDITOR fixados pelo FR-001/FR-010. */
const GROUP_HEADINGS = [
  "Visão geral",
  "Conteúdo",
  "Avaliações",
  "Ao Vivo",
  "Site",
  "Comercial",
  "Marketing",
  "Configurações",
] as const;

/** Arquivo-fonte do admin com caminho relativo ao repo. */
interface SourceFile {
  readonly rel: string;
  readonly text: string;
}

/**
 * Lista recursivamente os arquivos de `dir` cuja extensão está em `exts`.
 *
 * @param dir Diretório inicial (absoluto).
 * @param exts Extensões aceitas (ex.: `[".ts", ".tsx"]`).
 * @returns Caminhos absolutos dos arquivos encontrados.
 * @throws Propaga erro de leitura do sistema de arquivos se `dir` não existir.
 * @example
 * walkFiles(join(ROOT, "src"), [".ts", ".tsx"]).length; // > 600
 */
function walkFiles(dir: string, exts: readonly string[]): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walkFiles(full, exts);
    return exts.some((ext) => entry.name.endsWith(ext)) ? [full] : [];
  });
}

/**
 * Lê as fontes `.ts`/`.tsx` dos componentes do Estúdio (`src/components/admin`).
 *
 * @returns Lista `{ rel, text }` com caminho relativo à raiz do repo.
 * @throws Propaga erro de leitura se `src/components/admin` não existir.
 * @example
 * adminSources().filter((s) => s.text.includes('role="group"')); // fontes com role=group
 */
function adminSources(): readonly SourceFile[] {
  return walkFiles(ADMIN_DIR, [".ts", ".tsx"]).map((full) => ({
    rel: relative(ROOT, full).replaceAll("\\", "/"),
    text: readFileSync(full, "utf8"),
  }));
}

/**
 * Extrai o bloco de uma seção numerada do design system (`## <n>. …` até o próximo `## `).
 *
 * @param ds Conteúdo completo de `docs/design/design-system.md`.
 * @param n Número da seção (6 = inventário de componentes, 9 = acessibilidade/performance).
 * @returns Texto da seção (vazio quando ausente).
 * @throws Nunca lança.
 * @example
 * dsSection(ds, 6); // => "## 6. Inventário de Componentes …"
 */
function dsSection(ds: string, n: number): string {
  const start = ds.search(new RegExp(`^## ${n}\\.`, "mu"));
  if (start === -1) return "";
  const next = ds.slice(start + 1).search(/^## \d+\./mu);
  return next === -1 ? ds.slice(start) : ds.slice(start, start + 1 + next);
}

/**
 * Lê o bloco `adminStudio.shell` de um JSON de mensagens sem depender do tipo literal (as
 * chaves novas ainda não existem no vermelho do TDD).
 *
 * @param messages Conteúdo de `messages/pt.json` ou `messages/it.json`.
 * @returns Mapa chave → valor do bloco `adminStudio.shell`.
 * @throws Nunca lança para o JSON versionado.
 * @example
 * shellOf(ptMessages).groupContent; // => "Conteúdo" (após o GREEN)
 */
function shellOf(messages: unknown): Readonly<Record<string, unknown>> {
  return (messages as { readonly adminStudio: { readonly shell: Record<string, unknown> } })
    .adminStudio.shell;
}

describe("UX-14 (spec 0017) — rail colapsado de 72px acessível", () => {
  describe("FR-006: largura do rail (72px, sem 76px)", () => {
    it("FR-006: o rail colapsado usa w-[72px] e o expandido w-[240px]", () => {
      const rail = adminSources().filter(
        (s) => s.text.includes("w-[72px]") && s.text.includes("w-[240px]"),
      );
      expect(rail, "nenhuma fonte do admin com w-[72px] + w-[240px]").not.toHaveLength(0);
    });

    it("FR-006: nenhum resquício de 76px em src/ (comentários inclusos)", () => {
      const offenders = walkFiles(SRC_DIR, [".ts", ".tsx", ".css", ".svg"])
        .filter((file) => readFileSync(file, "utf8").includes("76px"))
        .map((file) => relative(ROOT, file).replaceAll("\\", "/"));
      expect(offenders).toEqual([]);
    });

    it("FR-006: o rail continua sticky, sem rolagem horizontal, e o focusMode força o modo ícone", () => {
      const rail = adminSources().find(
        (s) => s.text.includes("w-[72px]") && s.text.includes("w-[240px]"),
      );
      expect(rail, "fonte do rail não encontrada").toBeDefined();
      expect(rail!.text).toContain("sticky");
      expect(rail!.text).toContain("overflow-x-hidden");
      expect(rail!.text).toMatch(/const collapsed\s*=\s*focusMode\s*(?:\?|\|\|)/u);
    });
  });

  describe("FR-007: tooltip role=tooltip em hover e foco (rail colapsado)", () => {
    const railTooltipSources = (): readonly SourceFile[] =>
      adminSources().filter(
        (s) => s.text.includes('role="tooltip"') && !s.rel.endsWith("HelpTooltip.tsx"),
      );

    it("FR-007: existe tooltip próprio do rail com role=tooltip e os links não usam title nativo", () => {
      expect(
        railTooltipSources().length,
        "nenhum componente do rail com role=\"tooltip\" (além do HelpTooltip)",
      ).toBeGreaterThan(0);
      for (const source of adminSources()) {
        expect(
          source.text,
          `${source.rel} ainda usa title={item.label} no link do rail`,
        ).not.toContain("title={item.label}");
      }
    });

    it("FR-007: o tooltip segue o padrão visual do HelpTooltip do DS", () => {
      const sources = railTooltipSources();
      expect(sources.length, "nenhum tooltip do rail para validar o padrão visual").toBeGreaterThan(0);
      for (const source of sources) {
        for (const token of [
          "bg-[var(--admin-surface)]",
          "border-[var(--admin-border)]",
          "rounded-card",
          "shadow-[var(--admin-shadow-elevated)]",
          "z-50",
          "text-meta",
        ]) {
          expect(source.text, `${source.rel}: tooltip sem ${token}`).toContain(token);
        }
      }
    });

    it("FR-007: abre em hover e foco, liga aria-describedby com id de useId e fecha em mouseleave/blur/Escape", () => {
      const sources = adminSources().filter(
        (s) =>
          !s.rel.endsWith("HelpTooltip.tsx") &&
          (s.text.includes('role="tooltip"') || s.text.includes("aria-describedby")),
      );
      const joined = sources.map((s) => s.text).join("\n");
      expect(sources.length, "nenhuma fonte do rail com role=tooltip/aria-describedby").toBeGreaterThan(0);
      for (const token of ["onMouseEnter", "onMouseLeave", "onFocus", "onBlur", "aria-describedby", "useId("]) {
        expect(joined, `rail sem ${token}`).toContain(token);
      }
      expect(joined).toContain('"Escape"');
      expect(joined).toMatch(/onKeyDown|["']keydown["']/u);
    });
  });

  describe("FR-008: grupos com role=group e separador no rail colapsado", () => {
    it("FR-008: cada grupo é role=group com nome acessível do heading e separador visível", () => {
      const withGroup = adminSources().filter((s) => s.text.includes('role="group"'));
      expect(withGroup.length, "nenhuma fonte com role=\"group\"").toBeGreaterThan(0);
      const joined = withGroup.map((s) => s.text).join("\n");
      expect(joined).toMatch(/role="group"[\s\S]{0,240}aria-label(?:ledby)?=/u);
      expect(joined).toMatch(/aria-label(?:ledby)?=\{[^}]*heading/u);
      expect(joined).toMatch(/border-t|divide-y|<hr/u);
    });

    it("FR-008: o modo ícone não aplica accordion (o colapso de grupo é gated por !collapsed)", () => {
      const rail = adminSources().find(
        (s) => s.text.includes("w-[72px]") && s.text.includes("w-[240px]"),
      );
      expect(rail).toBeDefined();
      expect(rail!.text).toMatch(/!collapsed\s*&&/u);
    });
  });

  describe("FR-009: badge acessível no rail (navBadgeCount)", () => {
    it("FR-009: adminStudio.shell.navBadgeCount existe em pt/it com o ICU plural exato", () => {
      expect(shellOf(ptMessages).navBadgeCount).toBe(
        "{count, plural, one {# pendência} other {# pendências}}",
      );
      expect(shellOf(itMessages).navBadgeCount).toBe(
        "{count, plural, one {# pendenza} other {# pendenze}}",
      );
    });

    it("FR-009: o rail usa navBadgeCount com { count } e compõe 'Rótulo — N pendências'", () => {
      const withBadgeCount = adminSources().filter((s) => s.text.includes("navBadgeCount"));
      expect(withBadgeCount.length, "nenhuma fonte do admin usa navBadgeCount").toBeGreaterThan(0);
      const joined = withBadgeCount.map((s) => s.text).join("\n");
      expect(joined).toMatch(/navBadgeCount["'`]?\s*,\s*\{\s*count/u);
      expect(joined).toMatch(/—\s*\$\{/u);
      // O ponto colorido do badge continua aria-hidden.
      expect(joined).toContain('aria-hidden="true"');
    });
  });

  describe("FR-010: headings i18n dos 8 grupos", () => {
    it("FR-010: os 8 headings existem em pt/it, groupTeaching saiu e o shell lê as 8 chaves", () => {
      const pt = shellOf(ptMessages);
      const it = shellOf(itMessages);
      expect([
        pt.groupOverview,
        pt.groupContent,
        pt.groupAssessments,
        pt.groupLive,
        pt.groupSite,
        pt.groupCommercial,
        pt.groupMarketing,
        pt.groupSettings,
      ]).toEqual([...GROUP_HEADINGS]);
      expect([
        it.groupOverview,
        it.groupContent,
        it.groupAssessments,
        it.groupLive,
        it.groupSite,
        it.groupCommercial,
        it.groupMarketing,
        it.groupSettings,
      ]).toEqual([
        "Panoramica",
        "Contenuti",
        "Valutazioni",
        "Dal Vivo",
        "Sito",
        "Commerciale",
        "Marketing",
        "Impostazioni",
      ]);
      expect(pt).not.toHaveProperty("groupTeaching");
      expect(it).not.toHaveProperty("groupTeaching");

      const shell = readFileSync(join(ADMIN_DIR, "AdminStudioShell.tsx"), "utf8");
      for (const key of [
        "shell.groupOverview",
        "shell.groupContent",
        "shell.groupAssessments",
        "shell.groupLive",
        "shell.groupSite",
        "shell.groupCommercial",
        "shell.groupMarketing",
        "shell.groupSettings",
      ]) {
        expect(shell, `AdminStudioShell sem ${key}`).toContain(key);
      }
      expect(shell).not.toContain("shell.groupTeaching");
    });
  });

  describe("FR-011: design system §6/§9 e guardas atualizadas ao novo menu", () => {
    const ds = readFileSync(DESIGN_SYSTEM_PATH, "utf8");

    it("FR-011: DS §6 atualiza o rail para 240px ↔ 72px", () => {
      const section6 = dsSection(ds, 6);
      expect(section6, "DS §6 ausente").not.toBe("");
      expect(section6).toContain("240px ↔ 72px");
      expect(section6).not.toContain("240px ↔ 76px");
    });

    it("FR-011: DS §9 registra UX-02/UX-14 e aponta as guardas e o e2e", () => {
      const section9 = dsSection(ds, 9);
      expect(section9, "DS §9 ausente").not.toBe("");
      for (const token of [
        "UX-02",
        "UX-14",
        "jp_admin_nav_groups_v2",
        'role="tooltip"',
        'role="group"',
        "72px",
        "tests/unit/ux-14-rail-guard.test.ts",
        "tests/unit/admin-nav-accordion.test.ts",
        "tests/unit/admin-width-guard.test.ts",
        "tests/e2e/admin-nav-rail.spec.ts",
        "tests/e2e/admin-studio.spec.ts",
      ]) {
        expect(section9, `DS §9 sem ${token}`).toContain(token);
      }
      expect(section9).toMatch(/≤\s*7|até 7|máximo de 7/iu);
    });

    it("FR-011: admin-width-guard exige 72px e admin-studio.spec.ts cobre os 8 grupos do menu novo", () => {
      const widthGuard = readFileSync(ADMIN_WIDTH_GUARD_PATH, "utf8");
      expect(widthGuard).toContain("w-[72px]");
      expect(widthGuard).not.toContain("w-[76px]");

      const studioSpec = readFileSync(ADMIN_STUDIO_SPEC_PATH, "utf8");
      for (const heading of GROUP_HEADINGS) {
        expect(studioSpec, `admin-studio.spec.ts sem o grupo ${heading}`).toContain(`"${heading}"`);
      }
      expect(studioSpec).toContain("nav-group-teachingContent");
      expect(studioSpec).not.toContain('nav-group-teaching"');
    });

    it("FR-011: admin-nav.test.ts fixa os 8 grupos (ids) e os headings do FR-010", () => {
      const navTest = readFileSync(ADMIN_NAV_TEST_PATH, "utf8");
      for (const id of ["overview", "teachingContent", "teachingAssessments", "teachingLive", "site", "commercial", "marketing", "settings"]) {
        expect(navTest, `admin-nav.test.ts sem o grupo ${id}`).toContain(`"${id}"`);
      }
      expect(navTest).toContain("groupContent");
      expect(navTest).toContain("navBadgeCount");
    });
  });
});
