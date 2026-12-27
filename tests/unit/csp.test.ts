import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import {
  buildContentSecurityPolicy,
  createCspNonce,
  CSP_NONCE_HEADER,
} from "@/infrastructure/security/csp";

// O middleware real do next-intl importa `next/server` sem extensão (ESM nativo),
// que o Vitest Node não resolve; aqui ele é substituído por um equivalente mínimo
// (next() preservando request headers e redirect de `/`) — o fluxo real é coberto no E2E.
vi.mock("next-intl/middleware", async () => {
  const { NextResponse } = await import("next/server");
  return {
    default: () => (request: NextRequest) => {
      if (request.nextUrl.pathname === "/") {
        return NextResponse.redirect(new URL("/pt", request.url));
      }
      return NextResponse.next({ request: { headers: request.headers } });
    },
  };
});

import { proxy } from "@/proxy";

/**
 * Extrai o valor de uma diretiva CSP (`directive valor`) do cabeçalho.
 *
 * @param csp Cabeçalho Content-Security-Policy completo.
 * @param name Nome da diretiva (ex.: `script-src`).
 * @returns Valor da diretiva ou `undefined` se ausente.
 * @throws Nunca lança.
 *
 * @example directiveValue("default-src 'self'; script-src 'self'", "script-src"); // => "'self'"
 */
function directiveValue(csp: string, name: string): string | undefined {
  return csp
    .split(";")
    .map((part) => part.trim())
    .find((part) => part === name || part.startsWith(`${name} `))
    ?.slice(name.length)
    .trim();
}

/**
 * Extrai o nonce da diretiva `script-src` de um cabeçalho CSP.
 *
 * @param csp Cabeçalho Content-Security-Policy.
 * @returns Nonce em base64 ou `null` se não houver.
 * @throws Nunca lança.
 *
 * @example extractNonce("script-src 'self' 'nonce-abc'"); // => "abc"
 */
function extractNonce(csp: string): string | null {
  const scriptSrc = directiveValue(csp, "script-src") ?? "";
  return /'nonce-([^']+)'/.exec(scriptSrc)?.[1] ?? null;
}

describe("CSP com nonce por requisição (issue #29)", () => {
  it("gera nonce aleatório em base64 compatível com o parser do Next.js", () => {
    const first = createCspNonce();
    const second = createCspNonce();

    expect(first).toMatch(/^[A-Za-z0-9+/_-]+={0,2}$/);
    expect(first.length).toBeGreaterThanOrEqual(16);
    expect(first).not.toBe(second);
  });

  it("rejeita nonce fora da gramática base64 (defesa contra injeção de diretivas)", () => {
    expect(() =>
      buildContentSecurityPolicy({ nonce: "abc'; script-src *", isDev: false }),
    ).toThrow(TypeError);
  });

  it("produção: script-src usa nonce + strict-dynamic e nunca 'unsafe-inline'", () => {
    const nonce = "abc123+/xyz=";
    const csp = buildContentSecurityPolicy({ nonce, isDev: false });
    const scriptSrc = directiveValue(csp, "script-src") ?? "";

    expect(scriptSrc).toContain(`'nonce-${nonce}'`);
    expect(scriptSrc).toContain("'strict-dynamic'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
    expect(scriptSrc).toContain("https://challenges.cloudflare.com");
    expect(scriptSrc.startsWith("'self'")).toBe(true);

    expect(directiveValue(csp, "default-src")).toBe("'self'");
    expect(directiveValue(csp, "object-src")).toBe("'none'");
    expect(directiveValue(csp, "base-uri")).toBe("'self'");
    expect(directiveValue(csp, "frame-ancestors")).toBe("'none'");
    expect(directiveValue(csp, "form-action")).toBe("'self'");
    expect(directiveValue(csp, "img-src")).toBe("'self' data: blob:");
    expect(directiveValue(csp, "font-src")).toBe("'self'");
  });

  it("mantém 'unsafe-inline' apenas em style-src (atributos style do React)", () => {
    const csp = buildContentSecurityPolicy({ nonce: "n", isDev: false });
    expect(directiveValue(csp, "style-src")).toBe("'self' 'unsafe-inline'");
  });

  it("desenvolvimento: adiciona 'unsafe-eval' em scripts e ws/wss em connect-src, sem 'unsafe-inline'", () => {
    const csp = buildContentSecurityPolicy({ nonce: "n", isDev: true });
    const scriptSrc = directiveValue(csp, "script-src") ?? "";
    const connectSrc = directiveValue(csp, "connect-src") ?? "";

    expect(scriptSrc).toContain("'unsafe-eval'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(connectSrc).toContain("ws: wss:");
  });

  it("proxy: emite CSP com nonce único por requisição e propaga x-nonce ao render", () => {
    const first = proxy(new NextRequest("http://localhost:3000/pt"));
    const second = proxy(new NextRequest("http://localhost:3000/pt"));

    const firstCsp = first.headers.get("content-security-policy");
    const secondCsp = second.headers.get("content-security-policy");
    expect(firstCsp).toBeTruthy();
    expect(secondCsp).toBeTruthy();

    const firstNonce = extractNonce(firstCsp!);
    const secondNonce = extractNonce(secondCsp!);
    expect(firstNonce).toBeTruthy();
    expect(secondNonce).toBeTruthy();
    expect(firstNonce).not.toBe(secondNonce);
    expect(directiveValue(firstCsp!, "script-src")).not.toContain("'unsafe-inline'");

    // O Next.js lê o nonce do request header e o aplica aos próprios scripts.
    expect(first.headers.get("x-middleware-request-x-nonce")).toBe(firstNonce);
    expect(first.headers.get("x-middleware-request-content-security-policy")).toBe(firstCsp);
    expect(first.headers.get("x-middleware-override-headers")).toContain(CSP_NONCE_HEADER);
  });

  it("proxy: preserva POSTs de Server Actions com CSP aplicada e nonce propagado", () => {
    const response = proxy(
      new NextRequest("http://localhost:3000/pt/contato", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );

    expect(response.headers.get("content-security-policy")).toContain("'strict-dynamic'");
    expect(response.headers.get("x-middleware-request-x-nonce")).toBeTruthy();
  });

  it("proxy: mantém a CSP também em redirecionamentos de idioma e páginas traduzidas", () => {
    const root = proxy(new NextRequest("http://localhost:3000/"));
    expect(root.status).toBeGreaterThanOrEqual(300);
    expect(root.headers.get("content-security-policy")).toContain("'strict-dynamic'");

    const blog = proxy(new NextRequest("http://localhost:3000/pt/blog"));
    expect(blog.headers.get("content-security-policy")).toContain("'strict-dynamic'");
    expect(extractNonce(blog.headers.get("content-security-policy")!)).toBeTruthy();
  });
});
