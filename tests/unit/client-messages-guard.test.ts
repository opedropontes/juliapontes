import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type { AbstractIntlMessages } from "next-intl";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";
import {
  ADMIN_CLIENT_NAMESPACES,
  ADMIN_ONLY_CLIENT_NAMESPACES,
  PUBLIC_CLIENT_NAMESPACES,
  pickMessages,
} from "@/i18n/client-messages";

/**
 * Guardas do filtro de mensagens enviadas ao cliente (`next-intl`, follow-up do
 * diagnóstico de TBT de `/pt`, juliapontes#76).
 *
 * O layout `[locale]` enviava o dicionário completo (30 namespaces / ~86 KB) no payload
 * RSC de toda página. O cliente só precisa dos namespaces lidos por componentes
 * `"use client"` — e rotas admin precisam também de `adminStudio`/`integrations`, que
 * ficam de fora das rotas públicas. Estas guardas falham se:
 * 1. algum componente `"use client"` usar um namespace fora da allowlist da sua árvore;
 * 2. uma chave usada literalmente no cliente não existir em `messages/pt.json` ou `it.json`;
 * 3. a allowlist tiver namespace órfão, inexistente nos dicionários ou vazar namespace
 *    admin para a lista pública;
 * 4. o layout deixar de filtrar as mensagens (voltar a passar `getMessages()` cru).
 */

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const SRC_DIR = join(REPO_ROOT, "src");
const DICTIONARY_NAMESPACES = new Set(Object.keys(ptMessages));

/**
 * Lista recursivamente arquivos `.ts`/`.tsx` de um diretório.
 *
 * @param dir Diretório raiz da varredura.
 * @returns Caminhos absolutos dos arquivos encontrados.
 * @throws Propaga erro de leitura do sistema de arquivos se `dir` não existir.
 * @example
 * collectSourceFiles(join(process.cwd(), "src")).length; // => 300+
 */
function collectSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(fullPath);
    return /\.(?:ts|tsx)$/u.test(entry.name) ? [fullPath] : [];
  });
}

/**
 * Verifica se o arquivo começa com a diretiva `"use client"`.
 *
 * @param sourceFile AST do arquivo.
 * @returns `true` quando a primeira instrução é `"use client"`.
 * @throws Nunca lança.
 * @example
 * const sf = ts.createSourceFile("a.tsx", '"use client";\nexport {};', ts.ScriptTarget.Latest, true);
 * // isUseClientDirective(sf) => true
 */
function isUseClientDirective(sourceFile: ts.SourceFile): boolean {
  const first = sourceFile.statements[0];
  return (
    first !== undefined &&
    ts.isExpressionStatement(first) &&
    ts.isStringLiteral(first.expression) &&
    first.expression.text === "use client"
  );
}

/**
 * Uso de namespaces/chaves de mensagens extraído de um arquivo `"use client"`.
 */
interface ClientMessageUsage {
  /** Namespaces (primeiro segmento) lidos por `useTranslations("…")` ou literais de chave. */
  readonly namespaces: ReadonlySet<string>;
  /** Literais de chave completa (`<namespace>.<caminho>`) usados fora de `useTranslations`. */
  readonly keyLiterals: ReadonlySet<string>;
}

/**
 * Extrai namespaces e chaves de mensagem lidos por um fonte `"use client"`.
 *
 * Reconhece `useTranslations("ns")`/`useTranslations("ns.sub")`, literais de chave
 * completa (`"auth.errors.googleFailed"`) em qualquer expressão e o prefixo de templates
 * (`\`errors.${code}\``). Comentários e JSDoc são ignorados pelo AST.
 *
 * @param relPath Caminho relativo (apenas para diagnóstico/`@example`).
 * @param source Conteúdo do arquivo (TS/TSX).
 * @returns Namespaces e literais de chave encontrados.
 * @throws Nunca lança para fontes TS/TSX válidos.
 * @example
 * scanClientMessageUsage("x.tsx", '"use client";const t=useTranslations("auth");t("errors.generic");')
 * // => { namespaces: Set{"auth","errors"}, keyLiterals: Set{"errors.generic"} }
 */
