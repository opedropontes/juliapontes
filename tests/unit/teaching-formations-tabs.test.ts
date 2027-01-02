import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AdminSellableOption } from "@/domain/admin/types";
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
    usePathname: () => "/pt/admin/ensino/formacoes",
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

import { EntityDetailTabs } from "@/components/admin/teaching/EntityDetailTabs";
import { FormationForm } from "@/components/admin/teaching/FormationForm";
import {
  EMPTY_FORMATION_FORM,
  FORMATION_DETAIL_TAB_IDS,
  formationDetailTabs,
  formationFormValuesFrom,
  isFormationDetailTabId,
  type FormationDetailTabId,
  type FormationPanelRecord,
} from "@/components/admin/teaching/formations-helpers";
import { SegmentedControl } from "@/components/admin/ui/SegmentedControl";

const formation: FormationPanelRecord = {
  id: "01950000-0000-7000-8000-000000000101",
  slug: "formacao-a1",
  status: "DRAFT",
  position: 0,
  isFreeArea: false,
  freeAreaUntil: null,
  translations: {
    pt: { locale: "pt", title: "Formação A1", summary: "Do zero ao A1.", description: "" },
    it: { locale: "it", title: "Formazione A1", summary: "Da zero ad A1.", description: "" },
  },
  courses: [{ courseId: "c-1", position: 1, title: "Curso A1" }],
};

const coursesTab = {
  courses: [
    { id: "c-1", labelPt: "Curso A1", labelIt: "Corso A1" },
    { id: "c-2", labelPt: "Curso B1", labelIt: "Corso B1" },
  ] as readonly AdminSellableOption[],
  busy: false,
  busyCourseId: null,
  onAdd: () => undefined,
  onRemove: () => undefined,
  onMove: () => undefined,
};

const TAB_LABEL_KEYS: Readonly<Record<FormationDetailTabId, string>> = {
  data: "adminStudio.entityTabs.data",
  prerequisites: "adminStudio.entityTabs.prerequisites",
  courses: "adminStudio.entityTabs.courses",
  materials: "adminStudio.entityTabs.materials",
  lists: "adminStudio.entityTabs.lists",
  quizzes: "adminStudio.entityTabs.quizzes",
};

function renderForm(overrides: Partial<Parameters<typeof FormationForm>[0]> = {}): string {
  return renderToStaticMarkup(
    createElement(FormationForm, {
      editing: true,
      formation: formation,
      initialValues: formationFormValuesFrom(formation),
      errors: {},
      saving: false,
      onSubmit: () => undefined,
      onCancel: () => undefined,
      locale: "pt",
      coursesTab,
      ...overrides,
    }),
  );
}

