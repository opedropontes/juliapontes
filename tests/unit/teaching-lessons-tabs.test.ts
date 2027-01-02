import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AdminLibraryLessonRecord } from "@/domain/admin/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) =>
    namespace ? `${namespace}.${key}` : key,
  useLocale: () => "pt",
}));

vi.mock("@/i18n/translate-key", () => ({
  useTranslateKey: () => (key: string) => key,
}));

vi.mock("@/components/admin/TaxonomyMultiPicker", () => ({
  TaxonomyMultiPicker: () => null,
}));

vi.mock("@/components/admin/ui", async () => {
  const React = await import("react");
  return {
    AdminLoadingStatus: () => null,
    AdminActionButton: function StubActionButton(props: {
      readonly label?: string;
      readonly tooltip?: string;
      readonly disabled?: boolean;
      readonly type?: string;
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
    AdminListToolbar: function StubToolbar(props: { readonly actions?: unknown }) {
      return React.createElement("div", { "data-testid": "list-toolbar" }, props.actions as never);
    },
    AdminPagination: () => null,
    ConfirmInlineAction: function StubConfirm(props: { readonly triggerLabel?: string }) {
      return React.createElement("button", { type: "button" }, props.triggerLabel ?? null);
    },
    EmptyStateCard: function StubEmpty(props: {
      readonly title?: string;
      readonly description?: string;
    }) {
      return React.createElement("div", null, props.title ?? null, " ", props.description ?? null);
    },
    AdminSearchableEntityPicker: () => null,
    FreeAreaBadge: () => null,
    FreeAreaFields: () => null,
    buildPagedListUrl: () => "/api/admin/lessons",
    useAdminPagedList: (initialData: unknown) => ({
      data: initialData,
      loading: false,
      error: false,
      reload: () => undefined,
    }),
    useDebouncedValue: (value: string) => value,
    handleIntegerKeyDown: () => undefined,
    sanitizeIntegerInput: (value: string) => value,
    adminApiFetch: vi.fn(),
    useAdminApi: () => ({
      request: vi.fn(),
      errorTitle: (key?: string | null) => key ?? "errors.generic",
      errorToast: vi.fn(),
    }),
    useAdminToast: () => ({ pushToast: vi.fn() }),
  };
});

const editorProps = vi.hoisted(() => ({
  prerequisites: [] as Record<string, unknown>[],
  contentLinks: [] as Record<string, unknown>[],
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
        "data-disabled": String(props.disabled),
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
        "data-disabled": String(props.disabled),
      });
    },
  };
});

import { CoursesLessonForm } from "@/components/admin/courses/CoursesLessonForm";
import { CoursesLessonsPanel } from "@/components/admin/courses/CoursesLessonsPanel";
import {
  LESSON_DETAIL_TAB_IDS,
  isLessonDetailTabId,
  lessonDetailTabs,
  lessonTitle,
  type LessonDetailTabId,
} from "@/components/admin/courses/courses-helpers";

const LESSON_ID = "01950000-0000-7000-8000-000000000101";

const lessonRecord: AdminLibraryLessonRecord = {
  id: LESSON_ID,
  titlePt: "Aula 1 · Vogais",
  titleIt: "Lezione 1 · Vocali",
  summaryPt: "Resumo da aula",
  summaryIt: "Riassunto della lezione",
  contentNotesPt: "Notas didáticas",
  contentNotesIt: "Note didattiche",
  videoProvider: "YOUTUBE",
  videoExternalId: "M7lc1UVf-VE",
  durationSeconds: 840,
  isFreePreview: false,
  isFreeArea: false,
  freeAreaUntil: null,
  indexInTutor: false,
  usageCount: 0,
  courses: [],
  categoryIds: [],
  tagIds: [],
  disciplineIds: [],
};

const taxonomy: TaxonomySnapshot = { disciplines: [], categories: [], tags: [] };
const noop = (): void => undefined;

const TAB_LABEL_KEYS: Readonly<Record<LessonDetailTabId, string>> = {
  data: "adminStudio.entityTabs.data",
  prerequisites: "adminStudio.entityTabs.prerequisites",
  materials: "adminStudio.entityTabs.materials",
  lists: "adminStudio.entityTabs.lists",
  quizzes: "adminStudio.entityTabs.quizzes",
};

