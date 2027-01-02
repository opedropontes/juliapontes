// Spec: .hermes/plans/2026-12-29_172939-estudio-v3-sidebar-abas-lote.md (Fase E — Material de Apoio com miniatura na listagem, card E6 de #125)
import { createElement, type Dispatch, type SetStateAction } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AdminFreeResourceRecord } from "@/domain/admin/types";
import type { SupportMaterialRecord, TaxonomySnapshot } from "@/domain/taxonomy/types";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) =>
    namespace ? `${namespace}.${key}` : key,
  useLocale: () => "pt",
}));

vi.mock("@/i18n/translate-key", () => ({
  useTranslateKey: () => (key: string) => key,
}));

vi.mock("@/components/admin/ui", async () => {
  const React = await import("react");
  return {
    AdminActionButton: function StubActionButton(props: { readonly label?: string }) {
      return React.createElement("button", { type: "button" }, props.label ?? null);
    },
    AdminActionLink: function StubActionLink(props: {
      readonly href?: string;
      readonly label?: string;
    }) {
      return React.createElement("a", { href: props.href ?? "#" }, props.label ?? null);
    },
    AdminListToolbar: function StubToolbar(props: {
      readonly filters?: unknown;
      readonly actions?: unknown;
    }) {
      return React.createElement("div", null, props.filters as never, props.actions as never);
    },
    AdminPagination: () => null,
    AdminRestoreButton: () => null,
    AdminTitleEditButton: function StubTitleEdit(props: { readonly label?: string }) {
      return React.createElement("span", null, props.label ?? null);
    },
    AdminTrashToggle: () => null,
    ConfirmInlineAction: () => null,
    EmptyStateCard: () => null,
    FreeAreaBadge: () => null,
    useAdminToast: () => ({ pushToast: vi.fn() }),
  };
});

vi.mock("@/components/admin/content/ContentMaterialForm", () => ({
  ContentMaterialForm: () => null,
}));

import { ContentMaterialsPanel } from "@/components/admin/content/ContentMaterialsPanel";

const taxonomy: TaxonomySnapshot = { disciplines: [], categories: [], tags: [] };

const noopMaterials = (() => undefined) as unknown as Dispatch<
  SetStateAction<readonly SupportMaterialRecord[]>
>;
const noopResources = (() => undefined) as unknown as Dispatch<
  SetStateAction<readonly AdminFreeResourceRecord[]>
>;
const noopTaxonomy = (() => undefined) as unknown as Dispatch<SetStateAction<TaxonomySnapshot>>;

function materialRecord(overrides: Partial<SupportMaterialRecord> = {}): SupportMaterialRecord {
  return {
    id: "01950000-0000-7000-8000-000000001001",
    disciplineId: null,
    legacyDiscipline: "ITALIAN",
    cefrLevel: null,
    levelLabel: "A1",
    resourceType: "PDF_GUIDE",
    isFreeArea: true,
    freeAreaUntil: null,
    freeAccessGate: "PUBLIC",
    status: "PUBLISHED",
    coverImagePath: null,
    mediaAssetId: null,
    videoProvider: null,
    videoExternalId: null,
    externalUrl: null,
    durationLabel: null,
    r2ObjectKey: null,
    downloadFileName: null,
    downloadCount: 0,
    publishedAt: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
    deletedAt: null,
    categoryIds: [],
    tagIds: [],
    disciplineIds: [],
    linkedReferences: [],
    translations: {
      pt: {
        slug: "material-de-apoio",
        title: "Material de Apoio",
        summary: "Resumo",
        richContent: null,
      },
    },
    ...overrides,
  };
}

const legacyResource: AdminFreeResourceRecord = {
  id: "01950000-0000-7000-8000-000000001002",
  discipline: "ITALIAN",
  levelLabel: "A1",
  resourceType: "PDF_GUIDE",
  accessGate: "PUBLIC",
  status: "PUBLISHED",
  coverImagePath: "/images/editorial/study-corner.jpg",
  videoProvider: null,
  videoExternalId: null,
  durationLabel: null,
  r2ObjectKey: null,
  downloadFileName: null,
  downloadCount: 0,
  deletedAt: null,
  translations: {
    pt: { slug: "guia-legado", title: "Guia legado", summary: "Resumo" },
  },
};

function renderPanel(
  materials: readonly SupportMaterialRecord[],
  resources: readonly AdminFreeResourceRecord[] = [],
): string {
  return renderToStaticMarkup(
    createElement(ContentMaterialsPanel, {
      materials,
      setMaterials: noopMaterials,
      resources,
      setResources: noopResources,
      taxonomy,
      setTaxonomy: noopTaxonomy,
      media: [],
      openMediaPicker: () => undefined,
    }),
  );
}

describe("ContentMaterialsPanel — miniatura 40×40 do material na listagem (Fase E6, #125)", () => {
  it("exibe <img> 40×40 com src=coverImagePath, alt vazio, lazy e unoptimized quando o material tem capa", () => {
    const html = renderPanel([
      materialRecord({ coverImagePath: "/api/media/cover-material-1.jpg" }),
    ]);

    expect(html).toContain('src="/api/media/cover-material-1.jpg"');
    expect(html).toContain('alt=""');
    expect(html).toContain('loading="lazy"');
    // UX-16 (issue #150): miniatura do Estúdio usa o raio do Caderno Modular (rounded-card).
    expect(html).toContain('class="h-10 w-10 rounded-card object-cover"');
    expect(html).not.toContain("lucide-file-text");
  });

  it("usa o ícone FileText como placeholder 40×40 quando o material não tem capa", () => {
    const html = renderPanel([materialRecord({ coverImagePath: null })]);

    expect(html).not.toContain("<img");
    expect(html).toContain("lucide-file-text");
    expect(html).toContain("h-10 w-10");
  });

  it("recurso legado (fallback) também mostra a miniatura a partir de coverImagePath", () => {
    const html = renderPanel([], [legacyResource]);

    expect(html).toContain('src="/images/editorial/study-corner.jpg"');
    expect(html).not.toContain("lucide-file-text");
  });
});
