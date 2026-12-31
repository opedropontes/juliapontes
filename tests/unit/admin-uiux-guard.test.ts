// Spec: docs/specs/0007-ux-04-alturas-controle.md
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guarda de geometria de controle do Estúdio (issue #145 · auditoria UX v3, §3 UX-04):
 * as 11 alturas distintas de controle (`h-[NNpx]`/`min-h-[NNpx]`) viram 3 tokens do DS —
 * `sm` 32px · `md` 40px (padrão) · `lg` 44px (navegação/toque) — e um ratchet impede que
 * alturas cruas voltem a `src/components/admin/**`.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const ADMIN_COMPONENTS = join(ROOT, "src/components/admin");
const tokensCss = readFileSync(join(ROOT, "docs/design/tokens.css"), "utf8");
const designSystem = readFileSync(join(ROOT, "docs/design/design-system.md"), "utf8");
const globalsCss = readFileSync(join(ROOT, "src/app/globals.css"), "utf8");

/** Os 3 tokens de altura de controle do Estúdio (FR-001). */
const CONTROL_HEIGHT_TOKENS: ReadonlyArray<readonly [string, string]> = [
  ["sm", "32px"],
  ["md", "40px"],
  ["lg", "44px"],
];

/** Valores crus tolerados pela auditoria (§3 UX-04); depois da migração o ratchet exige 0. */
const AUDIT_ALLOWED_RAW_PX: ReadonlySet<number> = new Set([32, 40, 44, 48]);

/**
 * Alturas de contêiner (não são controles) — baseline de ratchet: só pode diminuir.
 * Qualquer `h-[NNpx]`/`min-h-[NNpx]` novo fora daqui reprova a guarda.
 */
const CONTAINER_HEIGHT_BASELINE: Readonly<Record<string, number>> = {
  "min-h-[96px]": 2, // Agenda: célula de dia vazia + card de horário
  "min-h-[140px]": 1, // Agenda: coluna do dia
  "min-h-[220px]": 1, // PageEditorDrawer: editor de página
  "min-h-[260px]": 1, // CourseBuilderContextPanel: editor de aula
  "min-h-[280px]": 1, // CourseBuilderContextPanel: estado vazio
  "min-h-[420px]": 1, // EditorialTiptapEditor: editor Tiptap
};

/** `h-[NNpx]` / `min-h-[NNpx]` (ignora `max-h-[…]`, `min-h-[calc(…)]` e afins). */
const RAW_HEIGHT = /(?<![\w-])(min-)?h-\[(\d+)px\]/gu;

interface AdminSource {
  readonly file: string;
  readonly source: string;
}

interface RawHeight {
  readonly file: string;
  readonly line: number;
  readonly raw: string;
  readonly px: number;
}

/**
 * Lê recursivamente os arquivos `.tsx` de `src/components/admin/**`.
 *
 * @returns Pares caminho relativo (`src/components/admin/…`) + conteúdo textual.
 * @throws Propaga erro do sistema de arquivos quando o diretório não existe.
 * @example
 * collectAdminSources().length; // => 1xx
 */
function collectAdminSources(): AdminSource[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) return walk(full);
      return entry.name.endsWith(".tsx") ? [full] : [];
    });

  return walk(ADMIN_COMPONENTS).map((abs) => ({
    file: relative(ROOT, abs).replaceAll("\\", "/"),
    source: readFileSync(abs, "utf8"),
  }));
}

/**
 * Todas as alturas literais `h-[NNpx]`/`min-h-[NNpx]` encontradas nos componentes do Estúdio.
 *
 * @returns Lista com arquivo, linha, classe crua e valor em px.
 * @throws Nunca lança (falhas de leitura já ocorreram em `collectAdminSources`).
 * @example
 * rawHeights().filter((row) => row.px === 34).length; // => 22 (antes da migração)
 */
