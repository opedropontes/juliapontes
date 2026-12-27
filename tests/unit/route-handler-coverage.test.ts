import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const API_DIR = join(REPO_ROOT, "src/app/api");
const HTTP_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);

function listRouteFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) listRouteFiles(full, acc);
    else if (entry.name === "route.ts") acc.push(full);
  }
  return acc;
}

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
}

const routeFiles = listRouteFiles(API_DIR).sort();

describe("Cobertura do wrapper de rotas e casts de query (juliapontes#39)", () => {
  it("encontra as rotas de API do projeto", () => {
    expect(routeFiles.length).toBeGreaterThanOrEqual(100);
  });

  it("todo Route Handler HTTP é exportado via withRouteHandler (nenhuma exceção escapa sem envelope)", () => {
    const unwrapped: string[] = [];
    let wrappedCount = 0;

    for (const file of routeFiles) {
      const sf = parse(file);
      for (const stmt of sf.statements) {
        const modifiers = ts.canHaveModifiers(stmt) ? ts.getModifiers(stmt) : undefined;
        const isExported =
          modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;
        if (!isExported) continue;

        if (ts.isFunctionDeclaration(stmt) && stmt.name && HTTP_METHODS.has(stmt.name.text)) {
          unwrapped.push(`${relative(REPO_ROOT, file)}:${stmt.name.text} (function)${stmt.getStart(sf)}`);
        }

        if (ts.isVariableStatement(stmt)) {
          for (const decl of stmt.declarationList.declarations) {
            if (!ts.isIdentifier(decl.name) || !HTTP_METHODS.has(decl.name.text)) continue;
            const init = decl.initializer;
            const isWrapped =
              init !== undefined &&
              ts.isCallExpression(init) &&
              ts.isIdentifier(init.expression) &&
              init.expression.text === "withRouteHandler";
            if (isWrapped) wrappedCount += 1;
            else unwrapped.push(`${relative(REPO_ROOT, file)}:${decl.name.text}`);
          }
        }
      }
    }

    expect(unwrapped).toEqual([]);
    expect(wrappedCount).toBeGreaterThanOrEqual(139);
  });

  it("nenhum cast de string de query string sem validação Zod nas rotas", () => {
    const offenders: string[] = [];
    const QUERY_CAST_SOURCE = /searchParams|\bsp\.get\(|\.get\(\s*["'][^"']+["']\s*\)/u;

    for (const file of routeFiles) {
      const sf = parse(file);
      const visit = (node: ts.Node): void => {
        if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
          const source = node.expression.getText(sf);
          if (QUERY_CAST_SOURCE.test(source)) {
            const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
            offenders.push(
              `${relative(REPO_ROOT, file)}:${line + 1} → ${node.getText(sf).slice(0, 140)}`,
            );
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }

    expect(offenders).toEqual([]);
  });
});
