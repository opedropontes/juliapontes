import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogProductDetail } from "@/domain/catalog/types";
import type { BlogPostDetail } from "@/domain/content/types";

/**
 * Regressão de segurança (issue #27): título/excerpt hostis publicados por EDITOR
 * não podem fechar o bloco `<script type="application/ld+json">` e injetar JS.
 */
const MALICIOUS_TITLE = "</script><script>alert(1)</script>";
const MALICIOUS_EXCERPT =
  'Resumo </ScRiPt ><script>alert("excerpt")</script><!-- <img src=x onerror=alert(1)>';

const mocks = vi.hoisted(() => ({
  contentService: {
    getBlogPostBySlug: vi.fn(),
    getPublicSettings: vi.fn(),
  },
  catalogBillingService: {
    getProductBySlug: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

vi.mock("next/image", () => ({
  default: () => null,
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
  setRequestLocale: vi.fn(),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children }: { readonly children?: ReactNode }) => children ?? null,
}));

vi.mock("@/infrastructure/bootstrap/content.container", () => ({
  createContentContainer: () => ({
    ok: true,
    data: { contentService: mocks.contentService },
  }),
}));

vi.mock("@/infrastructure/bootstrap/billing.container", () => ({
  createCatalogBillingContainer: () => ({
    ok: true,
    data: { catalogBillingService: mocks.catalogBillingService },
  }),
}));

/**
 * Percorre a árvore de elementos React devolvida por um Server Component sem renderizá-la.
 *
 * @param node Nó React (elemento, array ou primitivo).
 * @returns Todos os elementos React encontrados em pré-ordem.
 * @throws Nunca lança.
 *
 * @example
 * collectElements(<div><script type="application/ld+json" /></div>);
 * // => [<div/>, <script/>]
 */
function collectElements(node: ReactNode): Array<ReactElement<Record<string, unknown>>> {
  const found: Array<ReactElement<Record<string, unknown>>> = [];
  const visit = (current: ReactNode): void => {
    if (Array.isArray(current)) {
      for (const child of current) visit(child);
      return;
    }
    if (!isValidElement(current)) return;
    const element = current as ReactElement<Record<string, unknown>>;
    found.push(element);
    visit(element.props["children"] as ReactNode);
  };
  visit(node);
  return found;
}

/**
 * Extrai o HTML interno do único bloco `application/ld+json` presente na árvore.
 *
 * @param tree Árvore de elementos retornada pela página.
 * @returns Conteúdo de `dangerouslySetInnerHTML.__html`.
 * @throws Falha de asserção se o bloco não existir ou não tiver exatamente um.
 *
 * @example
 * jsonLdHtml(await BlogPostPage({ params: Promise.resolve({ locale: "pt", slug: "x" }) }));
 * // => '{"@context":"https://schema.org",...}'
 */
function jsonLdHtml(tree: ReactNode): string {
  const scripts = collectElements(tree).filter(
    (el) => el.type === "script" && el.props["type"] === "application/ld+json",
  );
  expect(scripts).toHaveLength(1);
  const inner = scripts[0]!.props["dangerouslySetInnerHTML"] as
    | { readonly __html?: string }
    | undefined;
  expect(typeof inner?.__html).toBe("string");
  return inner!.__html!;
}

/**
 * Constrói um `BlogPostDetail` mínimo com título/excerpt hostis.
 *
 * @returns Fixture de post malicioso.
 * @throws Nunca lança.
 *
 * @example
 * const post = maliciousBlogPost(); post.title; // => "</script><script>alert(1)</script>"
 */
function maliciousBlogPost(): BlogPostDetail {
  return {
    id: "0195b1c0-0000-7000-8000-000000000001",
    discipline: "ITALIAN",
    coverImagePath: null,
    readingMinutes: 4,
    publishedAt: new Date("2026-12-01T12:00:00.000Z"),
    slug: "post-xss",
    title: MALICIOUS_TITLE,
    excerpt: MALICIOUS_EXCERPT,
    resolvedLocale: "pt",
    isFallback: false,
    content: [],
    richContent: null,
    seoTitle: null,
    seoDescription: null,
    alternateSlugs: { pt: "post-xss", it: "post-xss-it" },
  };
}

/**
 * Constrói um `CatalogProductDetail` mínimo com título/description hostis.
 *
 * @returns Fixture de produto malicioso.
 * @throws Nunca lança.
 *
 * @example
 * const product = maliciousProduct(); product.title; // => "</script><script>alert(1)</script>"
 */
function maliciousProduct(): CatalogProductDetail {
  return {
    id: "0195b1c0-0000-7000-8000-000000000002",
    productType: "RECORDED_COURSE",
    discipline: "ITALIAN",
    level: "ALL",
    cefrLevels: [],
    commercialRuleId: null,
    priceCents: 19700,
    currency: "BRL",
    billingInterval: "ONE_TIME",
    maxInstallments: 1,
    creditsGranted: 0,
    includesAiTutor: false,
    coverImagePath: null,
    slug: "curso-xss",
    title: MALICIOUS_TITLE,
    subtitle: "Curso de italiano",
    resolvedLocale: "pt",
    isFallback: false,
    activeCohorts: [],
    description: MALICIOUS_EXCERPT,
    highlights: [],
    alternateSlugs: { pt: "curso-xss", it: "curso-xss-it" },
  };
}

/**
 * Lista recursivamente arquivos `.ts`/`.tsx` de um diretório.
 *
 * @param dir Diretório raiz da varredura.
 * @returns Caminhos absolutos dos arquivos-fonte.
 * @throws Propaga erros de leitura de diretório.
 *
 * @example
 * listSourceFiles(resolve(import.meta.dirname, "../../src")).length > 100; // => true
 */
function listSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) return listSourceFiles(fullPath);
    return entry.name.endsWith(".ts") || entry.name.endsWith(".tsx") ? [fullPath] : [];
  });
}