function rawHeights(): RawHeight[] {
  return collectAdminSources().flatMap(({ file, source }) =>
    source.split("\n").flatMap((line, index) => {
      const regex = new RegExp(RAW_HEIGHT.source, "gu");
      return [...line.matchAll(regex)].map((match) => ({
        file,
        line: index + 1,
        raw: match[0],
        px: Number(match[2]),
      }));
    }),
  );
}

describe("UX-04 — tokens de altura de controle (FR-001)", () => {
  // FR-001
  it("tokens.css declara exatamente 3 tokens --spacing-control-* (sm 32 · md 40 · lg 44)", () => {
    const declared = [
      ...tokensCss.matchAll(/--spacing-control-([a-z0-9-]+)\s*:\s*([^;]+);/gu),
    ].map((match) => [match[1] ?? "", (match[2] ?? "").trim()]);

    expect(declared, "um quarto token --spacing-control-* reprova a guarda").toHaveLength(3);
    expect(declared).toEqual(CONTROL_HEIGHT_TOKENS);
  });

  // FR-001
  it("design-system.md documenta os 3 tokens e os utilitários min-h-control-*", () => {
    for (const [name] of CONTROL_HEIGHT_TOKENS) {
      expect(designSystem, `--spacing-control-${name}`).toContain(`--spacing-control-${name}`);
      expect(designSystem, `min-h-control-${name}`).toContain(`min-h-control-${name}`);
    }
  });
});

describe("UX-04 — controles do Estúdio usam os tokens (FR-002)", () => {
  // FR-002
  it("nenhum controle usa altura crua fora de {32,40,44,48} (só a allowlist de contêineres)", () => {
    const offenders = rawHeights()
      .filter(({ raw, px }) => !AUDIT_ALLOWED_RAW_PX.has(px) && !(raw in CONTAINER_HEIGHT_BASELINE))
      .map(({ file, line, raw }) => `${file}:${line}: ${raw}`);
    expect(offenders).toEqual([]);
  });

  // FR-002
  it("ratchet: altura crua de controle = 0 e contêineres não crescem acima da baseline", () => {
    const raw = rawHeights();
    const rawControls = raw
      .filter(({ px }) => AUDIT_ALLOWED_RAW_PX.has(px))
      .map(({ file, line, raw: cls }) => `${file}:${line}: ${cls}`);
    expect(rawControls, "use min-h-control-*/h-control-* em vez de altura crua").toEqual([]);

    const counts = new Map<string, number>();
    for (const { raw: cls } of raw) counts.set(cls, (counts.get(cls) ?? 0) + 1);
    for (const [tag, baseline] of Object.entries(CONTAINER_HEIGHT_BASELINE)) {
      expect(counts.get(tag) ?? 0, `${tag} acima da baseline (${baseline})`).toBeLessThanOrEqual(
        baseline,
      );
    }
  });

  // FR-002
  it("os tokens são usados de fato no Estúdio (sm, md e lg, ≥ 100 controles)", () => {
    const usage = collectAdminSources().flatMap(({ source }) => [
      ...source.matchAll(/(?<![\w-])(?:min-)?h-control-(sm|md|lg)\b/gu),
    ]);
    expect(usage.length).toBeGreaterThanOrEqual(100);
    for (const [name] of CONTROL_HEIGHT_TOKENS) {
      expect(
        usage.some((match) => match[0].includes(`control-${name}`)),
        `sem uso de control-${name}`,
      ).toBe(true);
    }
  });
});

describe("UX-04 — CSS compartilhado do Estúdio (FR-003)", () => {
  // FR-003
  it(".jp-toolbar-select usa height: var(--spacing-control-md), sem altura literal", () => {
    const start = globalsCss.indexOf(".jp-toolbar-select {");
    expect(start, "bloco .jp-toolbar-select ausente em globals.css").toBeGreaterThanOrEqual(0);
    const block = globalsCss.slice(start, globalsCss.indexOf("}", start));
    expect(block).toMatch(/height:\s*var\(--spacing-control-md\);/u);
    expect(block).not.toMatch(/height:\s*\d+px/u);
  });
});
