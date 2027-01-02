import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AdminSellableOption } from "@/domain/admin/types";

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
  lessons: [] as Record<string, unknown>[],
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

vi.mock("@/components/admin/teaching/ModuleLessonsEditor", async () => {
  const React = await import("react");
  return {
    ModuleLessonsEditor: (props: Record<string, unknown>) => {
      editorProps.lessons.push(props);
      const mod = props.module as { readonly id?: string } | undefined;
      const catalog = props.lessons as readonly unknown[] | undefined;
      return React.createElement("div", {
        "data-testid": "module-lessons-editor",
        "data-module-id": String(mod?.id ?? ""),
        "data-lessons-count": String(catalog?.length ?? 0),
        "data-locale": String(props.locale),
        "data-busy": String(props.busy),
        "data-busy-lesson-id": String(props.busyLessonId),
      });
    },
  };
});

import { ModuleForm } from "@/components/admin/teaching/ModuleForm";
import { ModulesPanel } from "@/components/admin/teaching/ModulesPanel";
import {
  EMPTY_MODULE_FORM,
  MODULE_DETAIL_TAB_IDS,
  isModuleDetailTabId,
  moduleDetailTabs,
  moduleFormValuesFrom,
  type ModuleDetailTabId,
  type ModulePanelRecord,
} from "@/components/admin/teaching/modules-helpers";

const moduleRecord: ModulePanelRecord = {
  id: "01950000-0000-7000-8000-000000000301",
  slug: "modulo-1",
  status: "DRAFT",
  position: 1,
  titlePt: "Módulo 1",
  titleIt: "Modulo 1",
  isFreeArea: false,
  freeAreaUntil: null,
  lessons: [{ lessonId: "l-1", position: 1, title: "Aula 1" }],
  courses: [{ courseId: "c-1", position: 1, title: "Curso A1" }],
};

const lessonOptions: readonly AdminSellableOption[] = [
  { id: "l-1", labelPt: "Aula 1", labelIt: "Lezione 1" },
  { id: "l-2", labelPt: "Aula 2", labelIt: "Lezione 2" },
  { id: "l-3", labelPt: "Aula 3", labelIt: "Lezione 3" },
];

const courseOptions: readonly AdminSellableOption[] = [
  { id: "c-1", labelPt: "Curso A1", labelIt: "Corso A1" },
  { id: "c-2", labelPt: "Curso B1", labelIt: "Corso B1" },
];

const lessonsTab = {
  lessons: lessonOptions,
  busy: false,
  busyLessonId: null as string | null,
  onAdd: () => undefined,
  onRemove: () => undefined,
};

const TAB_LABEL_KEYS: Readonly<Record<ModuleDetailTabId, string>> = {
  data: "adminStudio.entityTabs.data",
  prerequisites: "adminStudio.entityTabs.prerequisites",
  lessons: "adminStudio.entityTabs.lessons",
  materials: "adminStudio.entityTabs.materials",
  lists: "adminStudio.entityTabs.lists",
  quizzes: "adminStudio.entityTabs.quizzes",
};

function renderForm(overrides: Partial<Parameters<typeof ModuleForm>[0]> = {}): string {
  return renderToStaticMarkup(
    createElement(ModuleForm, {
      editing: true,
      module: moduleRecord,
      initialValues: moduleFormValuesFrom(moduleRecord),
      errors: {},
      saving: false,
      onSubmit: () => undefined,
      onCancel: () => undefined,
      locale: "pt",
      lessonsTab,
      ...overrides,
    }),
  );
}