describe("Regressão XSS — JSON-LD de blog e cursos (issue #27)", () => {
  beforeEach(() => {
    mocks.contentService.getBlogPostBySlug.mockReset();
    mocks.contentService.getPublicSettings.mockReset().mockResolvedValue(null);
    mocks.catalogBillingService.getProductBySlug.mockReset();
  });

  it("blog/[slug]: título/excerpt com </script> não fecha o bloco JSON-LD", async () => {
    const post = maliciousBlogPost();
    mocks.contentService.getBlogPostBySlug.mockResolvedValue(post);
    const { default: BlogPostPage } = await import("@/app/[locale]/blog/[slug]/page");

    const html = jsonLdHtml(
      await BlogPostPage({ params: Promise.resolve({ locale: "pt", slug: post.slug }) }),
    );

    expect(html).not.toMatch(/<\/script/iu);
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<");
    const parsed = JSON.parse(html) as { headline?: string; description?: string };
    expect(parsed.headline).toBe(MALICIOUS_TITLE);
    expect(parsed.description).toBe(MALICIOUS_EXCERPT);
  });

  it("cursos/[slug]: título/description com </script> não fecha o bloco JSON-LD", async () => {
    const product = maliciousProduct();
    mocks.catalogBillingService.getProductBySlug.mockResolvedValue(product);
    const { default: ProductDetailPage } = await import("@/app/[locale]/cursos/[slug]/page");

    const html = jsonLdHtml(
      await ProductDetailPage({ params: Promise.resolve({ locale: "pt", slug: product.slug }) }),
    );

    expect(html).not.toMatch(/<\/script/iu);
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<");
    const parsed = JSON.parse(html) as { name?: string; description?: string };
    expect(parsed.name).toBe(MALICIOUS_TITLE);
    expect(parsed.description).toBe(MALICIOUS_EXCERPT);
  });

  it("nenhum dangerouslySetInnerHTML do repo concatena JSON.stringify cru e todo JSON-LD usa serializeJsonLd", () => {
    const srcDir = resolve(import.meta.dirname, "../../src");
    const findings: string[] = [];
    const jsonLdFiles: string[] = [];
    let filesWithDangerously = 0;

    for (const file of listSourceFiles(srcDir)) {
      const source = readFileSync(file, "utf8");
      if (!/dangerouslySetInnerHTML\s*=\s*\{/u.test(source)) continue;
      filesWithDangerously += 1;
      const rel = relative(srcDir, file).replaceAll("\\", "/");
      if (source.includes("JSON.stringify")) {
        findings.push(`${rel}: usa JSON.stringify junto de dangerouslySetInnerHTML`);
      }
      if (source.includes("application/ld+json")) {
        jsonLdFiles.push(rel);
        if (!source.includes("serializeJsonLd(")) {
          findings.push(`${rel}: bloco application/ld+json sem serializeJsonLd()`);
        }
      }
    }

    // Guarda contra regex/varredura quebrada: 3 páginas com JSON-LD + ThemeInitScript.
    expect(filesWithDangerously).toBeGreaterThanOrEqual(4);
    expect(jsonLdFiles.length).toBeGreaterThanOrEqual(3);
    expect(findings).toEqual([]);
  });
});
