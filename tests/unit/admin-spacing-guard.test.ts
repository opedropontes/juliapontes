// Spec: docs/specs/0009-ux-17-espacamento-ratchet.md
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guarda de espaçamento do Estúdio (issue #145 · auditoria UX v3, §3 UX-17):
 * allowlist de passos `{0,1,2,3,4,5,6,8,10}` (= 0 e 4–40px, 8px base / 4px micro) + `auto` em
 * margens; os meios-passos restantes (`0.5/1.5/2.5/3.5` = 2/6/10/14px) vivem sob um ratchet por
 * classe cuja baseline (`HALF_STEP_BASELINE`, dívida `DT-11`) só pode cair.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const ADMIN_COMPONENTS = join(ROOT, "src/components/admin");
const designSystem = readFileSync(join(ROOT, "docs/design/design-system.md"), "utf8");
const dividas = readFileSync(join(ROOT, "docs/planning/dividas-tecnicas.md"), "utf8");

/** Passos dentro da allowlist (0 e 4–40px em múltiplos de 4) — DS §5. */
const ALLOWED_STEPS: ReadonlySet<string> = new Set(["0", "1", "2", "3", "4", "5", "6", "8", "10"]);

/** Meios-passos (2/6/10/14px): proibidos em código novo, tolerados só dentro da baseline. */
const HALF_STEPS: ReadonlySet<string> = new Set(["0.5", "1.5", "2.5", "3.5"]);

/**
 * Ratchet — baseline **exata** por classe dos meios-passos que ainda vivem em
 * `src/components/admin/**` (`DT-11`, 174 ocorrências em 23 classes). Só pode cair: adicionar
 * qualquer meio-passo reprova; remover obriga a baixar o número aqui (decremento obrigatório).
 */
const HALF_STEP_BASELINE: Readonly<Record<string, number>> = {
  "py-1.5": 35,
  "space-y-1.5": 24,
  "mt-0.5": 19,
  "gap-2.5": 17,
  "py-2.5": 11,
  "px-1.5": 10,
  "space-y-0.5": 8,
  "px-3.5": 8,
  "p-3.5": 8,
  "space-y-2.5": 6,
  "py-3.5": 5,
  "pt-0.5": 4,
  "mr-1.5": 4,
  "gap-0.5": 4,
  "p-2.5": 2,
  "p-1.5": 2,
  "space-y-3.5": 1,
  "pt-1.5": 1,
  "pb-1.5": 1,
  "mx-0.5": 1,
  "mt-1.5": 1,
  "mb-1.5": 1,
  "gap-3.5": 1,
};

/**
 * Token de espaçamento: prefixo de variante opcional (`file:`, `sm:`, `hover:`), `!` opcional,
 * utilitário de espaçamento e passo (`0.5`, `4`, `[6px]`, `px`, `auto`). O lookbehind impede
 * tokens vizinhos (`scroll-mt-2`, `max-w-[10px]`) e o lookahead impede sufixos (`py-2.5x`).
 */
const SPACING_TOKEN =
  /(?<![\w-])(?:[a-z][a-z-]*:)*!?(gap-x|gap-y|gap|space-x|space-y|px|py|pt|pb|pl|pr|p|mx|my|mt|mb|ml|mr|ms|me|m)-(\[[^\]]+\]|\d+(?:\.\d+)?|px|auto)(?![\w.-])/gu;

/** Ocorrência de token de espaçamento extraída de um texto. */
interface TokenHit {
  /** Trecho casado, com variante (`file:px-2.5`) ou sem (`gap-1.5`). */
  readonly raw: string;
  /** Classe base sem variante (`px-2.5`, `gap-1.5`) — chave do ratchet. */
  readonly base: string;
  /** Passo: `"0.5"`, `"4"`, `"[6px]"`, `"px"` ou `"auto"`. */
  readonly step: string;
}

/** Arquivo-fonte do Estúdio (`.ts`/`.tsx`). */
interface AdminSource {
  readonly file: string;
  readonly source: string;
}

/** Token de espaçamento com a posição no arquivo. */
interface LocatedToken extends TokenHit {
  readonly file: string;
  readonly line: number;
}

/**
 * Lê recursivamente os arquivos `.ts`/`.tsx` de `src/components/admin/**`.
 *
 * @returns Pares caminho relativo (`src/components/admin/…`) + conteúdo textual.
 * @throws Propaga erro do sistema de arquivos quando o diretório não existe.
 * @example
 * collectAdminSources().length; // => 133+ arquivos
 */
function collectAdminSources(): AdminSource[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) return walk(full);
      return /\.(?:ts|tsx)$/u.test(entry.name) ? [full] : [];
    });

  return walk(ADMIN_COMPONENTS).map((abs) => ({
    file: relative(ROOT, abs).replaceAll("\\", "/"),
    source: readFileSync(abs, "utf8"),
  }));
}

