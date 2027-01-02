// Spec: docs/specs/0018-estudio-v3-fase-h-acoes-em-lote.md
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AdminBlogPostRecord, AdminInstitutionalPageRecord } from "@/domain/admin/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string, values?: Record<string, unknown>) => {
    const full = namespace ? `${namespace}.${key}` : key;
    return values ? `${full}|${JSON.stringify(values)}` : full;
  },
  useLocale: () => "pt",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt/admin",
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children }: { readonly children?: unknown }) => children ?? null,
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt/admin",
}));

vi.mock("@/components/admin/content/ContentBlogEditor", () => ({
  ContentBlogEditor: () => null,
}));

import { AdminToastProvider } from "@/components/admin/ui/AdminToast";
import { ContentBlogPanel } from "@/components/admin/content/ContentBlogPanel";
import { PagesListPanel } from "@/components/admin/pages/PagesListPanel";

const REPO_ROOT = resolve(import.meta.dirname, "../..");

function readSource(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

const TAXONOMY: TaxonomySnapshot = {
  disciplines: [
    {
      id: "01950800-0000-7000-8000-0000000000d1",
      slug: "italiano",
      legacyCode: null,
      namePt: "Italiano",
      nameIt: "Italiano",
      descriptionPt: null,
      descriptionIt: null,
      position: 1,
      isActive: true,
    },
  ],
  categories: [],
  tags: [],
};

function blogPost(id: string, title: string): AdminBlogPostRecord {
  return {
    id,
    discipline: "ITALIAN",
    disciplineId: null,
    status: "DRAFT",
    isFreeArea: false,
    freeAccessGate: "PUBLIC",
    coverImagePath: null,
    readingMinutes: 5,
    publishedAt: null,
    updatedAt: "2026-12-29T12:00:00.000Z",
    deletedAt: null,
    indexInTutor: false,
    categoryIds: [],
    tagIds: [],
    translations: {
      pt: {
        slug: title.toLowerCase().replaceAll(" ", "-"),
        title,
        excerpt: `Resumo objetivo de ${title}.`,
        content: [{ type: "paragraph", text: "Conteúdo de teste." }],
        richContent: null,
        seoTitle: null,
        seoDescription: null,
      },
    },
  };
}

function renderBlogPanel(posts: readonly AdminBlogPostRecord[]): string {
  return renderToStaticMarkup(
    createElement(
      AdminToastProvider,
      null,
      createElement(ContentBlogPanel, {
        posts,
        setPosts: () => undefined,
        draft: null,
        setDraft: () => undefined,
        taxonomy: TAXONOMY,
        setTaxonomy: () => undefined,
        openMediaPicker: () => undefined,
      }),
    ),
  );
}

const POST_ALFA = blogPost("01950800-0000-7000-8000-0000000000a1", "Artigo Alfa");
const POST_BETA = blogPost("01950800-0000-7000-8000-0000000000a2", "Artigo Beta");

describe("Artigos — seleção múltipla e ações em lote no painel (FR-006)", () => {
  // FR-006
  it("renderiza 'selecionar todos' na toolbar e um checkbox acessível por linha", () => {
    const html = renderBlogPanel([POST_ALFA, POST_BETA]);

    // 1 checkbox de "selecionar todos" + 1 checkbox por artigo visível
    expect(html.match(/type="checkbox"/gu) ?? []).toHaveLength(3);
    expect(html).toContain('aria-label="adminStudio.bulk.selectAll"');

    const rows = html
      .split("<article")
      .slice(1)
      .map((chunk) => chunk.split("</article>")[0] ?? "");
    for (const title of ["Artigo Alfa", "Artigo Beta"] as const) {
      const row = rows.find((chunk) => chunk.includes(title));
      expect(row, `linha de "${title}" precisa existir`).toBeDefined();
      expect(row).toContain('type="checkbox"');
      expect(row).toContain(`aria-label="adminStudio.bulk.selectRow: ${title}"`);
    }
  });

  // FR-006
  it("sem artigos visíveis não renderiza checkbox de seleção (estado vazio intacto)", () => {
    const html = renderBlogPanel([]);

    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain("adminStudio.bulk.selectAll");
    expect(html).toContain("adminStudio.emptyBlogList");
  });

  // FR-006
  it("fonte: painel usa useBulkSelection(visibleIds) e delega a barra para ContentBlogBulkBar", () => {
    const source = readSource("src/components/admin/content/ContentBlogPanel.tsx");

    expect(source).toContain("const visibleIds = useMemo(() => pagedPosts.map((p) => p.id), [pagedPosts]);");
    expect(source).toContain("const sel = useBulkSelection(visibleIds);");
    expect(source).toContain("<BulkCheckbox");
    expect(source).toContain("checked={sel.allSelected}");
    expect(source).toContain("indeterminate={sel.count > 0 && !sel.allSelected}");
    expect(source).toContain("onChange={sel.toggleAll}");
    expect(source).toContain("checked={sel.isSelected(post.id)}");
    expect(source).toContain("onChange={() => sel.toggle(post.id)}");
    expect(source).toContain("<ContentBlogBulkBar");
    expect(source).toContain("count={sel.count}");
    expect(source).toContain("selectedIds={sel.selectedIds}");
    expect(source).toContain("onClear={sel.clear}");
    expect(source).toContain("onReload={() => refreshPosts()}");
    // Na Lixeira não há seleção nem barra de lote.
    expect(source).toContain("!showTrashPosts");
  });

  // FR-006
  it("fonte: ContentBlogBulkBar chama POST /api/admin/blog/bulk com publish/unpublish/trash, confirma a lixeira, limpa e recarrega", () => {
    const source = readSource("src/components/admin/content/ContentBlogBulkBar.tsx");

    expect(source.trimStart().startsWith('"use client";')).toBe(true);
    expect(source).toContain("<BulkActionsBar count={count} onClear={onClear}>");
    expect(source).toContain('"/api/admin/blog/bulk"');
    expect(source).toContain('method: "POST"');
    expect(source).toContain("ids: selectedIds");
    expect(source).toContain('"publish"');
    expect(source).toContain('"unpublish"');
    expect(source).toContain('"trash"');
    expect(source).toContain("disabled={busy}");
    expect(source).toContain("adminStudio.bulkActions.publish");
    expect(source).toContain("adminStudio.bulkActions.unpublish");
    expect(source).toContain("adminStudio.bulkActions.trash");
    expect(source).toContain("adminStudio.bulkActions.publishedCount");
    expect(source).toContain("adminStudio.bulkActions.unpublishedCount");
    expect(source).toContain("adminStudio.bulkActions.trashedCount");
    expect(source).toContain("adminStudio.bulkActions.partial");
    expect(source).toContain("<ConfirmInlineAction");
    expect(source).toContain("confirmMessage={t(\"adminStudio.bulkActions.confirmTrash\")}");
    expect(source).toContain("onClear();");
    expect(source).toContain("await onReload();");
  });
});

function pageRecord(
  id: string,
  slug: string,
  title: string,
  deletedAt: string | null = null,
): AdminInstitutionalPageRecord {
  return {
    id,
    slug,
    status: "DRAFT",
    createdAt: "2026-12-29T11:00:00.000Z",
    updatedAt: "2026-12-29T12:00:00.000Z",
    deletedAt,
    translations: {
      pt: {
        title,
        summary: `Resumo de ${title}.`,
        richContent: null,
        seoTitle: null,
        seoDescription: null,
      },
    },
  };
}

const PAGE_ALFA = pageRecord("01950810-0000-7000-8000-0000000000a1", "imprensa", "Página Alfa");
const PAGE_BETA = pageRecord("01950810-0000-7000-8000-0000000000a2", "sobre", "Página Beta");

interface PanelSelection {
  readonly isSelected: (id: string) => boolean;
  readonly onToggle: (id: string) => void;
  readonly disabled?: boolean;
}

function renderPagesPanel(
  items: readonly AdminInstitutionalPageRecord[],
  selection?: PanelSelection,
  showingTrash = false,
): string {
  return renderToStaticMarkup(
    createElement(PagesListPanel, {
      items,
      total: items.length,
      page: 1,
      pageSize: 10,
      loading: false,
      showingTrash,
      busyId: null,
      onPageChange: () => undefined,
      onPageSizeChange: () => undefined,
      onEdit: () => undefined,
      onDelete: () => undefined,
      onRestore: () => undefined,
      onCreate: () => undefined,
      ...(selection ? { selection } : {}),
    }),
  );
}

describe("Páginas — seleção múltipla e ações em lote (FR-007)", () => {
  // FR-007
  it("painel renderiza um checkbox acessível por linha quando recebe selection (e marca o selecionado)", () => {
    const html = renderPagesPanel([PAGE_ALFA, PAGE_BETA], {
      isSelected: (id) => id === PAGE_ALFA.id,
      onToggle: () => undefined,
    });

    expect(html.match(/type="checkbox"/gu) ?? []).toHaveLength(2);
    expect(html).toContain("adminStudio.bulkActions.selectColumn");
    const rows = html
      .split("<tr")
      .slice(1)
      .map((chunk) => chunk.split("</tr>")[0] ?? "");
    const alfaRow = rows.find((row) => row.includes("Página Alfa"));
    const betaRow = rows.find((row) => row.includes("Página Beta"));
    expect(alfaRow).toContain('type="checkbox"');
    expect(alfaRow).toContain('aria-label="adminStudio.bulk.selectRow: Página Alfa"');
    expect(alfaRow).toContain('checked=""');
    expect(betaRow).toContain('aria-label="adminStudio.bulk.selectRow: Página Beta"');
    expect(betaRow).not.toContain('checked=""');
  });

  // FR-007
  it("sem a prop selection o painel continua sem checkboxes (compatível com a listagem atual)", () => {
    const html = renderPagesPanel([PAGE_ALFA]);

    expect(html).not.toContain('type="checkbox"');
    expect(html).toContain("Página Alfa");
  });

  // FR-007
  it("PagesListPanel usa BulkCheckbox ligado à seleção recebida por prop", () => {
    const source = readSource("src/components/admin/pages/PagesListPanel.tsx");

    expect(source).toContain("selection?:");
    expect(source).toContain("<BulkCheckbox");
    expect(source).toContain("checked={selection.isSelected(record.id)}");
    expect(source).toContain("onChange={() => selection.onToggle(record.id)}");
    expect(source).toContain('tRoot("adminStudio.bulkActions.selectColumn")');
    expect(source).toContain('tRoot("adminStudio.bulk.selectRow")');
  });

  // FR-007
  it("PagesStudioClient: toolbar com selecionar todos, BulkActionsBar (publicar/despublicar/excluir/restaurar), endpoint e reload", () => {
    const source = readSource("src/components/admin/pages/PagesStudioClient.tsx");

    expect(source).toContain("const visibleIds = useMemo(");
    expect(source).toContain("const sel = useBulkSelection(visibleIds);");
    expect(source).toContain('tStudio("adminStudio.bulk.selectAll")');
    expect(source).toContain("checked={sel.allSelected}");
    expect(source).toContain("indeterminate={sel.count > 0 && !sel.allSelected}");
    expect(source).toContain("onChange={sel.toggleAll}");
    expect(source).toContain("<BulkActionsBar count={sel.count} onClear={sel.clear}>");
    expect(source).toContain('"/api/admin/pages/bulk"');
    expect(source).toContain('method: "POST"');
    expect(source).toContain("ids: sel.selectedIds");
    expect(source).toContain('"publish"');
    expect(source).toContain('"unpublish"');
    expect(source).toContain('"trash"');
    expect(source).toContain('"restore"');
    expect(source).toContain('tStudio("adminStudio.bulkActions.publish")');
    expect(source).toContain('tStudio("adminStudio.bulkActions.unpublish")');
    expect(source).toContain('tStudio("adminStudio.bulkActions.trash")');
    expect(source).toContain('tStudio("adminStudio.bulkActions.restore")');
    expect(source).toContain('tStudio("adminStudio.bulkActions.confirmTrash")');
    expect(source).toContain("disabled={bulkBusy}");
    expect(source).toContain("sel.clear()");
    expect(source).toContain("list.reload()");
    expect(source).toContain("selection={{");
    expect(source).toContain("isSelected: sel.isSelected");
    expect(source).toContain("onToggle: sel.toggle");
  });
});
