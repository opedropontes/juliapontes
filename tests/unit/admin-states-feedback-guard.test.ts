// Spec: docs/specs/0006-ux-07-ux-10-ux-12-estados-feedback.md
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { PagesListPanel } from "@/components/admin/pages/PagesListPanel";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";

/**
 * Guarda de estados do Estúdio (issue #148 · auditoria UX v3):
 * - UX-07/FR-001: `admin/loading.tsx` acessível + barra ultrafina com atraso de 150ms.
 * - UX-10/FR-002: `EmptyStateCard` das 3 telas auditadas com CTA (`action`).
 * - UX-12/FR-003: regiões `aria-busy` anunciam via `AdminLoadingStatus` (`role="status"`).
 */

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) =>
    namespace ? `${namespace}.${key}` : key,
  useLocale: () => "pt",
  hasLocale: () => true,
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async (arg?: string | { readonly namespace?: string }) => {
    const namespace = typeof arg === "string" ? arg : (arg?.namespace ?? "");
    return (key: string) => (namespace ? `${namespace}.${key}` : key);
  }),
  getLocale: vi.fn(async () => "pt"),
}));

vi.mock("@/i18n/navigation", async () => {
  const React = await import("react");
  return {
    Link: (props: {
      readonly href?: string;
      readonly title?: string;
      readonly className?: string;
      readonly children?: ReactNode;
    }) =>
      React.createElement(
        "a",
        { href: props.href, title: props.title, className: props.className },
        props.children,
      ),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
    usePathname: () => "/admin",
  };
});

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const ADMIN_APP_DIR = join(REPO_ROOT, "src/app/[locale]/admin");
const ADMIN_COMPONENTS_DIR = join(REPO_ROOT, "src/components/admin");
const GLOBALS_CSS = readFileSync(join(REPO_ROOT, "src/app/globals.css"), "utf8");

/**
 * Lê um arquivo-fonte do repositório.
 *
 * @param relativePath Caminho relativo à raiz do repositório.
 * @returns Conteúdo textual do arquivo.
 * @throws Propaga erro do sistema de arquivos quando o arquivo não existe.
 * @example
 * readSource("src/components/admin/ui/EmptyStateCard.tsx").slice(0, 20);
 */
function readSource(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

/**
 * Lista recursivamente arquivos `.tsx` de um diretório.
 *
 * @param dir Diretório raiz da varredura.
 * @returns Caminhos absolutos encontrados.
 * @throws Propaga erro do sistema de arquivos quando o diretório não existe.
 * @example
 * collectTsx(ADMIN_COMPONENTS_DIR).length;
 */
function collectTsx(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return collectTsx(full);
    return entry.name.endsWith(".tsx") ? [full] : [];
  });
}

/**
 * Percorre uma árvore React sem renderizá-la e devolve todos os elementos encontrados.
 *
 * @param node Nó React (elemento, array ou primitivo).
 * @returns Elementos React em pré-ordem.
 * @throws Nunca lança.
 * @example
 * collectElements(<div role="status" />).length; // => 1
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
 * Concatena todo o texto visível de uma árvore React.
 *
 * @param node Nó React a inspecionar.
 * @returns Texto acumulado separado por espaços.
 * @throws Nunca lança.
 * @example
 * collectText(<p>Olá</p>); // => "Olá"
 */
function collectText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(" ");
  if (isValidElement(node)) {
    return collectText((node.props as { readonly children?: ReactNode }).children);
  }
  return "";
}

/**
 * Extrai os blocos JSX `<EmptyStateCard …>` de um arquivo TSX via AST do TypeScript.
 *
 * @param source Conteúdo textual do componente.
 * @returns Texto-fonte de cada elemento `EmptyStateCard` encontrado.
 * @throws Nunca lança (fonte inválida ainda produz AST parcial).
 * @example
 * emptyStateCardBlocks(source).every((block) => block.includes("action="));
 */