/**
 * Extrai os tokens de espaçamento de um texto, classificando utilitário e passo.
 *
 * @param text Linha ou trecho de JSX/TS (ex.: `className="gap-2 py-0.5"`).
 * @returns Lista de `{ raw, base, step }` na ordem de aparição.
 * @throws Nunca lança — texto vazio devolve lista vazia.
 * @example
 * extractSpacingTokens('file:px-2.5 sm:p-7').map((t) => t.base); // => ["px-2.5", "p-7"]
 */
function extractSpacingTokens(text: string): TokenHit[] {
  const regex = new RegExp(SPACING_TOKEN.source, "gu");
  return [...text.matchAll(regex)].map((match) => {
    const utility = match[1] ?? "";
    const step = match[2] ?? "";
    return { raw: match[0], base: `${utility}-${step}`, step };
  });
}

/**
 * Todos os tokens de espaçamento de `src/components/admin/**`, com arquivo e linha.
 *
 * @returns Lista de tokens localizados.
 * @throws Propaga erro do sistema de arquivos (ver `collectAdminSources`).
 * @example
 * spacingTokens().some((t) => t.step === "2.5"); // => false depois da migração
 */
function spacingTokens(): LocatedToken[] {
  return collectAdminSources().flatMap(({ file, source }) =>
    source.split("\n").flatMap((line, index) =>
      extractSpacingTokens(line).map((hit) => ({ ...hit, file, line: index + 1 })),
    ),
  );
}

/**
 * Passos fora da allowlist de espaçamento (inteiros como `7`/`9`/`12`, arbitrários `[6px]` ou
 * `px`). Meios-passos não entram aqui — eles são governados pelo ratchet.
 *
 * @param step Passo extraído do token (`"7"`, `"[6px]"`, `"2.5"`…).
 * @returns `true` quando o passo não está na allowlist nem é meio-passo/`auto`.
 * @throws Nunca lança.
 * @example
 * offAllowlist("7"); // => true
 * offAllowlist("2.5"); // => false (ratchet)
 */
function offAllowlist(step: string): boolean {
  return !ALLOWED_STEPS.has(step) && !HALF_STEPS.has(step) && step !== "auto";
}

/**
 * Conta os meios-passos por classe base (`py-1.5`, `space-y-1.5`, …).
 *
 * @param tokens Tokens extraídos do Estúdio (com ou sem posição).
 * @returns Mapa classe → contagem (somente meios-passos).
 * @throws Nunca lança.
 * @example
 * countHalfSteps(extractSpacingTokens("py-1.5 px-4 gap-1.5")).get("py-1.5"); // => 1
 */
function countHalfSteps(tokens: readonly TokenHit[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { base, step } of tokens) {
    if (!HALF_STEPS.has(step)) continue;
    counts.set(base, (counts.get(base) ?? 0) + 1);
  }
  return counts;
}

/**
 * Compara a contagem atual de meios-passos com a baseline do ratchet (por classe).
 *
 * @param current Contagem atual por classe base.
 * @param baseline Baseline exata por classe (`HALF_STEP_BASELINE`).
 * @returns Lista de problemas; vazia quando cada classe está exatamente na baseline.
 * @throws Nunca lança.
 * @example
 * ratchetProblems(new Map([["py-1.5", 36]]), { "py-1.5": 35 }).length; // => 1 (aumento)
 */
function ratchetProblems(
  current: ReadonlyMap<string, number>,
  baseline: Readonly<Record<string, number>>,
): string[] {
  const problems: string[] = [];
  const classes = new Set([...Object.keys(baseline), ...current.keys()]);
  for (const cls of [...classes].sort()) {
    const expected = baseline[cls] ?? 0;
    const actual = current.get(cls) ?? 0;
    if (actual > expected) {
      problems.push(
        `${cls}: ${actual} > baseline ${expected} — meio-passo não pode aumentar; use a allowlist {0,1,2,3,4,5,6,8,10}`,
      );
    } else if (actual < expected) {
      problems.push(
        `${cls}: ${actual} < baseline ${expected} — decremento obrigatório: baixe HALF_STEP_BASELINE em tests/unit/admin-spacing-guard.test.ts`,
      );
    }
  }
  return problems;
}

describe("UX-17 — allowlist documentada no DS (FR-001)", () => {
  // FR-001
  it("design-system.md §5 documenta a allowlist {0..10}, a regra para cima, o ratchet e DT-11", () => {
    const start = designSystem.indexOf("## 5.");
    expect(start, "seção 5 do DS ausente").toBeGreaterThanOrEqual(0);
    const section5 = designSystem.slice(start, designSystem.indexOf("## 6.", start));

    expect(section5, "allowlist de passos").toContain("{0, 1, 2, 3, 4, 5, 6, 8, 10}");
    expect(section5, "regra de arredondamento para cima").toMatch(/0\.5→1/u);
    expect(section5, "guarda do ratchet").toContain("tests/unit/admin-spacing-guard.test.ts");
    expect(section5, "dívida técnica").toContain("DT-11");
    expect(section5, "baseline total").toContain("174");
  });
});