describe("formationDetailTabs — configuração das abas (Fase E2, #125)", () => {
  it("edição: mantém as 6 abas na ordem Dados/Pré-requisitos/Cursos/Materiais/Listas/Quizzes, todas habilitadas", () => {
    const tabs = formationDetailTabs({
      editing: true,
      labelFor: (id) => `label:${id}`,
      saveFirstHint: "Salve o item para configurar…",
    });
    expect(tabs.map((tab) => tab.id)).toEqual([
      "data",
      "prerequisites",
      "courses",
      "materials",
      "lists",
      "quizzes",
    ]);
    expect(tabs.map((tab) => tab.id)).toEqual([...FORMATION_DETAIL_TAB_IDS]);
    for (const tab of tabs) {
      expect(tab.label).toBe(`label:${tab.id}`);
      expect(tab.disabled, `${tab.id} não deveria ficar desabilitada`).not.toBe(true);
      expect(tab.tooltip).toBeUndefined();
    }
  });

  it("criação: só Dados habilitada; as 5 abas de relação ficam desabilitadas com a dica de salvar", () => {
    const hint = "Salve o item para configurar…";
    const tabs = formationDetailTabs({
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

  it("isFormationDetailTabId aceita só os ids conhecidos", () => {
    for (const id of FORMATION_DETAIL_TAB_IDS) {
      expect(isFormationDetailTabId(id)).toBe(true);
    }
    expect(isFormationDetailTabId("bogus")).toBe(false);
    expect(isFormationDetailTabId("")).toBe(false);
  });
});

describe("SegmentedControl — opção desabilitada (Fase E2, #125)", () => {
  it("renderiza a opção desabilitada com disabled + tooltip sem afetar a opção ativa", () => {
    const html = renderToStaticMarkup(
      createElement(SegmentedControl<"data" | "courses">, {
        label: "Abas do item",
        value: "data",
        onChange: () => undefined,
        options: [
          { value: "data", label: "Dados" },
          { value: "courses", label: "Cursos", disabled: true, tooltip: "Salve o item" },
        ],
      }),
    );
    expect(html.match(/disabled=""/g)?.length).toBe(1);
    expect(html).toMatch(/<button[^>]*title="Salve o item"[^>]*disabled=""[^>]*>[\s\S]*?>Cursos</u);
    expect(html).toMatch(/<button(?![^>]*disabled)[^>]*aria-checked="true"[^>]*>[\s\S]*?>Dados</u);
  });
});

describe("EntityDetailTabs — dica e abas desabilitadas (Fase E2, #125)", () => {
  it("mostra a dica sob o controle e repassa disabled/tooltip das abas", () => {
    const html = renderToStaticMarkup(
      createElement(
        EntityDetailTabs,
        {
          tabs: [
            { id: "data", label: "Dados" },
            { id: "courses", label: "Cursos", disabled: true, tooltip: "Salve o item" },
          ],
          active: "data",
          onChange: () => undefined,
          hint: "Salve o item para configurar…",
        },
        createElement("p", null, "Conteúdo"),
      ),
    );
    expect(html).toContain('role="note"');
    expect(html).toContain("Salve o item para configurar…");
    expect(html).toMatch(/title="Salve o item"[^>]*disabled=""/u);
    expect(html).toContain("Conteúdo");
  });
});

describe("FormationForm — abas de detalhe da Formação (Fase E2, #125)", () => {
  it("edição: exibe as 6 abas habilitadas, a aba Dados ativa com o formulário atual e nenhuma dica de salvar", () => {
    const html = renderForm();
    expect(html.match(/role="radio"/g)?.length).toBe(6);
    for (const key of Object.values(TAB_LABEL_KEYS)) {
      expect(html).toContain(key);
    }
    expect(html).not.toMatch(/<button[^>]*role="radio"[^>]*disabled=""/u);
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.entityTabs\.data/u);
    expect(html).toContain("adminStudio.formations.editTitle");
    expect(html).toContain('id="formation-slug"');
    expect(html).toContain("adminStudio.formations.ptSection");
    expect(html).toContain("adminStudio.saveCta");
    expect(html).not.toContain("adminStudio.entityTabs.saveFirstHint");
    expect(html).not.toContain('role="note"');
  });

  it("criação: só Dados habilitada; abas de relação desabilitadas com a dica e o formulário de criação", () => {
    const html = renderForm({
      editing: false,
      formation: null,
      initialValues: EMPTY_FORMATION_FORM,
    });
    expect(html.match(/role="radio"/g)?.length).toBe(6);
    expect(html.match(/<button[^>]*role="radio"[^>]*disabled=""/gu)?.length).toBe(5);
    expect(html).toContain('role="note"');
    expect(html).toContain("adminStudio.entityTabs.saveFirstHint");
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.entityTabs\.data/u);
    expect(html).toContain("adminStudio.formations.newTitle");
    expect(html).toContain('id="formation-slug"');
  });

  it("aba Pré-requisitos: passa entityType FORMATION, o id da formação e o locale ao editor", () => {
    editorProps.prerequisites.length = 0;
    const html = renderForm({ initialTab: "prerequisites" });
    expect(html).toContain('data-testid="prerequisites-editor"');
    expect(html).toContain('data-entity-type="FORMATION"');
    expect(html).toContain(`data-entity-id="${formation.id}"`);
    expect(html).toContain('data-locale="pt"');
    expect(editorProps.prerequisites).toHaveLength(1);
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.entityTabs\.prerequisites/u);
    expect(html).not.toContain('id="formation-slug"');
    expect(html).toContain("adminStudio.entityTabs.closeCta");
    expect(html).toContain("Formação A1");
  });

  it("aba Cursos: renderiza FormationCoursesEditor com os cursos da formação e o aviso de mínimo", () => {
    const html = renderForm({ initialTab: "courses" });
    expect(html).toContain("adminStudio.formations.coursesTitle");
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.entityTabs\.courses/u);
    expect(html).toContain("adminStudio.formations.coursesLinkedCount");
    expect(html).toContain("adminStudio.formations.minCoursesHint");
    expect(html).toContain("Curso A1");
    expect(html).toContain('value="c-2"');
    expect(html).not.toContain('id="formation-slug"');
  });

  it.each([
    ["materials", "MATERIAL"],
    ["lists", "EXERCISE_LIST"],
    ["quizzes", "QUIZ"],
  ] as const)(
    "aba %s: renderiza ContentLinksEditor com parentType FORMATION, o id da formação e kind %s",
    (tab, kind) => {
      const html = renderForm({ initialTab: tab });
      expect(html).toContain('data-testid="content-links-editor"');
      expect(html).toContain('data-parent-type="FORMATION"');
      expect(html).toContain(`data-parent-id="${formation.id}"`);
      expect(html).toContain(`data-kind="${kind}"`);
      expect(html).toContain('data-locale="pt"');
      expect(html).toMatch(
        new RegExp(`aria-checked="true"[^>]*>[\\s\\S]*?adminStudio\\.entityTabs\\.${tab}`, "u"),
      );
      expect(html).not.toContain('id="formation-slug"');
    },
  );

  it("dicionários pt/it têm as chaves novas de adminStudio.entityTabs", () => {
    for (const [label, messages] of [
      ["pt", ptMessages],
      ["it", itMessages],
    ] as const) {
      const studio = (messages as { readonly adminStudio: Record<string, unknown> }).adminStudio;
      const tabs = studio.entityTabs as Record<string, unknown> | undefined;
      expect(typeof tabs?.saveFirstHint, `${label}: entityTabs.saveFirstHint`).toBe("string");
      expect((tabs?.saveFirstHint as string).length, `${label}: entityTabs.saveFirstHint`).toBeGreaterThan(0);
      expect(typeof tabs?.closeCta, `${label}: entityTabs.closeCta`).toBe("string");
      expect((tabs?.closeCta as string).length, `${label}: entityTabs.closeCta`).toBeGreaterThan(0);
    }
  });
});