function scanClientMessageUsage(relPath: string, source: string): ClientMessageUsage {
  const kind = relPath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(relPath, source, ts.ScriptTarget.Latest, true, kind);
  const namespaceArgs = new Set<string>();
  const literals = new Set<string>();

  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "useTranslations"
    ) {
      const arg = node.arguments[0];
      if (arg !== undefined && ts.isStringLiteralLike(arg)) {
        namespaceArgs.add(arg.text);
      }
    }
    if (ts.isStringLiteralLike(node)) {
      const text = node.text;
      const top = text.split(".")[0];
      if (top !== undefined && DICTIONARY_NAMESPACES.has(top) && text.includes(".")) {
        literals.add(text);
      }
    }
    if (ts.isTemplateExpression(node)) {
      const head = node.head.text;
      const top = head.split(".")[0];
      if (top !== undefined && DICTIONARY_NAMESPACES.has(top) && head.includes(".")) {
        literals.add(`${head}…`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);

  const namespaces = new Set<string>();
  for (const arg of namespaceArgs) namespaces.add(arg.split(".")[0] as string);
  const keyLiterals = new Set<string>();
  for (const literal of literals) {
    if (literal.endsWith("…")) {
      namespaces.add(literal.split(".")[0] as string);
      continue;
    }
    if (namespaceArgs.has(literal)) continue;
    namespaces.add(literal.split(".")[0] as string);
    keyLiterals.add(literal);
  }
  return { namespaces, keyLiterals };
}

/**
 * Resolve uma chave pontuada num dicionário de mensagens.
 *
 * @param dictionary Dicionário (ex.: `messages/pt.json`).
 * @param key Chave completa (`"errors.generic"`).
 * @returns O texto da mensagem ou `undefined` se ausente/não for folha de texto.
 * @throws Nunca lança.
 * @example
 * // resolveMessage(ptMessages, "errors.generic") => "Erro inesperado…"
 */
function resolveMessage(dictionary: unknown, key: string): string | undefined {
  let current: unknown = dictionary;
  for (const part of key.split(".")) {
    if (current === null || typeof current !== "object" || !Object.hasOwn(current, part)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "string" ? current : undefined;
}

/**
 * Arquivos `"use client"` do repositório com o uso de mensagens extraído.
 *
 * @returns Lista com caminho relativo (`src/...`), se é árvore admin e uso extraído.
 * @throws Propaga erro de leitura do sistema de arquivos.
 * @example
 * const usages = collectClientUsages(); // => [{ file: "src/components/auth/LoginForm.tsx", … }]
 */
function collectClientUsages(): Array<{
  readonly file: string;
  readonly admin: boolean;
  readonly usage: ClientMessageUsage;
}> {
  const usages: Array<{ file: string; admin: boolean; usage: ClientMessageUsage }> = [];
  for (const path of collectSourceFiles(SRC_DIR)) {
    const source = readFileSync(path, "utf8");
    const sourceFile = ts.createSourceFile(
      path,
      source,
      ts.ScriptTarget.Latest,
      true,
      path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    if (!isUseClientDirective(sourceFile)) continue;
    const file = relative(REPO_ROOT, path).replaceAll("\\", "/");
    usages.push({
      file,
      admin: file.startsWith("src/components/admin/") || file.startsWith("src/app/[locale]/admin/"),
      usage: scanClientMessageUsage(file, source),
    });
  }
  return usages;
}

const clientUsages = collectClientUsages();

describe("pickMessages — filtro de namespaces do NextIntlClientProvider", () => {
  it("mantém somente os namespaces pedidos, preservando as subárvores por referência", () => {
    const auth = { title: "Entrar" };
    const legal = { privacy: "Privacidade" };
    const messages: AbstractIntlMessages = { auth, legal };
    const picked = pickMessages(messages, ["auth"]);

    expect(picked).toEqual({ auth: { title: "Entrar" } });
    expect(picked.auth).toBe(auth);
    expect(picked).not.toHaveProperty("legal");
    expect(messages).toHaveProperty("legal");
  });

  it("ignora namespaces ausentes no dicionário e devolve objeto vazio para lista vazia", () => {
    const messages: AbstractIntlMessages = { auth: { title: "Entrar" } };
    expect(pickMessages(messages, [])).toEqual({});
    expect(pickMessages(messages, ["naoExiste", "auth"])).toEqual({ auth: { title: "Entrar" } });
  });

  it("remove o dicionário admin de rotas públicas e mantém os namespaces públicos reais", () => {
    const picked = pickMessages(ptMessages as AbstractIntlMessages, PUBLIC_CLIENT_NAMESPACES);
    for (const ns of PUBLIC_CLIENT_NAMESPACES) {
      expect(picked, `namespace público ${ns} ausente`).toHaveProperty(ns);
    }
    expect(picked).not.toHaveProperty("adminStudio");
    expect(picked).not.toHaveProperty("integrations");
    expect(picked).not.toHaveProperty("legal");
    expect(picked).not.toHaveProperty("meta");
  });
});

describe("allowlist de mensagens do cliente (src/i18n/client-messages.ts)", () => {
  it("todo namespace da allowlist existe em messages/pt.json e messages/it.json", () => {
    for (const ns of [...PUBLIC_CLIENT_NAMESPACES, ...ADMIN_ONLY_CLIENT_NAMESPACES]) {
      expect(Object.hasOwn(ptMessages, ns), `pt.json sem ${ns}`).toBe(true);
      expect(Object.hasOwn(itMessages, ns), `it.json sem ${ns}`).toBe(true);
    }
  });

  it("a lista admin é a pública mais os namespaces exclusivos, sem sobreposição", () => {
    expect([...ADMIN_CLIENT_NAMESPACES]).toEqual([
      ...PUBLIC_CLIENT_NAMESPACES,
      ...ADMIN_ONLY_CLIENT_NAMESPACES,
    ]);
    const overlap = ADMIN_ONLY_CLIENT_NAMESPACES.filter((ns) =>
      (PUBLIC_CLIENT_NAMESPACES as readonly string[]).includes(ns),
    );
    expect(overlap).toEqual([]);
    expect(PUBLIC_CLIENT_NAMESPACES).not.toContain("adminStudio");
    expect(PUBLIC_CLIENT_NAMESPACES).not.toContain("integrations");
  });

  it("não há namespace órfão: cada item da allowlist é lido por algum componente \"use client\"", () => {
    const publicUsed = new Set(
      clientUsages.filter((entry) => !entry.admin).flatMap((entry) => [...entry.usage.namespaces]),
    );
    const adminUsed = new Set(
      clientUsages.filter((entry) => entry.admin).flatMap((entry) => [...entry.usage.namespaces]),
    );
    expect([...PUBLIC_CLIENT_NAMESPACES].filter((ns) => !publicUsed.has(ns))).toEqual([]);
    expect([...ADMIN_ONLY_CLIENT_NAMESPACES].filter((ns) => !adminUsed.has(ns))).toEqual([]);
  });
});

describe("guarda de namespaces — componentes \"use client\" × allowlist", () => {
  it("nenhum componente \"use client\" público lê namespace fora da allowlist pública", () => {
    const allowed = new Set<string>(PUBLIC_CLIENT_NAMESPACES);
    const violations = clientUsages
      .filter((entry) => !entry.admin)
      .flatMap((entry) =>
        [...entry.usage.namespaces]
          .filter((ns) => !allowed.has(ns))
          .map((ns) => `${entry.file} → ${ns}`),
      );
    expect(violations).toEqual([]);
  });

  it("nenhum componente \"use client\" admin lê namespace fora da allowlist admin", () => {
    const allowed = new Set<string>(ADMIN_CLIENT_NAMESPACES);
    const violations = clientUsages
      .filter((entry) => entry.admin)
      .flatMap((entry) =>
        [...entry.usage.namespaces]
          .filter((ns) => !allowed.has(ns))
          .map((ns) => `${entry.file} → ${ns}`),
      );
    expect(violations).toEqual([]);
  });

  it("toda chave literal usada no cliente existe (como texto) em pt.json e it.json", () => {
    const violations: string[] = [];
    for (const entry of clientUsages) {
      for (const key of entry.usage.keyLiterals) {
        if (resolveMessage(ptMessages, key) === undefined) violations.push(`${entry.file} → pt:${key}`);
        if (resolveMessage(itMessages, key) === undefined) violations.push(`${entry.file} → it:${key}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("o scanner detecta violações: useTranslations(\"<ns>\") e t(\"<ns>.chave\") fora da allowlist", () => {
    const usage = scanClientMessageUsage(
      "src/components/exemplo.tsx",
      '"use client";\nconst t = useTranslations("adminStudio");\nconst u = useTranslations();\nu("integrations.field");\n',
    );
    expect([...usage.namespaces].sort()).toEqual(["adminStudio", "integrations"]);
    expect([...usage.keyLiterals]).toEqual(["integrations.field"]);
  });
});

describe("wiring — layouts filtram as mensagens enviadas ao cliente", () => {
  it("o layout [locale] passa pickMessages(await getMessages(), PUBLIC_CLIENT_NAMESPACES)", () => {
    const layout = readFileSync(join(SRC_DIR, "app/[locale]/layout.tsx"), "utf8");
    expect(layout).toMatch(
      /pickMessages\(\s*await getMessages\(\),\s*PUBLIC_CLIENT_NAMESPACES,?\s*\)/u,
    );
    expect(layout).not.toMatch(/messages=\{\s*await getMessages\(\)\s*\}/u);
  });

  it("o layout admin passa pickMessages(await getMessages(), ADMIN_CLIENT_NAMESPACES)", () => {
    const adminLayout = readFileSync(join(SRC_DIR, "app/[locale]/admin/layout.tsx"), "utf8");
    expect(adminLayout).toMatch(
      /pickMessages\(\s*await getMessages\(\),\s*ADMIN_CLIENT_NAMESPACES,?\s*\)/u,
    );
  });

  it("somente os dois layouts renderizam NextIntlClientProvider (nenhum outro passa dicionário cru)", () => {
    const providers = collectSourceFiles(SRC_DIR)
      .filter((path) => /<NextIntlClientProvider\b/u.test(readFileSync(path, "utf8")))
      .map((path) => relative(REPO_ROOT, path).replaceAll("\\", "/"))
      .sort();
    expect(providers).toEqual(["src/app/[locale]/admin/layout.tsx", "src/app/[locale]/layout.tsx"]);
  });
});
