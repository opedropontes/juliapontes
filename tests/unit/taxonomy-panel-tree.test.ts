import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CategoryRecord } from "@/domain/taxonomy/types";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) =>
    namespace ? `${namespace}.${key}` : key,
}));

vi.mock("@/components/admin/ui", async () => {
  const React = await import("react");
  const button = (name: string) => {
    function StubButton(props: { readonly label?: string }) {
      return React.createElement("button", { type: "button", "data-stub": name }, props.label ?? null);
    }
    return StubButton;
  };
  function TrashStub() {
    return React.createElement("button", { type: "button" }, "trash");
  }
  return {
    AdminActionButton: button("AdminActionButton"),
    AdminRestoreButton: button("AdminRestoreButton"),
    AdminTitleEditButton: button("AdminTitleEditButton"),
    AdminTrashToggle: TrashStub,
    ConfirmInlineAction: button("ConfirmInlineAction"),
    useAdminToast: () => ({ pushToast: vi.fn() }),
  };
});

import { TaxonomyPanel } from "@/components/admin/TaxonomyPanel";

const base = { disciplineId: null, slug: "", nameIt: "", descriptionPt: null, descriptionIt: null };
const categories: readonly CategoryRecord[] = [
  { ...base, id: "cat-child", parentId: "cat-root", slug: "filha", namePt: "Filha", nameIt: "Figlia", position: 1 },
  { ...base, id: "cat-grand", parentId: "cat-child", slug: "neta", namePt: "Neta", nameIt: "Nipote", position: 1 },
  { ...base, id: "cat-root", parentId: null, slug: "raiz", namePt: "Raiz", nameIt: "Radice", position: 0 },
];

function render(section?: "all" | "disciplines" | "categories" | "keywords"): string {
  return renderToStaticMarkup(
    createElement(TaxonomyPanel, {
      disciplines: [],
      categories,
      tags: [],
      onRefresh: async () => undefined,
      ...(section ? { section } : {}),
    }),
  );
}

describe("TaxonomyPanel — árvore de categorias e seção dedicada (issue #109)", () => {
  it("renderiza categorias em ordem de árvore com indentação por profundidade e campo Categoria mãe", () => {
    const html = render("categories");
    expect(html).toContain("adminStudio.taxonomy.categoriesLabel");
    expect(html).not.toContain("adminStudio.taxonomy.disciplinesTitle");
    expect(html).not.toContain("adminStudio.taxonomy.tagsLabel");

    const rootIdx = html.indexOf("Raiz");
    expect(rootIdx).toBeGreaterThan(-1);

    // A ordem da árvore é a da lista (<ul>), não a do <select> de categoria mãe.
    const listHtml = html.slice(html.indexOf("<ul"));
    const listRootIdx = listHtml.indexOf("Raiz");
    const listChildIdx = listHtml.indexOf("Filha");
    const listGrandIdx = listHtml.indexOf("Neta");
    expect(listRootIdx).toBeGreaterThan(-1);
    expect(listChildIdx).toBeGreaterThan(listRootIdx);
    expect(listGrandIdx).toBeGreaterThan(listChildIdx);

    expect(listHtml).toContain("padding-left:16px");
    expect(listHtml).toContain("padding-left:36px");
    expect(listHtml).toContain("padding-left:56px");

    expect(html).toContain('aria-label="adminStudio.taxonomy.parentCategoryLabel"');
    expect(html).toContain("adminStudio.taxonomy.noParentCategory");
  });

  it("section=all exibe as três colunas; section=keywords exibe só palavras-chave", () => {
    const all = render();
    expect(all).toContain("adminStudio.taxonomy.disciplinesTitle");
    expect(all).toContain("adminStudio.taxonomy.categoriesLabel");
    expect(all).toContain("adminStudio.taxonomy.tagsLabel");

    const keywords = render("keywords");
    expect(keywords).toContain("adminStudio.taxonomy.tagsLabel");
    expect(keywords).not.toContain("adminStudio.taxonomy.categoriesLabel");
  });
});
