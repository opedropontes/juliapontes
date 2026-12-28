import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC_ROOT = resolve(import.meta.dirname, "../../src");
const LOGGER_FILE = "infrastructure/logging/logger.ts";
const CONSOLE_CALL_TEXT =
  /\bconsole\s*\.\s*(?:log|info|warn|error|debug|trace|table|dir|assert|count|time|timeEnd|group|groupCollapsed|groupEnd)\b/u;

interface SourceEntry {
  readonly rel: string;
  readonly source: string;
}

/** Percorre `src/` recursivamente coletando os fontes `.ts`/`.tsx` com caminho relativo em barras normais. */
function collectSourceFiles(dir: string): SourceEntry[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(full);
    if (!entry.name.endsWith(".ts") && !entry.name.endsWith(".tsx")) return [];
    return [{ rel: relative(SRC_ROOT, full).replaceAll("\\", "/"), source: readFileSync(full, "utf8") }];
  });
}

/**
 * Distingue uso real do global `console` (ex.: `console.log`) de um nome de propriedade
 * (`{ console: 1 }`, `obj.console`) no AST TypeScript.
 */
function isConsoleUsage(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent)) return parent.expression === node;
  if (ts.isElementAccessExpression(parent)) return parent.expression === node;
  if (
    ts.isPropertyAssignment(parent) ||
    ts.isPropertySignature(parent) ||
    ts.isPropertyDeclaration(parent) ||
    ts.isMethodDeclaration(parent)
  ) {
    return parent.name !== node;
  }
  return true;
}

/** Linhas (`arquivo:linha`) onde o identificador `console` é usado de verdade — ignora comentários e strings. */
function consoleUsages(file: SourceEntry): string[] {
  const parsed = ts.createSourceFile(file.rel, file.source, ts.ScriptTarget.Latest, true);
  const hits: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && node.text === "console" && isConsoleUsage(node)) {
      const { line } = parsed.getLineAndCharacterOfPosition(node.getStart(parsed));
      hits.push(`${file.rel}:${line + 1}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  return hits;
}

const files = collectSourceFiles(SRC_ROOT);

/** Lê um arquivo de `src/` pelo caminho relativo; falha o teste se ele sumir. */
function read(rel: string): string {
  const entry = files.find((file) => file.rel === rel);
  if (!entry) throw new Error(`arquivo ausente em src/: ${rel}`);
  return entry.source;
}

/**
 * Guarda estática da issue #72 (Squad Audit 26/12 — infra #4/§6):
 * - existe um logger JSON único em `src/infrastructure/logging/logger.ts`;
 * - `src/` não tem nenhum `console.*` cru (só o próprio logger pode);
 * - worker, rota, adaptadores e serviços passam pelo logger (ninguém fica mudo nem volta ao console).
 */
describe("logs estruturados: 0 console.* cru em src/ (juliapontes#72)", () => {
  it("o logger JSON único existe em src/infrastructure/logging/logger.ts e lê LOG_LEVEL", () => {
    expect(existsSync(join(SRC_ROOT, LOGGER_FILE))).toBe(true);
    const source = read(LOGGER_FILE);
    expect(source).toContain("JSON.stringify");
    expect(source).toContain("LOG_LEVEL");
    expect(existsSync(join(SRC_ROOT, "domain/ports/logger.port.ts"))).toBe(true);
  });

  it("0 console.* em src/ (AST: ignora comentários/strings; exceto o próprio logger)", () => {
    const offenders = files.filter((file) => file.rel !== LOGGER_FILE).flatMap(consoleUsages);
    expect(offenders).toEqual([]);
  });

  it("0 ocorrência textual de console.log/info/warn/error em src/ fora do logger (pega até @example)", () => {
    const offenders = files
      .filter((file) => file.rel !== LOGGER_FILE && CONSOLE_CALL_TEXT.test(file.source))
      .map((file) => file.rel);
    expect(offenders).toEqual([]);
  });

  it("worker, rota e adaptadores emitem pelo logger (não ficam mudos)", () => {
    const callSites = [
      "worker/index.ts",
      "infrastructure/http/route-handler.ts",
      "infrastructure/ai-tutor/multi-provider-ai.adapter.ts",
      "infrastructure/email/resend-email.adapter.ts",
      "infrastructure/db/seed-content.ts",
    ];
    for (const file of callSites) {
      expect(read(file), file).toMatch(/logger\.(debug|info|warn|error)\(/u);
    }
    expect(read("worker/index.ts")).toContain('from "@/infrastructure/logging/logger"');
    expect(read("infrastructure/http/route-handler.ts")).toContain(
      'from "@/infrastructure/logging/logger"',
    );
  });

  it("serviços de src/application recebem LoggerPort por injeção (sem importar infrastructure)", () => {
    const services = [
      "application/booking/booking.service.ts",
      "application/notifications/outbox-processor.service.ts",
    ];
    for (const file of services) {
      const source = read(file);
      expect(source, file).toMatch(/readonly logger: LoggerPort;/u);
      expect(source, file).toContain('from "@/domain/ports/logger.port"');
      expect(source, file).not.toMatch(/@\/infrastructure\//u);
      expect(source, file).toMatch(/this\.deps\.logger\.(warn|error)\(/u);
    }
  });

  it("o container de booking compõe o logger a partir do env validado (LOG_LEVEL)", () => {
    const container = read("infrastructure/bootstrap/booking.container.ts");
    expect(container).toContain("createLogger");
    expect(container).toContain("level: env.LOG_LEVEL");
  });
});
