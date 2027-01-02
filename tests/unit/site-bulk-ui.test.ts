// Spec: docs/specs/0018-estudio-v3-fase-h-acoes-em-lote.md
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MediaAssetRecord } from "@/domain/admin/types";
import type {
  NewsletterAdminListResult,
  NewsletterSubscriberRecord,
} from "@/domain/newsletter/types";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string, values?: Record<string, unknown>) => {
    const full = namespace ? `${namespace}.${key}` : key;
    return values ? `${full}|${JSON.stringify(values)}` : full;
  },
  useLocale: () => "pt",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt/admin/site",
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children }: { readonly children?: unknown }) => children ?? null,
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt/admin/site",
}));

import { AdminToastProvider } from "@/components/admin/ui/AdminToast";
import { ContentMediaPanel } from "@/components/admin/content/ContentMediaPanel";
import { NewsletterPanel } from "@/components/admin/site/NewsletterPanel";

const REPO_ROOT = resolve(import.meta.dirname, "../..");

function readSource(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

function asset(id: string, altPt: string): MediaAssetRecord {
  return {
    id,
    kind: "IMAGE",
    sourceProvider: "UPLOAD",
    externalId: null,
    r2ObjectKey: `bulk/${id}.webp`,
    publicUrl: `/api/media/${id}`,
    fileName: "foto.webp",
    mimeType: "image/webp",
    fileSizeBytes: 2048,
    width: 800,
    height: 600,
    altPt,
    altIt: null,
    authorName: null,
    authorUrl: null,
    licenseLabel: null,
    createdAt: "2026-12-29T12:00:00.000Z",
    deletedAt: null,
  };
}

const ASSET_ALFA = asset("01950820-0000-7000-8000-0000000000a1", "Foto Alfa");
const ASSET_BETA = asset("01950820-0000-7000-8000-0000000000a2", "Foto Beta");

function renderMediaPanel(media: readonly MediaAssetRecord[]): string {
  return renderToStaticMarkup(
    createElement(
      AdminToastProvider,
      null,
      createElement(ContentMediaPanel, {
        media,
        setMedia: () => undefined,
        openMediaPicker: () => undefined,
      }),
    ),
  );
}

describe("Biblioteca de Mídias — seleção múltipla e exclusão em lote (FR-008)", () => {
  // FR-008
  it("renderiza 'selecionar todos' na toolbar e um checkbox acessível por arquivo", () => {
    const html = renderMediaPanel([ASSET_ALFA, ASSET_BETA]);

    // 1 checkbox de "selecionar todos" + 1 checkbox por arquivo visível
    expect(html.match(/type="checkbox"/gu) ?? []).toHaveLength(3);
    expect(html).toContain('aria-label="adminStudio.bulk.selectAll"');

    const rows = html
      .split("<article")
      .slice(1)
      .map((chunk) => chunk.split("</article>")[0] ?? "");
    for (const alt of ["Foto Alfa", "Foto Beta"] as const) {
      const row = rows.find((chunk) => chunk.includes(alt));
      expect(row, `card de "${alt}" precisa existir`).toBeDefined();
      expect(row).toContain('type="checkbox"');
      expect(row).toContain(`aria-label="adminStudio.bulk.selectRow: ${alt}"`);
    }
  });

  // FR-008
  it("sem mídias visíveis não renderiza checkbox de seleção (estado vazio intacto)", () => {
    const html = renderMediaPanel([]);

    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain("adminStudio.bulk.selectAll");
    expect(html).toContain("adminStudio.emptyMediaLibrary");
  });

  // FR-008
  it("fonte: painel usa useBulkSelection(visibleIds), chama POST /api/admin/media/bulk (delete), limpa e recarrega", () => {
    const source = readSource("src/components/admin/content/ContentMediaPanel.tsx");

    expect(source).toContain("const visibleIds = useMemo(");
    expect(source).toContain("const sel = useBulkSelection(visibleIds);");
    expect(source).toContain('t("adminStudio.bulk.selectAll")');
    expect(source).toContain("checked={sel.allSelected}");
    expect(source).toContain("indeterminate={sel.count > 0 && !sel.allSelected}");
    expect(source).toContain("onChange={sel.toggleAll}");
    expect(source).toContain("checked={sel.isSelected(asset.id)}");
    expect(source).toContain("onChange={() => sel.toggle(asset.id)}");
    expect(source).toContain("<BulkActionsBar count={sel.count} onClear={sel.clear}>");
    expect(source).toContain('"/api/admin/media/bulk"');
    expect(source).toContain('method: "POST"');
    expect(source).toContain("ids: sel.selectedIds");
    expect(source).toContain('action: "delete"');
    expect(source).toContain('t("adminStudio.bulkActions.delete")');
    expect(source).toContain('t("adminStudio.bulkActions.confirmDelete")');
    expect(source).toContain('t("adminStudio.bulkActions.deletedCount"');
    expect(source).toContain('t("adminStudio.bulkActions.partial"');
    expect(source).toContain("disabled={bulkBusy}");
    expect(source).toContain("sel.clear();");
    expect(source).toContain("await refreshMediaList(showTrashMedia);");
    // Na Lixeira não há seleção nem barra de lote.
    expect(source).toContain("!showTrashMedia");
  });
});

function subscriber(
  id: string,
  email: string,
  status: NewsletterSubscriberRecord["status"],
): NewsletterSubscriberRecord {
  return {
    id,
    email,
    locale: "pt",
    status,
    consentAt: "2026-12-29T12:00:00.000Z",
    confirmedAt: status === "CONFIRMED" ? "2026-12-29T12:05:00.000Z" : null,
    unsubscribedAt: null,
    source: "page",
  };
}

const SUB_ALFA = subscriber("01950830-0000-7000-8000-0000000000a1", "alfa@juliapontes.test", "CONFIRMED");
const SUB_BETA = subscriber("01950830-0000-7000-8000-0000000000a2", "beta@juliapontes.test", "PENDING");

function renderNewsletterPanel(items: readonly NewsletterSubscriberRecord[]): string {
  const initialData: NewsletterAdminListResult = {
    items,
    total: items.length,
    page: 1,
    pageSize: 20,
    counts: { total: items.length, pending: 1, confirmed: 1, unsubscribed: 0 },
  };
  return renderToStaticMarkup(
    createElement(
      AdminToastProvider,
      null,
      createElement(NewsletterPanel, { initialData, locale: "pt" }),
    ),
  );
}

describe("Newsletter — seleção múltipla com desinscrever/excluir em lote (FR-009)", () => {
  // FR-009
  it("renderiza 'selecionar todos' na toolbar e um checkbox acessível por inscrito na tabela", () => {
    const html = renderNewsletterPanel([SUB_ALFA, SUB_BETA]);

    // 1 checkbox de "selecionar todos" + 1 checkbox por inscrito visível
    expect(html.match(/type="checkbox"/gu) ?? []).toHaveLength(3);
    expect(html).toContain('aria-label="adminStudio.bulk.selectAll"');
    expect(html).toContain("adminStudio.bulkActions.selectColumn");

    const rows = html
      .split("<tr")
      .slice(1)
      .map((chunk) => chunk.split("</tr>")[0] ?? "");
    for (const email of ["alfa@juliapontes.test", "beta@juliapontes.test"] as const) {
      const row = rows.find((chunk) => chunk.includes(email));
      expect(row, `linha de "${email}" precisa existir`).toBeDefined();
      expect(row).toContain('type="checkbox"');
      expect(row).toContain(`aria-label="adminStudio.bulk.selectRow: ${email}"`);
    }
  });

  // FR-009
  it("sem inscritos visíveis não renderiza checkbox de seleção (estado vazio intacto)", () => {
    const html = renderNewsletterPanel([]);

    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain("adminStudio.bulk.selectAll");
    expect(html).toContain("adminStudio.newsletter.emptyTitle");
  });

  // FR-009
  it("fonte: painel usa useBulkSelection(visibleIds), chama POST /api/admin/newsletter/bulk (unsubscribe/delete), limpa e recarrega", () => {
    const source = readSource("src/components/admin/site/NewsletterPanel.tsx");

    expect(source).toContain("const visibleIds = useMemo(");
    expect(source).toContain("const sel = useBulkSelection(visibleIds);");
    expect(source).toContain('t("adminStudio.bulk.selectAll")');
    expect(source).toContain("checked={sel.allSelected}");
    expect(source).toContain("indeterminate={sel.count > 0 && !sel.allSelected}");
    expect(source).toContain("onChange={sel.toggleAll}");
    expect(source).toContain("checked={sel.isSelected(row.id)}");
    expect(source).toContain("onChange={() => sel.toggle(row.id)}");
    expect(source).toContain("<BulkActionsBar count={sel.count} onClear={sel.clear}>");
    expect(source).toContain('"/api/admin/newsletter/bulk"');
    expect(source).toContain('method: "POST"');
    expect(source).toContain("ids: sel.selectedIds");
    expect(source).toContain('"unsubscribe"');
    expect(source).toContain('"delete"');
    expect(source).toContain('t("adminStudio.bulkActions.unsubscribe")');
    expect(source).toContain('t("adminStudio.bulkActions.delete")');
    expect(source).toContain('t("adminStudio.bulkActions.confirmDelete")');
    expect(source).toContain('"adminStudio.bulkActions.unsubscribedCount"');
    expect(source).toContain('"adminStudio.bulkActions.deletedCount"');
    expect(source).toContain('t("adminStudio.bulkActions.partial"');
    expect(source).toContain('t("adminStudio.bulkActions.selectColumn")');
    expect(source).toContain("disabled={bulkBusy}");
    expect(source).toContain("sel.clear();");
    expect(source).toContain("setReloadKey((key) => key + 1);");
  });
});
