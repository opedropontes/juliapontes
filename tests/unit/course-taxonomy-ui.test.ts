import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AdminProductCourseSummary } from "@/domain/admin/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import {
  buildCategorySelectOptions,
  categoryIndentClass,
  taxonomyLabel,
  toggleSelectedId,
} from "@/components/admin/taxonomy-multi-helpers";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) =>
    namespace ? `${namespace}.${key}` : key,
}));

vi.mock("@/i18n/translate-key", () => ({
  useTranslateKey: () => (key: string) => key,
}));

vi.mock("@/i18n/navigation", async () => {
  const React = await import("react");
  return {
    Link: function StubLink(props: {
      readonly href: string;
      readonly children?: unknown;
      readonly className?: string;
      readonly prefetch?: boolean;
    }) {
      return React.createElement("a", { href: props.href }, props.children as never);
    },
  };
});

vi.mock("@/components/admin/MediaLibraryModal", () => ({
  MediaLibraryModal: () => null,
}));

vi.mock("@/components/admin/ui", async () => {
  const React = await import("react");
  return {
    AdminActionButton: function StubActionButton(props: {
      readonly label?: string;
      readonly tooltip?: string;
      readonly disabled?: boolean;
      readonly type?: string;
      readonly variant?: string;
    }) {
      return React.createElement(
        "button",
        {
          type: props.type ?? "button",
          title: props.tooltip ?? "",
          disabled: props.disabled ?? false,
        },
        props.label ?? null,
      );
    },
    AdminInlineFormPanel: function StubInlineForm(props: {
      readonly title?: string;
      readonly submitLabel?: string;
      readonly cancelLabel?: string;
      readonly children?: unknown;
    }) {
      return React.createElement(
        "form",
        null,
        React.createElement("h2", null, props.title ?? ""),
        props.children as never,
        React.createElement("button", { type: "submit" }, props.submitLabel ?? ""),
        React.createElement("button", { type: "button" }, props.cancelLabel ?? ""),
      );
    },
    AdminListToolbar: function StubToolbar(props: {
      readonly totalCount?: number;
      readonly actions?: unknown;
      readonly filters?: unknown;
    }) {
      return React.createElement("div", null, props.actions as never, props.filters as never);
    },
    AdminPagination: () => null,
    AdminRestoreButton: function StubRestore(props: { readonly itemLabel?: string }) {
      return React.createElement("button", { type: "button" }, props.itemLabel ?? null);
    },
    AdminTitleEditButton: function StubTitleEdit(props: { readonly label?: string }) {
      return React.createElement("span", null, props.label ?? null);
    },
    AdminTrashToggle: () => null,
    CefrMultiSelect: () => null,
    CommercialRuleSelectField: () => null,
    ConfirmInlineAction: function StubConfirm(props: { readonly triggerLabel?: string }) {
      return React.createElement("button", { type: "button" }, props.triggerLabel ?? null);
    },
    EmptyStateCard: function StubEmpty(props: {
      readonly title?: string;
      readonly description?: string;
    }) {
      return React.createElement("div", null, props.title ?? null, " ", props.description ?? null);
    },
    HelpTooltip: () => null,
    FreeAreaBadge: () => null,
    FreeAreaFields: () => null,
    handleBrlDecimalKeyDown: () => undefined,
    handleIntegerKeyDown: () => undefined,
    sanitizeBrlDecimalInput: (value: string) => value,
    sanitizeIntegerInput: (value: string) => value,
    resolveInitialCommercialRuleId: () => "",
    useAdminToast: () => ({ pushToast: vi.fn() }),
  };
});

import { TaxonomyMultiPicker } from "@/components/admin/TaxonomyMultiPicker";
import { CourseProductForm } from "@/components/admin/courses/CourseProductForm";
import { CoursesCatalogPanel } from "@/components/admin/courses/CoursesCatalogPanel";
import { useCourseProductForm } from "@/components/admin/courses/useCourseProductForm";

const CAT_ROOT = "01950000-0000-7000-8000-000000000501";
const CAT_CHILD = "01950000-0000-7000-8000-000000000502";
const CAT_DELETED = "01950000-0000-7000-8000-000000000503";
const DISC_A = "01950000-0000-7000-8000-000000000601";
const DISC_B = "01950000-0000-7000-8000-000000000602";
const TAG_A = "01950000-0000-7000-8000-000000000701";

