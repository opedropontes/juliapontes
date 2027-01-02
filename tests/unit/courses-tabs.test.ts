import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AdminProductCourseSummary } from "@/domain/admin/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) =>
    namespace ? `${namespace}.${key}` : key,
  useLocale: () => "pt",
}));

vi.mock("@/i18n/translate-key", () => ({
  useTranslateKey: () => (key: string) => key,
}));

vi.mock("@/i18n/navigation", async () => {
  const React = await import("react");
  return {
    Link: function StubLink(props: { readonly href: string; readonly children?: unknown }) {
      return React.createElement("a", { href: props.href }, props.children as never);
    },
    useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
    usePathname: () => "/pt/admin/ensino/cursos",
  };
});

vi.mock("@/components/admin/TaxonomyMultiPicker", () => ({
  TaxonomyMultiPicker: () => null,
}));

vi.mock("@/components/admin/ui", async () => {
  const React = await import("react");
  return {
    AdminActionButton: function StubActionButton(props: {
      readonly label?: string;
      readonly tooltip?: string;
      readonly disabled?: boolean;
      readonly variant?: string;
    }) {
      return React.createElement(
        "button",
        {
          type: "button",
          title: props.tooltip ?? "",
          disabled: props.disabled ?? false,
          "data-variant": props.variant ?? "",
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
    CefrMultiSelect: () => null,
    CommercialRuleSelectField: () => null,
    FreeAreaBadge: () => null,
    FreeAreaFields: () => null,
    HelpTooltip: () => null,
    handleBrlDecimalKeyDown: () => undefined,
    handleIntegerKeyDown: () => undefined,
    sanitizeBrlDecimalInput: (value: string) => value,
    sanitizeIntegerInput: (value: string) => value,
  };
});

const editorProps = vi.hoisted(() => ({
  prerequisites: [] as Record<string, unknown>[],
  contentLinks: [] as Record<string, unknown>[],
  courseModules: [] as Record<string, unknown>[],
}));

vi.mock("@/components/admin/teaching/PrerequisitesEditor", async () => {
  const React = await import("react");
  return {
    PrerequisitesEditor: (props: Record<string, unknown>) => {
      editorProps.prerequisites.push(props);
      return React.createElement("div", {
        "data-testid": "prerequisites-editor",
        "data-entity-type": String(props.entityType),
        "data-entity-id": String(props.entityId),
        "data-locale": String(props.locale),
      });
    },
  };
});

vi.mock("@/components/admin/teaching/ContentLinksEditor", async () => {
  const React = await import("react");
  return {
    ContentLinksEditor: (props: Record<string, unknown>) => {
      editorProps.contentLinks.push(props);
      return React.createElement("div", {
        "data-testid": "content-links-editor",
        "data-parent-type": String(props.parentType),
        "data-parent-id": String(props.parentId),
        "data-kind": String(props.kind),
        "data-locale": String(props.locale),
      });
    },
  };
});

vi.mock("@/components/admin/teaching/CourseModulesEditor", async () => {
  const React = await import("react");
  return {
    CourseModulesEditor: (props: Record<string, unknown>) => {
      editorProps.courseModules.push(props);
      return React.createElement("div", {
        "data-testid": "course-modules-editor",
        "data-course-id": String(props.courseId),
        "data-locale": String(props.locale),
      });
    },
  };
});

import type { CourseProductFormController } from "@/components/admin/courses/useCourseProductForm";
import { CourseProductForm } from "@/components/admin/courses/CourseProductForm";
import {
  COURSE_DETAIL_TAB_IDS,
  courseDetailTabs,
  courseEntityIdForProduct,
  isCourseDetailTabId,
  type CourseDetailTabId,
} from "@/components/admin/courses/courses-helpers";

const PRODUCT_ID = "01950000-0000-7000-8000-000000000801";
const COURSE_ID = "01950000-0000-7000-8000-000000000901";
const SELLABLE_COURSE_ID = "01950000-0000-7000-8000-000000000902";

const taxonomy: TaxonomySnapshot = { disciplines: [], categories: [], tags: [] };

const product: AdminProductCourseSummary = {
  id: PRODUCT_ID,
  productType: "RECORDED_COURSE",
  sellableType: null,
  sellableId: null,
  discipline: "ITALIAN",
  level: "ALL",
  cefrLevels: [],
  commercialRuleId: null,
  priceCents: 29700,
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
  courseId: COURSE_ID,
  workloadHours: 12,
  certificateEnabled: true,
  isFreeArea: false,
  freeAreaUntil: null,
  modules: [],
  cohorts: [],
  categoryIds: [],
  disciplineIds: [],
  tagIds: [],
  deletedAt: null,
};

const noop = (): void => undefined;

/** Controlador falso do formulário de produto (apenas o que o render do CourseProductForm lê). */
function makeForm(overrides: Record<string, unknown> = {}): CourseProductFormController {
  return {
    editingProductId: PRODUCT_ID,
    prodLocale: "pt",
    setProdLocale: noop,
    prodType: "RECORDED_COURSE",
    setProdType: noop,
    prodDisc: "ITALIAN",
    setProdDisc: noop,
    prodCefrLevels: [],
    setProdCefrLevels: noop,
    prodCommercialRuleId: "",
    setProdCommercialRuleId: noop,
    prodStatus: "PUBLISHED",
    setProdStatus: noop,
    prodTitlePt: "Curso A1",
    setProdTitlePt: noop,
    prodSlugPt: "curso-a1",
    setProdSlugPt: noop,
    prodSubtitlePt: "Curso completo de italiano.",
    setProdSubtitlePt: noop,
    prodTitleIt: "Corso A1",
    setProdTitleIt: noop,
    prodSlugIt: "corso-a1",
    setProdSlugIt: noop,
    prodSubtitleIt: "Corso completo di italiano.",
    setProdSubtitleIt: noop,
    prodPriceReais: "297,00",
    setProdPriceReais: noop,
    prodCreditsGranted: "4",
    setProdCreditsGranted: noop,
    prodWorkloadHours: "12",
    setProdWorkloadHours: noop,
    prodCoverImagePath: "",
    setProdCoverImagePath: noop,
    prodCategoryIds: [],
    setProdCategoryIds: noop,
    prodDisciplineIds: [],
    setProdDisciplineIds: noop,
    prodTagIds: [],
    setProdTagIds: noop,
    prodErrors: {},
    setProdErrors: noop,
    prodTutor: true,
    setProdTutor: noop,
    prodCert: true,
    setProdCert: noop,
    prodIsFreeArea: false,
    setProdIsFreeArea: noop,
    prodFreeAreaUntil: "",
    setProdFreeAreaUntil: noop,
    savingProd: false,
    courseFormRef: { current: null },
    activeCommercialRules: [],
    selectedCommercialRule: null,
    paymentMethodLabel: () => "",
    parseProductPriceCents: () => null,
    handleSaveProduct: async () => undefined,
    requestCloseProductForm: noop,
    setCoverModalOpen: noop,
    ...overrides,
  } as unknown as CourseProductFormController;
}

function renderForm(overrides: Partial<Parameters<typeof CourseProductForm>[0]> = {}): string {
  return renderToStaticMarkup(
    createElement(CourseProductForm, {
      form: makeForm(),
      locale: "pt",
      taxonomy,
      product,
      ...overrides,
    }),
  );
}

const TAB_LABEL_KEYS: Readonly<Record<CourseDetailTabId, string>> = {
  data: "adminStudio.entityTabs.data",
  prerequisites: "adminStudio.entityTabs.prerequisites",
  modules: "adminStudio.entityTabs.modules",
  materials: "adminStudio.entityTabs.materials",
  lists: "adminStudio.entityTabs.lists",
  quizzes: "adminStudio.entityTabs.quizzes",
};

describe("courseDetailTabs — configuração das abas do Curso (Fase E3, #125)", () => {
  it("edição: mantém as 6 abas na ordem Dados/Pré-requisitos/Módulos/Materiais/Listas/Quizzes, todas habilitadas", () => {
    const tabs = courseDetailTabs({
      editing: true,
      labelFor: (id) => `label:${id}`,
      saveFirstHint: "Salve o item para configurar…",
    });
    expect(tabs.map((tab) => tab.id)).toEqual([
      "data",
      "prerequisites",
      "modules",
      "materials",
      "lists",
      "quizzes",
    ]);
    expect(tabs.map((tab) => tab.id)).toEqual([...COURSE_DETAIL_TAB_IDS]);
    for (const tab of tabs) {
      expect(tab.label).toBe(`label:${tab.id}`);
      expect(tab.disabled, `${tab.id} não deveria ficar desabilitada`).not.toBe(true);
      expect(tab.tooltip).toBeUndefined();
    }
  });

  it("criação: só Dados habilitada; as 5 abas de relação ficam desabilitadas com a dica de salvar", () => {
    const hint = "Salve o item para configurar…";
    const tabs = courseDetailTabs({
      editing: false,
      labelFor: (id) => `label:${id}`,
      saveFirstHint: hint,
    });
    expect(tabs[0]).toEqual({ id: "data", label: "label:data" });
    for (const tab of tabs.slice(1)) {
      expect(tab).toEqual({
        id: tab.id,
        label: `label:${tab.id}`,
        disabled: true,
        tooltip: hint,
      });
    }
  });

  it("isCourseDetailTabId aceita só os ids conhecidos", () => {
    for (const id of COURSE_DETAIL_TAB_IDS) {
      expect(isCourseDetailTabId(id)).toBe(true);
    }
    expect(isCourseDetailTabId("courses")).toBe(false);
    expect(isCourseDetailTabId("bogus")).toBe(false);
    expect(isCourseDetailTabId("")).toBe(false);
  });

  it("courseEntityIdForProduct resolve o id canônico do curso (linha de courses → sellable COURSE → null)", () => {
    expect(courseEntityIdForProduct(null)).toBeNull();
    expect(courseEntityIdForProduct(product)).toBe(COURSE_ID);
    expect(
      courseEntityIdForProduct({
        ...product,
        courseId: null,
        sellableType: "COURSE",
        sellableId: SELLABLE_COURSE_ID,
      }),
    ).toBe(SELLABLE_COURSE_ID);
    expect(
      courseEntityIdForProduct({
        ...product,
        courseId: null,
        sellableType: "MATERIAL",
        sellableId: SELLABLE_COURSE_ID,
      }),
    ).toBeNull();
    expect(
      courseEntityIdForProduct({ ...product, courseId: null, sellableType: "COURSE", sellableId: null }),
    ).toBeNull();
  });
});

describe("CourseProductForm — abas de detalhe do Curso (Fase E3, #125)", () => {
  it("edição: exibe as 6 abas habilitadas, a aba Dados ativa com o formulário atual e nenhuma dica de salvar", () => {
    const html = renderForm();
    expect(html.match(/role="radio"/g)?.length).toBe(6);
    for (const key of Object.values(TAB_LABEL_KEYS)) {
      expect(html).toContain(key);
    }
    expect(html).not.toContain('disabled=""');
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.entityTabs\.data/u);
    expect(html).toContain("adminStudio.coursesLifecycle.editTitle");
    expect(html).toContain('id="prod-type"');
    expect(html).toContain("adminStudio.courseTaxonomy.legend");
    expect(html).toContain("adminStudio.saveCta");
    expect(html).not.toContain("adminStudio.entityTabs.saveFirstHint");
    expect(html).not.toContain('role="note"');
  });

  it("criação: só Dados habilitada; abas de relação desabilitadas com a dica e o formulário de criação", () => {
    const html = renderForm({
      form: makeForm({ editingProductId: null }),
      product: null,
    });
    expect(html.match(/role="radio"/g)?.length).toBe(6);
    expect(html.match(/disabled=""/g)?.length).toBe(5);
    expect(html).toContain('role="note"');
    expect(html).toContain("adminStudio.entityTabs.saveFirstHint");
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.entityTabs\.data/u);
    expect(html).toContain("adminStudio.toggleNewProductCta");
    expect(html).toContain('id="prod-type"');
  });

  it("produto sem entidade COURSE (ex.: pacote 1-a-1): mantém as abas de relação bloqueadas com a dica", () => {
    const html = renderForm({
      product: { ...product, courseId: null, productType: "PRIVATE_LESSON_PACK" },
    });
    expect(html.match(/role="radio"/g)?.length).toBe(6);
    expect(html.match(/disabled=""/g)?.length).toBe(5);
    expect(html).toContain("adminStudio.entityTabs.saveFirstHint");
    expect(html).toContain('id="prod-type"');
  });

  it("aba Pré-requisitos: passa entityType COURSE, o id do curso e o locale ao editor", () => {
    editorProps.prerequisites.length = 0;
    const html = renderForm({ initialTab: "prerequisites" });
    expect(html).toContain('data-testid="prerequisites-editor"');
    expect(html).toContain('data-entity-type="COURSE"');
    expect(html).toContain(`data-entity-id="${COURSE_ID}"`);
    expect(html).toContain('data-locale="pt"');
    expect(editorProps.prerequisites).toHaveLength(1);
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.entityTabs\.prerequisites/u);
    expect(html).not.toContain('id="prod-type"');
    expect(html).toContain("adminStudio.entityTabs.closeCta");
    expect(html).toContain("Curso A1");
  });

  it("aba Módulos: renderiza CourseModulesEditor com o id do curso e o locale", () => {
    editorProps.courseModules.length = 0;
    const html = renderForm({ initialTab: "modules", locale: "it" });
    expect(html).toContain('data-testid="course-modules-editor"');
    expect(html).toContain(`data-course-id="${COURSE_ID}"`);
    expect(html).toContain('data-locale="it"');
    expect(editorProps.courseModules).toHaveLength(1);
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.entityTabs\.modules/u);
    expect(html).not.toContain('id="prod-type"');
  });

  it("curso comercial (sellableType COURSE): abas usam o sellableId quando não há linha própria em courses", () => {
    const html = renderForm({
      product: { ...product, courseId: null, sellableType: "COURSE", sellableId: SELLABLE_COURSE_ID },
      initialTab: "modules",
    });
    expect(html).toContain(`data-course-id="${SELLABLE_COURSE_ID}"`);
    expect(html).not.toContain('role="note"');
  });

  it.each([
    ["materials", "MATERIAL"],
    ["lists", "EXERCISE_LIST"],
    ["quizzes", "QUIZ"],
  ] as const)(
    "aba %s: renderiza ContentLinksEditor com parentType COURSE, o id do curso e kind %s",
    (tab, kind) => {
      const html = renderForm({ initialTab: tab });
      expect(html).toContain('data-testid="content-links-editor"');
      expect(html).toContain('data-parent-type="COURSE"');
      expect(html).toContain(`data-parent-id="${COURSE_ID}"`);
      expect(html).toContain(`data-kind="${kind}"`);
      expect(html).toContain('data-locale="pt"');
      expect(html).toMatch(
        new RegExp(`aria-checked="true"[^>]*>[\\s\\S]*?adminStudio\\.entityTabs\\.${tab}`, "u"),
      );
      expect(html).not.toContain('id="prod-type"');
    },
  );

  it("dicionários pt/it têm as chaves novas de adminStudio.courseModules", () => {
    for (const [label, messages] of [
      ["pt", ptMessages],
      ["it", itMessages],
    ] as const) {
      const studio = (messages as { readonly adminStudio: Record<string, unknown> }).adminStudio;
      const courseModules = studio.courseModules as Record<string, unknown> | undefined;
      for (const key of [
        "legend",
        "hint",
        "linkedCount",
        "linkedListLabel",
        "empty",
        "addLabel",
        "addPlaceholder",
        "linkCta",
        "unlinkCta",
        "noAvailable",
        "emptyCatalog",
        "loading",
        "loadError",
        "unavailable",
        "saved",
        "removed",
      ]) {
        expect(typeof courseModules?.[key], `${label}: courseModules.${key}`).toBe("string");
        expect((courseModules?.[key] as string).length, `${label}: courseModules.${key}`).toBeGreaterThan(0);
      }
    }
  });
});