function renderForm(overrides: Partial<Parameters<typeof CoursesLessonForm>[0]> = {}): string {
  return renderToStaticMarkup(
    createElement(CoursesLessonForm, {
      lesson: lessonRecord,
      taxonomy,
      locale: "pt",
      onCancel: noop,
      onSaved: noop,
      ...overrides,
    }),
  );
}

describe("lessonDetailTabs — configuração das abas da Aula (Fase E5, #125)", () => {
  it("edição: mantém as 5 abas na ordem Dados/Pré-requisitos/Materiais/Listas/Quizzes, todas habilitadas", () => {
    const tabs = lessonDetailTabs({
      editing: true,
      labelFor: (id) => `label:${id}`,
      saveFirstHint: "Salve o item para configurar…",
    });
    expect(tabs.map((tab) => tab.id)).toEqual([
      "data",
      "prerequisites",
      "materials",
      "lists",
      "quizzes",
    ]);
    expect(tabs.map((tab) => tab.id)).toEqual([...LESSON_DETAIL_TAB_IDS]);
    for (const tab of tabs) {
      expect(tab.label).toBe(`label:${tab.id}`);
      expect(tab.disabled, `${tab.id} não deveria ficar desabilitada`).not.toBe(true);
      expect(tab.tooltip).toBeUndefined();
    }
  });

  it("criação: só Dados habilitada; as 4 abas de relação ficam desabilitadas com a dica de salvar", () => {
    const hint = "Salve o item para configurar…";
    const tabs = lessonDetailTabs({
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

  it("isLessonDetailTabId aceita só os ids conhecidos", () => {
    for (const id of LESSON_DETAIL_TAB_IDS) {
      expect(isLessonDetailTabId(id)).toBe(true);
    }
    expect(isLessonDetailTabId("lessons")).toBe(false);
    expect(isLessonDetailTabId("courses")).toBe(false);
    expect(isLessonDetailTabId("bogus")).toBe(false);
    expect(isLessonDetailTabId("")).toBe(false);
  });

  it("lessonTitle prioriza o locale, cai no outro idioma e por fim nos 8 primeiros caracteres do id", () => {
    expect(lessonTitle(lessonRecord, "pt")).toBe("Aula 1 · Vogais");
    expect(lessonTitle(lessonRecord, "it")).toBe("Lezione 1 · Vocali");
    expect(lessonTitle({ ...lessonRecord, titleIt: "" }, "it")).toBe("Aula 1 · Vogais");
    expect(lessonTitle({ ...lessonRecord, titlePt: " ", titleIt: "" }, "pt")).toBe(LESSON_ID.slice(0, 8));
  });
});

describe("CoursesLessonForm — abas de detalhe da Aula (Fase E5, #125)", () => {
  it("edição: exibe as 5 abas habilitadas, a aba Dados ativa com o formulário atual, sem pré-requisitos embutidos e sem dica de salvar", () => {
    const html = renderForm();
    expect(html.match(/role="radio"/g)?.length).toBe(5);
    for (const key of Object.values(TAB_LABEL_KEYS)) {
      expect(html).toContain(key);
    }
    expect(html).not.toContain('disabled=""');
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.entityTabs\.data/u);
    expect(html).toContain("adminStudio.lessons.formTitleEdit");
    expect(html).toContain('id="lesson-form-title-pt"');
    expect(html).toContain('value="Aula 1 · Vogais"');
    expect(html).toContain("adminStudio.lessons.saveCta");
    expect(html).not.toContain("adminStudio.entityTabs.saveFirstHint");
    expect(html).not.toContain('role="note"');
    expect(html).not.toContain('data-testid="prerequisites-editor"');
    expect(html).not.toContain('data-testid="content-links-editor"');
    expect(editorProps.prerequisites).toHaveLength(0);
    expect(editorProps.contentLinks).toHaveLength(0);
  });

  it("criação: só Dados habilitada; abas de relação desabilitadas com a dica e o formulário de criação", () => {
    const html = renderForm({ lesson: null });
    expect(html.match(/role="radio"/g)?.length).toBe(5);
    expect(html.match(/disabled=""/g)?.length).toBe(4);
    expect(html).toContain('role="note"');
    expect(html).toContain("adminStudio.entityTabs.saveFirstHint");
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.entityTabs\.data/u);
    expect(html).toContain("adminStudio.lessons.formTitleNew");
    expect(html).toContain('id="lesson-form-title-pt"');
    expect(html).not.toContain('data-testid="prerequisites-editor"');
    expect(html).not.toContain('data-testid="content-links-editor"');
  });

  it("aba Pré-requisitos: passa entityType LESSON, o id da aula, o locale e disabled ao editor", () => {
    editorProps.prerequisites.length = 0;
    const html = renderForm({ initialTab: "prerequisites" });
    expect(html).toContain('data-testid="prerequisites-editor"');
    expect(html).toContain('data-entity-type="LESSON"');
    expect(html).toContain(`data-entity-id="${LESSON_ID}"`);
    expect(html).toContain('data-locale="pt"');
    expect(html).toContain('data-disabled="false"');
    expect(editorProps.prerequisites).toHaveLength(1);
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.entityTabs\.prerequisites/u);
    expect(html).not.toContain('id="lesson-form-title-pt"');
    expect(html).toContain("adminStudio.entityTabs.closeCta");
    expect(html).toContain("Aula 1 · Vogais");
  });

  it("aba Pré-requisitos em IT: usa o título IT da aula no cabeçalho e o locale it no editor", () => {
    editorProps.prerequisites.length = 0;
    const html = renderForm({ initialTab: "prerequisites", locale: "it" });
    expect(html).toContain('data-locale="it"');
    expect(html).toContain("Lezione 1 · Vocali");
  });

  it.each([
    ["materials", "MATERIAL"],
    ["lists", "EXERCISE_LIST"],
    ["quizzes", "QUIZ"],
  ] as const)(
    "aba %s: renderiza ContentLinksEditor com parentType LESSON, o id da aula e kind %s",
    (tab, kind) => {
      const html = renderForm({ initialTab: tab });
      expect(html).toContain('data-testid="content-links-editor"');
      expect(html).toContain('data-parent-type="LESSON"');
      expect(html).toContain(`data-parent-id="${LESSON_ID}"`);
      expect(html).toContain(`data-kind="${kind}"`);
      expect(html).toContain('data-locale="pt"');
      expect(html).toContain('data-disabled="false"');
      expect(html).toMatch(
        new RegExp(`aria-checked="true"[^>]*>[\\s\\S]*?adminStudio\\.entityTabs\\.${tab}`, "u"),
      );
      expect(html).not.toContain('id="lesson-form-title-pt"');
      expect(html).not.toContain('data-testid="prerequisites-editor"');
    },
  );

  it("aba de vínculo não renderiza o formulário de Dados e mostra o botão Fechar habilitado", () => {
    const html = renderForm({ initialTab: "quizzes" });
    expect(html).not.toContain("<form>");
    expect(html).not.toContain('id="lesson-form-title-pt"');
    expect(html).toMatch(
      /<button[^>]*title="adminStudio\.entityTabs\.closeCta"[^>]*>adminStudio\.entityTabs\.closeCta<\/button>/u,
    );
  });
});

describe("CoursesLessonsPanel — edição em abas da Aula (Fase E5, #125)", () => {
  it("abre a edição com as 5 abas habilitadas quando initialEditingId aponta para uma aula existente", () => {
    const html = renderToStaticMarkup(
      createElement(CoursesLessonsPanel, {
        initialData: { items: [lessonRecord], total: 1, page: 1, pageSize: 10 },
        products: [],
        taxonomy,
        locale: "pt",
        initialEditingId: LESSON_ID,
      }),
    );
    expect(html.match(/role="radio"/g)?.length).toBe(5);
    expect(html).not.toMatch(/<button[^>]*role="radio"[^>]*disabled=""/u);
    expect(html).toContain("adminStudio.lessons.formTitleEdit");
    expect(html).toContain('id="lesson-form-title-pt"');
    expect(html).toContain('value="Aula 1 · Vogais"');
    expect(html).toContain("adminStudio.entityTabs.prerequisites");
    expect(html).toContain("adminStudio.entityTabs.materials");
    expect(html).toContain("adminStudio.entityTabs.lists");
    expect(html).toContain("adminStudio.entityTabs.quizzes");
  });

  it("mantém o formulário fechado quando initialEditingId não existe na página inicial", () => {
    const html = renderToStaticMarkup(
      createElement(CoursesLessonsPanel, {
        initialData: { items: [lessonRecord], total: 1, page: 1, pageSize: 10 },
        products: [],
        taxonomy,
        locale: "pt",
        initialEditingId: "01950000-0000-7000-8000-00000000ffff",
      }),
    );
    expect(html).not.toContain('id="lesson-form-title-pt"');
    expect(html).not.toContain('role="radiogroup"');
  });
});