const taxonomy: TaxonomySnapshot = {
  disciplines: [
    {
      id: DISC_A,
      slug: "italiano",
      legacyCode: null,
      namePt: "Italiano",
      nameIt: "Italiano",
      descriptionPt: null,
      descriptionIt: null,
      position: 1,
      isActive: true,
    },
    {
      id: DISC_B,
      slug: "portugues",
      legacyCode: null,
      namePt: "Português",
      nameIt: "Portoghese",
      descriptionPt: null,
      descriptionIt: null,
      position: 2,
      isActive: true,
    },
  ],
  categories: [
    {
      id: CAT_ROOT,
      parentId: null,
      disciplineId: null,
      slug: "gramatica",
      namePt: "Gramática",
      nameIt: "Grammatica",
      descriptionPt: null,
      descriptionIt: null,
      position: 1,
    },
    {
      id: CAT_CHILD,
      parentId: CAT_ROOT,
      disciplineId: null,
      slug: "verbos",
      namePt: "Verbos",
      nameIt: "Verbi",
      descriptionPt: null,
      descriptionIt: null,
      position: 1,
    },
    {
      id: CAT_DELETED,
      parentId: null,
      disciplineId: null,
      slug: "excluida",
      namePt: "Excluída",
      nameIt: "Eliminata",
      descriptionPt: null,
      descriptionIt: null,
      position: 2,
      deletedAt: "2026-12-29T00:00:00.000Z",
    },
  ],
  tags: [
    { id: TAG_A, slug: "conversacao", namePt: "Conversação", nameIt: "Conversazione" },
  ],
};

const baseProduct: AdminProductCourseSummary = {
  id: "01950000-0000-7000-8000-000000000801",
  productType: "RECORDED_COURSE",
  sellableType: null,
  sellableId: null,
  discipline: "ITALIAN",
  level: "ALL",
  cefrLevels: [],
  commercialRuleId: null,
  priceCents: 19900,
  billingInterval: "ONE_TIME",
  maxInstallments: 1,
  creditsGranted: 0,
  includesAiTutor: false,
  status: "PUBLISHED",
  coverImagePath: null,
  slugPt: "curso-a1",
  titlePt: "Curso A1",
  subtitlePt: "Curso completo de italiano.",
  slugIt: "corso-a1",
  titleIt: "Corso A1",
  subtitleIt: "Corso completo di italiano.",
  courseId: "01950000-0000-7000-8000-000000000901",
  workloadHours: 10,
  certificateEnabled: true,
  isFreeArea: false,
  freeAreaUntil: null,
  modules: [],
  cohorts: [],
  categoryIds: [CAT_CHILD],
  disciplineIds: [DISC_A],
  tagIds: [TAG_A],
  deletedAt: null,
};

describe("Course taxonomy helpers — seleção múltipla (issue #117)", () => {
  it("alterna um id preservando a ordem de seleção", () => {
    expect(toggleSelectedId([], CAT_ROOT)).toEqual([CAT_ROOT]);
    expect(toggleSelectedId([CAT_ROOT], CAT_CHILD)).toEqual([CAT_ROOT, CAT_CHILD]);
    expect(toggleSelectedId([CAT_ROOT, CAT_CHILD], CAT_ROOT)).toEqual([CAT_CHILD]);
  });

  it("monta as opções de categoria em ordem de árvore, com profundidade e rótulo do locale", () => {
    const pt = buildCategorySelectOptions(taxonomy.categories, "pt");
    expect(pt.map((o) => [o.id, o.label, o.depth])).toEqual([
      [CAT_ROOT, "Gramática", 0],
      [CAT_CHILD, "Verbos", 1],
    ]);
    const it = buildCategorySelectOptions(taxonomy.categories, "it");
    expect(it.map((o) => o.label)).toEqual(["Grammatica", "Verbi"]);
    expect(buildCategorySelectOptions(taxonomy.categories, "pt").some((o) => o.id === CAT_DELETED)).toBe(false);
  });

  it("mapeia profundidade para classes de indentação estáticas e cai no PT quando o IT está vazio", () => {
    expect(categoryIndentClass(0)).toBe("pl-0");
    expect(categoryIndentClass(1)).toBe("pl-4");
    expect(categoryIndentClass(2)).toBe("pl-8");
    expect(categoryIndentClass(9)).toBe("pl-10");
    expect(taxonomyLabel("Gramática", "", "it")).toBe("Gramática");
    expect(taxonomyLabel("Gramática", "Grammatica", "it")).toBe("Grammatica");
  });
});

