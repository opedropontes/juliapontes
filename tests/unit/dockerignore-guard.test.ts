import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const DOCKERIGNORE = readFileSync(resolve(ROOT, ".dockerignore"), "utf8");

/** Regra normalizada do `.dockerignore` (linha `!` → `negate: true`). */
interface IgnoreRule {
  readonly pattern: string;
  readonly negate: boolean;
}

/**
 * Converte o conteúdo do `.dockerignore` em regras ordenadas (o último match vence).
 *
 * @param source - Conteúdo bruto do `.dockerignore`.
 * @returns Regras na ordem do arquivo; comentários (`#`) e linhas vazias são descartados.
 * @throws Nunca lança — entradas inválidas viram apenas regras sem match.
 *
 * @example parseIgnoreRules("tests\n!docs/design/tokens.css\n");
 */
function parseIgnoreRules(source: string): IgnoreRule[] {
  return source
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
    .map((line) =>
      line.startsWith("!")
        ? { pattern: line.slice(1).trim(), negate: true }
        : { pattern: line, negate: false },
    );
}

/**
 * Converte um padrão do `.dockerignore` em RegExp ancorada (`*` = um segmento, `**` = qualquer profundidade).
 *
 * @param pattern - Padrão no estilo Docker (`tests`, `docs/*`, `*.har`, `.env.*`).
 * @returns RegExp ancorada em `^...$`.
 * @throws Lança `SyntaxError` apenas se o padrão gerar expressão inválida (não ocorre com os padrões suportados).
 *
 * @example patternToRegExp("docs/*").test("docs/adr"); // => true
 */
function patternToRegExp(pattern: string): RegExp {
  const normalized = pattern.replace(/^\.\//u, "").replace(/\/+$/u, "");
  let body = "";
  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized.charAt(index);
    if (char === "*") {
      if (normalized.charAt(index + 1) === "*") {
        body += ".*";
        index += 1;
      } else {
        body += "[^/]*";
      }
    } else if (char === "?") {
      body += "[^/]";
    } else {
      body += char.replace(/[.+^${}()|[\]\\]/gu, "\\$&");
    }
  }
  return new RegExp(`^${body}$`, "u");
}

/**
 * Avalia se um caminho relativo à raiz do contexto Docker fica de fora do build context.
 *
 * Segue a semântica do Docker: regras em ordem (último match vence), diretório excluído
 * exclui os descendentes e `!padrão` re-inclui o caminho (ex.: `docs/*` + `!docs/design/tokens.css`).
 *
 * @param rules - Regras de `parseIgnoreRules`.
 * @param path - Caminho relativo em estilo POSIX, sem barra inicial.
 * @returns `true` quando o caminho é excluído do contexto de build.
 * @throws Nunca lança.
 *
 * @example isIgnored(parseIgnoreRules(".env.*\n!.env.example"), ".env.local"); // => true
 */
function isIgnored(rules: readonly IgnoreRule[], path: string): boolean {
  const segments = path.split("/");
  const prefixes = segments.map((_, index) => segments.slice(0, index + 1).join("/"));
  let excluded = false;
  for (const rule of rules) {
    const regex = patternToRegExp(rule.pattern);
    const matches = prefixes.some((prefix) => regex.test(prefix));
    if (matches) excluded = !rule.negate;
  }
  return excluded;
}

/**
 * Guarda do `.dockerignore` (issue #65 — infra Dia 2): o contexto de build da imagem
 * não deve carregar testes, uploads locais, migrações (que não rodam dentro da imagem)
 * nem relatórios; e precisa preservar `docs/design/tokens.css` (importado por
 * `src/app/globals.css` no `npm run build`, issue #51).
 */
describe(".dockerignore — contexto de build enxuto (issue #65)", () => {
  const rules = parseIgnoreRules(DOCKERIGNORE);

  it("exclui tests/, .local-storage/, drizzle/ e relatórios/artefatos locais", () => {
    const excluded = [
      "tests",
      "tests/unit/foo.test.ts",
      "tests/integration/health-db.integration.test.ts",
      "tests/e2e/home.spec.ts",
      ".local-storage",
      ".local-storage/lms-submissions/submission.pdf",
      "drizzle",
      "drizzle/0012_lgpd_age_gate_and_retention_purge.sql",
      "drizzle/meta/_journal.json",
      "drizzle.config.ts",
      "coverage/index.html",
      "playwright-report/index.html",
      "test-results/.last-run.json",
      "session.har",
      "tsconfig.tsbuildinfo",
      "node_modules/next/package.json",
      ".next/standalone/server.js",
      ".github/workflows/ci.yml",
    ];
    for (const path of excluded) {
      expect(isIgnored(rules, path), `${path} deveria ficar fora do contexto de build`).toBe(true);
    }
  });

  it("mantém no contexto o que o build e os runtimes precisam (sem regredir !docs/design/tokens.css)", () => {
    const included = [
      "docs/design/tokens.css",
      "src/app/globals.css",
      "src/worker/index.ts",
      "package.json",
      "package-lock.json",
      "tsconfig.json",
      "next.config.ts",
      "public/favicon.ico",
      ".env.example",
      "Dockerfile",
    ];
    for (const path of included) {
      expect(isIgnored(rules, path), `${path} deveria entrar no contexto de build`).toBe(false);
    }
  });

  it("mantém .env e docs não-tokens fora do contexto, sem bloquear .env.example", () => {
    const excluded = [
      ".env",
      ".env.local",
      ".env.production",
      "docs/adr/0007-infraestrutura-oci-arm64-coolify-cloudflare-uptimerobot.md",
      "docs/design/design-system.md",
      "docs/handoffs/fase-02-scaffold-tecnico.md",
      "npm-debug.log",
    ];
    for (const path of excluded) {
      expect(isIgnored(rules, path), `${path} deveria ficar fora do contexto de build`).toBe(true);
    }
    expect(isIgnored(rules, ".env.example")).toBe(false);
  });
});