describe("moduleDetailTabs — configuração das abas do Módulo (Fase E4, #125)", () => {
  it("edição: mantém as 6 abas na ordem Dados/Pré-requisitos/Aulas/Materiais/Listas/Quizzes, todas habilitadas", () => {
    const tabs = moduleDetailTabs({
      editing: true,
      labelFor: (id) => `label:${id}`,
      saveFirstHint: "Salve o item para configurar…",
    });
    expect(tabs.map((tab) => tab.id)).toEqual([
      "data",
      "prerequisites",
      "lessons",
      "materials",
      "lists",
      "quizzes",
    ]);
    expect(tabs.map((tab) => tab.id)).toEqual([...MODULE_DETAIL_TAB_IDS]);
    for (const tab of tabs) {
      expect(tab.label).toBe(`label:${tab.id}`);
      expect(tab.disabled, `${tab.id} não deveria ficar desabilitada`).not.toBe(true);
      expect(tab.tooltip).toBeUndefined();
    }
  });

  it("criação: só Dados habilitada; as 5 abas de relação ficam desabilitadas com a dica de salvar", () => {
    const hint = "Salve o item para configurar…";
    const tabs = moduleDetailTabs({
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

  it("isModuleDetailTabId aceita só os ids conhecidos", () => {
    for (const id of MODULE_DETAIL_TAB_IDS) {
      expect(isModuleDetailTabId(id)).toBe(true);
    }
    expect(isModuleDetailTabId("courses")).toBe(false);
    expect(isModuleDetailTabId("modules")).toBe(false);
    expect(isModuleDetailTabId("bogus")).toBe(false);
    expect(isModuleDetailTabId("")).toBe(false);
  });
});

describe("ModuleForm — abas de detalhe do Módulo (Fase E4, #125)", () => {
  it("edição: exibe as 6 abas habilitadas, a aba Dados ativa com o formulário atual e nenhuma dica de salvar", () => {
    const html = renderForm();
    expect(html.match(/role="radio"/g)?.length).toBe(6);
    for (const key of Object.values(TAB_LABEL_KEYS)) {
      expect(html).toContain(key);
    }
    expect(html).not.toContain('disabled=""');
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.entityTabs\.data/u);
    expect(html).toContain("adminStudio.modules.editTitle");
    expect(html).toContain('id="module-title-pt"');
    expect(html).toContain('value="Módulo 1"');
    expect(html).toContain("adminStudio.saveCta");
    expect(html).not.toContain("adminStudio.entityTabs.saveFirstHint");
    expect(html).not.toContain('role="note"');
  });

  it("criação: só Dados habilitada; abas de relação desabilitadas com a dica e o formulário de criação", () => {
    const html = renderForm({
      editing: false,
      module: null,
      initialValues: EMPTY_MODULE_FORM,
    });
    expect(html.match(/role="radio"/g)?.length).toBe(6);
    expect(html.match(/disabled=""/g)?.length).toBe(5);
    expect(html).toContain('role="note"');
    expect(html).toContain("adminStudio.entityTabs.saveFirstHint");
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.entityTabs\.data/u);
    expect(html).toContain("adminStudio.modules.newTitle");
    expect(html).toContain('id="module-title-pt"');
  });

  it("aba Pré-requisitos: passa entityType MODULE, o id do módulo, o locale e disabled ao editor", () => {
    editorProps.prerequisites.length = 0;
    const html = renderForm({ initialTab: "prerequisites" });
    expect(html).toContain('data-testid="prerequisites-editor"');
    expect(html).toContain('data-entity-type="MODULE"');
    expect(html).toContain(`data-entity-id="${moduleRecord.id}"`);
    expect(html).toContain('data-locale="pt"');
    expect(html).toContain('data-disabled="false"');
    expect(editorProps.prerequisites).toHaveLength(1);
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.entityTabs\.prerequisites/u);
    expect(html).not.toContain('id="module-title-pt"');
    expect(html).toContain("adminStudio.entityTabs.closeCta");
    expect(html).toContain("Módulo 1");

    const savingHtml = renderForm({ initialTab: "prerequisites", saving: true });
    expect(savingHtml).toContain('data-disabled="true"');
  });

  it("aba Aulas: renderiza ModuleLessonsEditor com o módulo, o catálogo de aulas, o locale e o estado de ocupado", () => {
    editorProps.lessons.length = 0;
    const html = renderForm({
      initialTab: "lessons",
      locale: "it",
      lessonsTab: { ...lessonsTab, busy: true, busyLessonId: "l-2" },
    });
    expect(html).toContain('data-testid="module-lessons-editor"');
    expect(html).toContain(`data-module-id="${moduleRecord.id}"`);
    expect(html).toContain('data-lessons-count="3"');
    expect(html).toContain('data-locale="it"');
    expect(html).toContain('data-busy="true"');
    expect(html).toContain('data-busy-lesson-id="l-2"');
    expect(editorProps.lessons).toHaveLength(1);
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.entityTabs\.lessons/u);
    expect(html).not.toContain('id="module-title-pt"');
    expect(html).toContain("adminStudio.entityTabs.closeCta");
    expect(html).toContain("Modulo 1");
  });

  it.each([
    ["materials", "MATERIAL"],
    ["lists", "EXERCISE_LIST"],
    ["quizzes", "QUIZ"],
  ] as const)(
    "aba %s: renderiza ContentLinksEditor com parentType MODULE, o id do módulo e kind %s",
    (tab, kind) => {
      const html = renderForm({ initialTab: tab });
      expect(html).toContain('data-testid="content-links-editor"');
      expect(html).toContain('data-parent-type="MODULE"');
      expect(html).toContain(`data-parent-id="${moduleRecord.id}"`);
      expect(html).toContain(`data-kind="${kind}"`);
      expect(html).toContain('data-locale="pt"');
      expect(html).toContain('data-disabled="false"');
      expect(html).toMatch(
        new RegExp(`aria-checked="true"[^>]*>[\\s\\S]*?adminStudio\\.entityTabs\\.${tab}`, "u"),
      );
      expect(html).not.toContain('id="module-title-pt"');
    },
  );
});

describe("ModulesPanel — edição em abas do Módulo (Fase E4, #125)", () => {
  it("abre a edição com as 6 abas habilitadas quando initialEditingId aponta para um módulo existente", () => {
    const html = renderToStaticMarkup(
      createElement(ModulesPanel, {
        initialModules: [moduleRecord],
        lessons: lessonOptions,
        courses: courseOptions,
        locale: "pt",
        initialEditingId: moduleRecord.id,
      }),
    );
    expect(html.match(/role="radio"/g)?.length).toBe(6);
    expect(html).not.toMatch(/<button[^>]*role="radio"[^>]*disabled=""/u);
    expect(html).toContain("adminStudio.modules.editTitle");
    expect(html).toContain('id="module-title-pt"');
    expect(html).toContain('value="Módulo 1"');
    expect(html).toContain("adminStudio.entityTabs.prerequisites");
    expect(html).toContain("adminStudio.entityTabs.lessons");
    expect(html).toContain("adminStudio.entityTabs.quizzes");
  });

  it("mantém o formulário fechado quando initialEditingId não existe na lista", () => {
    const html = renderToStaticMarkup(
      createElement(ModulesPanel, {
        initialModules: [moduleRecord],
        lessons: lessonOptions,
        courses: courseOptions,
        locale: "pt",
        initialEditingId: "01950000-0000-7000-8000-00000000ffff",
      }),
    );
    expect(html).not.toContain('id="module-title-pt"');
    expect(html).not.toContain('role="radiogroup"');
  });
});