describe("TaxonomyMultiPicker — seletores múltiplos com árvore de categorias (issue #117)", () => {
  it("renderiza disciplinas, categorias (árvore) e palavras-chave com os itens selecionados marcados", () => {
    const html = renderToStaticMarkup(
      createElement(TaxonomyMultiPicker, {
        idPrefix: "prod-tax",
        locale: "pt",
        taxonomy,
        selectedCategoryIds: [CAT_CHILD],
        selectedDisciplineIds: [DISC_A],
        selectedTagIds: [TAG_A],
        onCategoryIdsChange: () => undefined,
        onDisciplineIdsChange: () => undefined,
        onTagIdsChange: () => undefined,
      }),
    );
    expect(html).toContain("adminStudio.taxonomy.disciplinesTitle");
    expect(html).toContain("adminStudio.taxonomy.categoriesLabel");
    expect(html).toContain("adminStudio.taxonomy.tagsLabel");
    expect(html).toContain("Gramática");
    expect(html).toContain("Verbos");
    expect(html).toContain("Português");
    expect(html).toContain("Conversação");
    expect(html).toContain('id="prod-tax-category-' + CAT_CHILD + '"');
    expect(html).toMatch(new RegExp(`id="prod-tax-category-${CAT_CHILD}"[^>]*checked`));
    expect(html).toMatch(new RegExp(`id="prod-tax-discipline-${DISC_A}"[^>]*checked`));
    expect(html).not.toMatch(new RegExp(`id="prod-tax-discipline-${DISC_B}"[^>]*checked`));
    expect(html).toMatch(new RegExp(`id="prod-tax-tag-${TAG_A}"[^>]*checked`));
    expect(html).toContain("pl-4");
    expect(html).not.toContain("Excluída");
  });

  it("usa os nomes em italiano no locale it e respeita disabled", () => {
    const html = renderToStaticMarkup(
      createElement(TaxonomyMultiPicker, {
        idPrefix: "prod-tax",
        locale: "it",
        taxonomy,
        selectedCategoryIds: [],
        selectedDisciplineIds: [],
        selectedTagIds: [],
        onCategoryIdsChange: () => undefined,
        onDisciplineIdsChange: () => undefined,
        onTagIdsChange: () => undefined,
        disabled: true,
      }),
    );
    expect(html).toContain("Grammatica");
    expect(html).toContain("Verbi");
    expect(html).toContain("Portoghese");
    expect(html).toContain("Conversazione");
    expect(html).toMatch(/<fieldset[^>]*disabled/);
  });

  it("mostra orientação quando não há disciplinas, categorias ou palavras-chave", () => {
    const html = renderToStaticMarkup(
      createElement(TaxonomyMultiPicker, {
        idPrefix: "prod-tax",
        locale: "pt",
        taxonomy: { disciplines: [], categories: [], tags: [] },
        selectedCategoryIds: [],
        selectedDisciplineIds: [],
        selectedTagIds: [],
        onCategoryIdsChange: () => undefined,
        onDisciplineIdsChange: () => undefined,
        onTagIdsChange: () => undefined,
      }),
    );
    expect(html).toContain("adminStudio.taxonomy.emptyDisciplines");
    expect(html).toContain("adminStudio.taxonomy.emptyCategories");
    expect(html).toContain("adminStudio.taxonomy.emptyTags");
  });
});

function CourseFormHarness({ locale, initialTaxonomy }: { readonly locale: "pt" | "it"; readonly initialTaxonomy: TaxonomySnapshot }) {
  const form = useCourseProductForm({
    initialCommercialRules: [],
    setProducts: () => undefined,
    refreshCoursesList: async () => undefined,
  });
  return createElement(CourseProductForm, { form, locale, taxonomy: initialTaxonomy });
}

describe("CourseProductForm — bloco de taxonomia N-N do curso (issue #117)", () => {
  it("renderiza a seção de classificação com os três seletores múltiplos", () => {
    const html = renderToStaticMarkup(
      createElement(CourseFormHarness, { locale: "pt", initialTaxonomy: taxonomy }),
    );
    expect(html).toContain("adminStudio.courseTaxonomy.legend");
    expect(html).toContain("adminStudio.taxonomy.disciplinesTitle");
    expect(html).toContain("adminStudio.taxonomy.categoriesLabel");
    expect(html).toContain("adminStudio.taxonomy.tagsLabel");
    expect(html).toContain('id="prod-taxonomy-category-' + CAT_ROOT + '"');
    expect(html).toContain("Verbos");
  });
});

describe("CoursesCatalogPanel — sem módulos embutidos (issue #117)", () => {
  const noop = () => undefined;

  function renderPanel() {
    return renderToStaticMarkup(
      createElement(CoursesCatalogPanel, {
        locale: "pt",
        products: [baseProduct],
        setProducts: noop,
        showTrashCourses: false,
        setShowTrashCourses: noop,
        refreshCoursesList: async () => undefined,
        initialCommercialRules: [],
        taxonomy,
      }),
    );
  }

  it("não oferece gestão embutida de módulos: sem 'Gerenciar grade e turmas' e sem formulário de módulo", () => {
    const html = renderPanel();
    expect(html).not.toContain("adminStudio.manageCurriculumCta");
    expect(html).not.toContain("adminStudio.addModuleCta");
    expect(html).not.toContain("adminStudio.closeCurriculumCta");
    expect(html).not.toContain("adminStudio.courseBuilder.tabCurriculum");
    expect(html).not.toContain("adminStudio.courseBuilder.newModuleTitle");
    expect(html).not.toContain("adminStudio.courseBuilder.attachToModuleCta");
  });

  it("encaminha a gestão de módulos para /admin/ensino/modulos (relações N-N course_modules)", () => {
    const html = renderPanel();
    expect(html).toContain("adminStudio.coursesLifecycle.manageModulesCta");
    expect(html).toContain('href="/admin/ensino/modulos"');
  });

  it("mantém o ciclo de vida do curso (editar, pausar, arquivar, excluir) e a contagem de módulos/turmas", () => {
    const html = renderPanel();
    expect(html).toContain("Curso A1");
    expect(html).toContain("adminStudio.editCta");
    expect(html).toContain("adminStudio.coursesLifecycle.pauseCta");
    expect(html).toContain("adminStudio.coursesLifecycle.archiveCta");
    expect(html).toContain("adminStudio.deleteCta");
    expect(html).toContain("adminStudio.courseBuilder.modulesWord");
  });
});