function emptyStateCardBlocks(source: string): string[] {
  const file = ts.createSourceFile("component.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const blocks: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      if (node.tagName.getText(file) === "EmptyStateCard") blocks.push(node.getText(file));
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return blocks;
}

/**
 * Lê um caminho pontilhado de um dicionário de mensagens.
 *
 * @param source Objeto de mensagens (`messages/pt.json` etc.).
 * @param path Caminho pontilhado, ex.: `"adminStudio.listLoading"`.
 * @returns Valor encontrado ou `undefined`.
 * @throws Nunca lança.
 * @example
 * readMessage(ptMessages, "adminStudio.listLoading");
 */
function readMessage(source: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (current, segment) =>
        current && typeof current === "object"
          ? (current as Record<string, unknown>)[segment]
          : undefined,
      source,
    );
}

describe("FR-001 — loading.tsx do Estúdio acessível (UX-07)", () => {
  // FR-001
  it("existe e renderiza status acessível, esqueleto na forma do shell e barra de rota", async () => {
    const loadingPath = join(ADMIN_APP_DIR, "loading.tsx");
    expect(existsSync(loadingPath), "src/app/[locale]/admin/loading.tsx deve existir").toBe(true);

    const { default: AdminLoading } = await import("@/app/[locale]/admin/loading");
    const tree = await AdminLoading();
    const elements = collectElements(tree);

    expect(elements.some((element) => element.props["role"] === "status")).toBe(true);
    expect(elements.some((element) => element.props["aria-busy"] === "true")).toBe(true);

    const skeletons = elements.filter(
      (element) =>
        typeof element.props["className"] === "string" &&
        element.props["className"].includes("jp-skeleton"),
    );
    expect(skeletons.length).toBeGreaterThanOrEqual(5);

    expect(collectText(tree)).toContain("loading.adminLabel");

    const html = renderToStaticMarkup(tree as ReactElement);
    expect(html).toContain("<aside");
    expect(html).toContain('id="conteudo-principal"');
    expect(html).toContain("jp-route-progress");
  });

  // FR-001
  it("barra de rota só aparece após 150ms e respeita prefers-reduced-motion", () => {
    expect(GLOBALS_CSS).toMatch(/\.jp-route-progress[^{]*\{[^}]*animation:[^;]*150ms/su);
    expect(GLOBALS_CSS).toMatch(/prefers-reduced-motion[^{]*\{[^}]*\.jp-route-progress/su);
  });

  // FR-001
  it("rótulo traduzido loading.adminLabel existe em pt.json e it.json", () => {
    for (const messages of [ptMessages, itMessages]) {
      const value = readMessage(messages, "loading.adminLabel");
      expect(typeof value).toBe("string");
      expect(String(value).trim().length).toBeGreaterThan(0);
    }
  });

  // FR-001
  it("navegação do rail anuncia pendência via useLinkStatus + barra de rota", () => {
    const frame = readSource("src/components/admin/ui/AdminStudioFrame.tsx");
    expect(frame).toContain("AdminNavPendingIndicator");

    const indicator = readSource("src/components/admin/ui/AdminNavPendingIndicator.tsx");
    expect(indicator).toContain("useLinkStatus");
    expect(indicator).toContain('role="status"');
    expect(indicator).toContain("jp-route-progress");
    expect(indicator).toContain("navigationLoading");

    for (const messages of [ptMessages, itMessages]) {
      const value = readMessage(messages, "adminStudio.navigationLoading");
      expect(typeof value).toBe("string");
      expect(String(value).trim().length).toBeGreaterThan(0);
    }
  });
});

describe("FR-002 — estados vazios com CTA (UX-10)", () => {
  // FR-002
  it("Formações: EmptyStateCard vazio recebe o CTA 'Nova formação'", () => {
    const blocks = emptyStateCardBlocks(
      readSource("src/components/admin/teaching/FormationsPanel.tsx"),
    );
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) {
      expect(block).toContain("action=");
      expect(block).toContain("adminStudio.formations.newCta");
    }
  });

  // FR-002
  it("Páginas: estado vazio renderiza o botão 'Nova página' ligado a onCreate", () => {
    const source = readSource("src/components/admin/pages/PagesListPanel.tsx");
    const blocks = emptyStateCardBlocks(source);
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) {
      expect(block).toContain("action=");
      expect(block).toContain("newCta");
    }
    expect(source).toContain("onCreate");

    const html = renderToStaticMarkup(
      createElement(PagesListPanel, {
        items: [],
        total: 0,
        page: 1,
        pageSize: 10,
        loading: false,
        showingTrash: false,
        busyId: null,
        onPageChange: () => undefined,
        onPageSizeChange: () => undefined,
        onEdit: () => undefined,
        onDelete: () => undefined,
        onRestore: () => undefined,
        onCreate: () => undefined,
      }),
    );
    expect(html).toContain("adminStudio.pages.newCta");
    expect(html).toMatch(/<button[^>]*>[\s\S]*adminStudio\.pages\.newCta/u);
  });

  // FR-002
  it("Newsletter: vazio sem filtro aponta para /newsletter e com filtro oferece 'Limpar filtros'", () => {
    const source = readSource("src/components/admin/site/NewsletterPanel.tsx");
    const blocks = emptyStateCardBlocks(source);
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) {
      expect(block).toContain("action=");
    }
    expect(source).toContain('href="/newsletter"');
    expect(source).toContain("adminStudio.newsletter.emptyCta");
    expect(source).toContain("adminStudio.newsletter.clearFilters");

    for (const messages of [ptMessages, itMessages]) {
      for (const key of ["adminStudio.newsletter.emptyCta", "adminStudio.newsletter.clearFilters"]) {
        const value = readMessage(messages, key);
        expect(typeof value, `${key} deve existir`).toBe("string");
        expect(String(value).trim().length, `${key} não pode ser vazio`).toBeGreaterThan(0);
      }
    }
  });
});