describe("UX-17 — passos fora da allowlist (FR-002)", () => {
  // FR-002
  it("nenhum token de espaçamento usa passo fora da allowlist (7/9/12, [..] ou px)", () => {
    const offenders = spacingTokens()
      .filter(({ step }) => offAllowlist(step))
      .map(({ file, line, raw }) => `${file}:${line}: ${raw}`);
    expect(offenders, "passos 7/9/12, arbitrários e px são proibidos — use {0,1,2,3,4,5,6,8,10}").toEqual(
      [],
    );
  });

  // FR-002
  it("o extrator reconhece variantes e ignora tokens vizinhos (scroll-mt-2, max-w-[10px])", () => {
    const hits = extractSpacingTokens(
      'className="file:px-2.5 sm:p-7 gap-2 py-0.5 scroll-mt-2 max-w-[10px] mx-auto space-y-1.5 p-[6px]"',
    );
    expect(hits.map((hit) => hit.base)).toEqual([
      "px-2.5",
      "p-7",
      "gap-2",
      "py-0.5",
      "mx-auto",
      "space-y-1.5",
      "p-[6px]",
    ]);
    expect(hits[0]?.raw, "variante preservada no trecho casado").toBe("file:px-2.5");
  });

  // FR-002
  it("reprova p-7, pl-9, pl-12, p-[6px] e gap-px; aceita a allowlist e os meios-passos do ratchet", () => {
    for (const step of ["7", "9", "12", "[6px]", "px"]) {
      expect(offAllowlist(step), `deveria reprovar passo ${step}`).toBe(true);
    }
    for (const step of ["0", "1", "2", "3", "4", "5", "6", "8", "10", "auto"]) {
      expect(offAllowlist(step), `deveria aceitar passo ${step}`).toBe(false);
    }
    for (const step of ["0.5", "1.5", "2.5", "3.5"]) {
      expect(offAllowlist(step), `meio-passo ${step} é governado pelo ratchet`).toBe(false);
    }
  });
});

describe("UX-17 — meios-passos migrados (FR-003)", () => {
  // FR-003
  it("gap-1.5, py-0.5 e px-2.5 foram zerados (218 ocorrências migradas)", () => {
    const counts = countHalfSteps(spacingTokens());
    expect(counts.get("gap-1.5") ?? 0, "gap-1.5 → gap-2").toBe(0);
    expect(counts.get("py-0.5") ?? 0, "py-0.5 → py-1").toBe(0);
    expect(counts.get("px-2.5") ?? 0, "px-2.5/file:px-2.5 → px-3/file:px-3").toBe(0);
    const variantHalves = spacingTokens().filter(
      ({ raw, step }) => raw.includes(":") && HALF_STEPS.has(step),
    );
    expect(variantHalves, "nenhuma variante de meio-passo restante").toEqual([]);
  });

  // FR-003
  it("o total de meios-passos caiu de 392 para 174 (restante = DT-11)", () => {
    const counts = countHalfSteps(spacingTokens());
    const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
    expect(total, "baseline total do ratchet").toBe(174);
    expect(Object.values(HALF_STEP_BASELINE).reduce((sum, n) => sum + n, 0)).toBe(174);
  });
});

describe("UX-17 — ratchet por classe (FR-004)", () => {
  // FR-004
  it("cada classe meio-passo está exatamente na baseline (só pode cair)", () => {
    expect(ratchetProblems(countHalfSteps(spacingTokens()), HALF_STEP_BASELINE)).toEqual([]);
  });

  // FR-004
  it("o ratchet reprova aumento, exige decremento da baseline e aceita a baseline exata", () => {
    expect(ratchetProblems(new Map([["py-1.5", 36]]), { "py-1.5": 35 })).toEqual([
      expect.stringContaining("py-1.5: 36 > baseline 35"),
    ]);
    expect(ratchetProblems(new Map([["py-1.5", 34]]), { "py-1.5": 35 })).toEqual([
      expect.stringContaining("decremento obrigatório"),
    ]);
    expect(ratchetProblems(new Map([["py-1.5", 35]]), { "py-1.5": 35 })).toEqual([]);
    expect(ratchetProblems(new Map([["gap-1.5", 1]]), {})).toHaveLength(1);
    expect(ratchetProblems(new Map(), { "py-1.5": 35 })).toHaveLength(1);
  });

  // FR-004
  it("a baseline cobre 23 classes e total 174", () => {
    expect(Object.keys(HALF_STEP_BASELINE)).toHaveLength(23);
    expect(Object.values(HALF_STEP_BASELINE).reduce((sum, n) => sum + n, 0)).toBe(174);
  });

  // FR-004
  it("DT-11 registrada em dividas-tecnicas.md com contagem e gatilho de pagamento", () => {
    const row = dividas.split("\n").find((line) => line.includes("**DT-11**")) ?? "";
    expect(row, "linha DT-11 ausente").not.toBe("");
    expect(row).toContain("174");
    expect(row).toContain("tests/unit/admin-spacing-guard.test.ts");
    expect(row).toContain("UX-17");
    expect(row).toContain("Issue #145");
  });
});