describe("FR-003 — busca/filtro com estado de carregamento acessível (UX-12)", () => {
  // FR-003
  it("AdminLoadingStatus anuncia role=status quando carregando e fica vazio quando ocioso", async () => {
    const componentPath = join(ADMIN_COMPONENTS_DIR, "ui/AdminLoadingStatus.tsx");
    expect(existsSync(componentPath), "AdminLoadingStatus.tsx deve existir").toBe(true);

    const { AdminLoadingStatus } = await import("@/components/admin/ui");

    const busyHtml = renderToStaticMarkup(createElement(AdminLoadingStatus, { loading: true }));
    expect(busyHtml).toContain('role="status"');
    expect(busyHtml).toContain('aria-live="polite"');
    expect(busyHtml).toContain("adminStudio.listLoading");

    const idleHtml = renderToStaticMarkup(createElement(AdminLoadingStatus, { loading: false }));
    expect(idleHtml).toContain('role="status"');
    expect(idleHtml).not.toContain("adminStudio.listLoading");
  });

  // FR-003
  it("toda região aria-busy do Estúdio tem anúncio de status (AdminLoadingStatus ou role=status)", () => {
    const busyFiles = collectTsx(ADMIN_COMPONENTS_DIR).filter((file) =>
      readFileSync(file, "utf8").includes("aria-busy={"),
    );
    expect(busyFiles.length).toBeGreaterThanOrEqual(10);

    const offenders = busyFiles
      .filter((file) => {
        const source = readFileSync(file, "utf8");
        return !source.includes("AdminLoadingStatus") && !source.includes('role="status"');
      })
      .map((file) => file.replace(join(REPO_ROOT, "src"), "src").replaceAll("\\", "/"));
    expect(offenders).toEqual([]);
  });

  // FR-003
  it("CSS escurece a tabela ocupada e o rótulo adminStudio.listLoading existe em pt e it", () => {
    expect(GLOBALS_CSS).toMatch(/\.jp-table-wrap\[aria-busy="true"\]\s*\{[^}]*opacity:/su);
    for (const messages of [ptMessages, itMessages]) {
      const value = readMessage(messages, "adminStudio.listLoading");
      expect(typeof value).toBe("string");
      expect(String(value).trim().length).toBeGreaterThan(0);
    }
  });
});
