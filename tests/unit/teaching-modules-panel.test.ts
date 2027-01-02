import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AdminSellableOption } from "@/domain/admin/types";
import {
  availableCoursesForModule,
  availableLessonsForModule,
  buildModuleUpsertPayload,
  EMPTY_MODULE_FORM,
  moduleCourseIds,
  moduleFormValuesFrom,
  moduleLessonIds,
  moduleLinkLabel,
  moduleStatusBadgeClasses,
  moduleStatusLabelKey,
  moduleTitle,
  type ModulePanelRecord,
} from "@/components/admin/teaching/modules-helpers";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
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
    FreeAreaBadge: () => null,
    FreeAreaFields: () => null,
    useAdminApi: () => ({
      request: vi.fn(),
      errorTitle: (key?: string | null) => key ?? "errors.generic",
      errorToast: vi.fn(),
    }),
    useAdminToast: () => ({ pushToast: vi.fn() }),
  };
});

import { ModuleForm } from "@/components/admin/teaching/ModuleForm";
import { ModulesPanel, resolveModuleActionErrorKey } from "@/components/admin/teaching/ModulesPanel";

const baseModule: ModulePanelRecord = {
  id: "01950000-0000-7000-8000-000000000201",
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

const publishedModule: ModulePanelRecord = {
  id: "01950000-0000-7000-8000-000000000202",
  slug: null,
  status: "PUBLISHED",
  position: 2,
  titlePt: "Módulo 2",
  titleIt: "Modulo 2",
  isFreeArea: false,
  freeAreaUntil: null,
  lessons: [],
  courses: [],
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

const optionById = new Map(lessonOptions.map((option) => [option.id, option]));

const lessonsTab = {
  lessons: lessonOptions,
  busy: false,
  busyLessonId: null,
  onAdd: () => undefined,
  onRemove: () => undefined,
};

describe("Modules helpers — payload e validação (issue #117)", () => {
  it("monta payload com trim, posição numérica, status e slug opcional", () => {
    const res = buildModuleUpsertPayload({
      id: null,
      values: {
        titlePt: "  Módulo 3  ",
        titleIt: " Modulo 3 ",
        slug: "  modulo-3  ",
        status: "DRAFT",
        position: "3",
        isFreeArea: false,
        freeAreaUntil: "",
      },
    });
    expect(res).toEqual({
      ok: true,
      payload: {
        titlePt: "Módulo 3",
        titleIt: "Modulo 3",
        slug: "modulo-3",
        status: "DRAFT",
        position: 3,
        isFreeArea: false,
        freeAreaUntil: null,
      },
    });
  });

  it("inclui id ao editar, limpa o slug em branco e usa posição 1 quando vazia", () => {
    const res = buildModuleUpsertPayload({
      id: baseModule.id,
      values: {
        ...EMPTY_MODULE_FORM,
        titlePt: "Módulo 1",
        titleIt: "Modulo 1",
        status: "PUBLISHED",
        position: "",
      },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.payload).toEqual({
      id: baseModule.id,
      titlePt: "Módulo 1",
      titleIt: "Modulo 1",
      slug: null,
      status: "PUBLISHED",
      position: 1,
      isFreeArea: false,
      freeAreaUntil: null,
    });
  });

  it("rejeita títulos curtos, slug inválido e posição fora do intervalo 1–200", () => {
    const res = buildModuleUpsertPayload({
      id: null,
      values: {
        titlePt: "A",
        titleIt: "",
        slug: "Módulo 1!",
        status: "DRAFT",
        position: "0",
        isFreeArea: false,
        freeAreaUntil: "",
      },
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errors).toEqual({
      titlePt: "adminStudio.modules.validation.titlePt",
      titleIt: "adminStudio.modules.validation.titleIt",
      slug: "adminStudio.modules.validation.slug",
      position: "adminStudio.modules.validation.position",
    });

    const tooHigh = buildModuleUpsertPayload({
      id: null,
      values: { ...EMPTY_MODULE_FORM, titlePt: "Módulo 1", titleIt: "Modulo 1", position: "201" },
    });
    expect(tooHigh.ok).toBe(false);
    if (tooHigh.ok) return;
    expect(tooHigh.errors.position).toBe("adminStudio.modules.validation.position");
  });
});

describe("Modules helpers — título, status e vínculos (issue #117)", () => {
  it("usa título PT/IT conforme o locale e cai no slug ou no prefixo do id", () => {
    expect(moduleTitle(baseModule, "pt")).toBe("Módulo 1");
    expect(moduleTitle(baseModule, "it")).toBe("Modulo 1");
    const blank: ModulePanelRecord = { ...baseModule, titlePt: "", titleIt: "" };
    expect(moduleTitle(blank, "pt")).toBe("modulo-1");
    expect(moduleTitle({ ...blank, slug: null }, "it")).toBe("01950000");
  });

  it("mapeia status para as chaves i18n do Estúdio e classes do badge", () => {
    expect(moduleStatusLabelKey("DRAFT")).toBe("adminStudio.statusDraft");
    expect(moduleStatusLabelKey("PUBLISHED")).toBe("adminStudio.statusPublished");
    expect(moduleStatusLabelKey("ARCHIVED")).toBe("adminStudio.statusArchived");
    expect(moduleStatusBadgeClasses("PUBLISHED")).toBe(
      "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]",
    );
    expect(moduleStatusBadgeClasses("ARCHIVED")).toBe(
      "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]",
    );
  });

  it("preenche o formulário a partir do módulo e zera para novo", () => {
    expect(moduleFormValuesFrom(baseModule)).toEqual({
      titlePt: "Módulo 1",
      titleIt: "Modulo 1",
      slug: "modulo-1",
      status: "DRAFT",
      position: "1",
      isFreeArea: false,
      freeAreaUntil: "",
    });
    expect(moduleFormValuesFrom(publishedModule)).toEqual({
      titlePt: "Módulo 2",
      titleIt: "Modulo 2",
      slug: "",
      status: "PUBLISHED",
      position: "2",
      isFreeArea: false,
      freeAreaUntil: "",
    });
    expect(moduleFormValuesFrom(null)).toEqual(EMPTY_MODULE_FORM);
  });

  it("lista apenas aulas e cursos ainda não vinculados, preservando a ordem do catálogo", () => {
    expect(availableLessonsForModule(baseModule, lessonOptions).map((o) => o.id)).toEqual([
      "l-2",
      "l-3",
    ]);
    expect(availableCoursesForModule(baseModule, courseOptions).map((o) => o.id)).toEqual(["c-2"]);
  });

  it("expõe lessonIds/courseIds na ordem atual do módulo", () => {
    expect(moduleLessonIds(baseModule)).toEqual(["l-1"]);
    expect(moduleCourseIds(baseModule)).toEqual(["c-1"]);
    const twoLessons: ModulePanelRecord = {
      ...baseModule,
      lessons: [
        { lessonId: "l-2", position: 2, title: null },
        { lessonId: "l-3", position: 3, title: null },
      ],
    };
    expect(moduleLessonIds(twoLessons)).toEqual(["l-2", "l-3"]);
  });

  it("resolve o rótulo do vínculo: título do banco, opção no locale e prefixo do id", () => {
    expect(moduleLinkLabel("l-1", "Aula 1", optionById, "pt")).toBe("Aula 1");
    expect(moduleLinkLabel("l-2", null, optionById, "it")).toBe("Lezione 2");
    expect(moduleLinkLabel("l-2", "  ", optionById, "pt")).toBe("Aula 2");
    expect(moduleLinkLabel("zzzzzzzzzzzz", null, optionById, "pt")).toBe("zzzzzzzz");
  });
});

describe("ModulesPanel — render (issue #117)", () => {
  it("lista módulos com título do locale, slug, status e ações de CRUD e vínculos", () => {
    const html = renderToStaticMarkup(
      createElement(ModulesPanel, {
        initialModules: [baseModule, publishedModule],
        lessons: lessonOptions,
        courses: courseOptions,
        locale: "pt",
      }),
    );
    expect(html).toContain("Módulo 1");
    expect(html).toContain("Módulo 2");
    expect(html).toContain("modulo-1");
    expect(html).toContain("adminStudio.statusDraft");
    expect(html).toContain("adminStudio.statusPublished");
    expect(html).toContain("adminStudio.editCta");
    expect(html).toContain("adminStudio.deleteCta");
    expect(html).toContain("adminStudio.modules.newCta");
    expect(html).toContain("adminStudio.modules.linkLessonCta");
    expect(html).toContain("adminStudio.modules.unlinkLessonCta");
    expect(html).toContain("adminStudio.modules.linkCourseCta");
    expect(html).toContain("adminStudio.modules.unlinkCourseCta");
  });

  it("mantém a ordem das aulas e dos cursos vinculados nas listas do módulo", () => {
    const html = renderToStaticMarkup(
      createElement(ModulesPanel, {
        initialModules: [
          {
            ...baseModule,
            lessons: [
              { lessonId: "l-1", position: 1, title: "Aula 1" },
              { lessonId: "l-2", position: 2, title: "Aula 2" },
            ],
            courses: [
              { courseId: "c-1", position: 1, title: "Curso A1" },
              { courseId: "c-2", position: 2, title: "Curso B1" },
            ],
          },
        ],
        lessons: lessonOptions,
        courses: courseOptions,
        locale: "pt",
      }),
    );
    const lists = html.split("<ol").slice(1);
    expect(lists.length).toBeGreaterThanOrEqual(2);
    const lessonsList = lists[0] ?? "";
    const coursesList = lists[1] ?? "";
    expect(lessonsList.indexOf("Aula 1")).toBeGreaterThan(-1);
    expect(lessonsList.indexOf("Aula 2")).toBeGreaterThan(lessonsList.indexOf("Aula 1"));
    expect(coursesList.indexOf("Curso A1")).toBeGreaterThan(-1);
    expect(coursesList.indexOf("Curso B1")).toBeGreaterThan(coursesList.indexOf("Curso A1"));
  });

  it("oferece nos seletores apenas aulas e cursos ainda não vinculados", () => {
    const html = renderToStaticMarkup(
      createElement(ModulesPanel, {
        initialModules: [baseModule],
        lessons: lessonOptions,
        courses: courseOptions,
        locale: "pt",
      }),
    );
    expect(html).not.toContain('value="l-1"');
    expect(html).toContain('value="l-2"');
    expect(html).toContain('value="l-3"');
    expect(html).not.toContain('value="c-1"');
    expect(html).toContain('value="c-2"');
  });

  it("mostra orientação quando não sobra aula ou curso para vincular", () => {
    const html = renderToStaticMarkup(
      createElement(ModulesPanel, {
        initialModules: [
          {
            ...baseModule,
            lessons: lessonOptions.map((o, index) => ({
              lessonId: o.id,
              position: index + 1,
              title: o.labelPt,
            })),
            courses: courseOptions.map((o, index) => ({
              courseId: o.id,
              position: index + 1,
              title: o.labelPt,
            })),
          },
        ],
        lessons: lessonOptions,
        courses: courseOptions,
        locale: "pt",
      }),
    );
    expect(html).toContain("adminStudio.modules.noAvailableLessons");
    expect(html).toContain("adminStudio.modules.noAvailableCourses");
  });

  it("mostra estado vazio orientado quando não há módulos", () => {
    const html = renderToStaticMarkup(
      createElement(ModulesPanel, {
        initialModules: [],
        lessons: lessonOptions,
        courses: courseOptions,
        locale: "pt",
      }),
    );
    expect(html).toContain("adminStudio.modules.emptyTitle");
    expect(html).toContain("adminStudio.modules.emptyDescription");
    expect(html).toContain("adminStudio.modules.newCta");
  });

  it("usa os títulos italianos quando o locale é it", () => {
    const html = renderToStaticMarkup(
      createElement(ModulesPanel, {
        initialModules: [baseModule],
        lessons: lessonOptions,
        courses: courseOptions,
        locale: "it",
      }),
    );
    expect(html).toContain("Modulo 1");
  });
});

describe("ModuleForm — criação/edição com título PT/IT, slug, status e ordem (issue #117)", () => {
  it("preenche os campos ao editar com título de edição e botões traduzidos", () => {
    const html = renderToStaticMarkup(
      createElement(ModuleForm, {
        editing: true,
        module: baseModule,
        initialValues: moduleFormValuesFrom(baseModule),
        errors: {},
        saving: false,
        locale: "pt",
        lessonsTab,
        onSubmit: () => undefined,
        onCancel: () => undefined,
      }),
    );
    expect(html).toContain("adminStudio.modules.editTitle");
    expect(html).toContain('value="Módulo 1"');
    expect(html).toContain('value="Modulo 1"');
    expect(html).toContain('value="modulo-1"');
    expect(html).toContain("adminStudio.modules.titleLabelPt");
    expect(html).toContain("adminStudio.modules.titleLabelIt");
    expect(html).toContain("adminStudio.modules.statusLabel");
    expect(html).toContain('value="ARCHIVED"');
    expect(html).toContain("adminStudio.saveCta");
    expect(html).toContain("adminStudio.cancelCta");
  });

  it("exibe erros de validação ligados aos campos via aria-invalid/aria-describedby", () => {
    const html = renderToStaticMarkup(
      createElement(ModuleForm, {
        editing: false,
        module: null,
        initialValues: EMPTY_MODULE_FORM,
        errors: {
          titlePt: "adminStudio.modules.validation.titlePt",
          slug: "adminStudio.modules.validation.slug",
          position: "adminStudio.modules.validation.position",
        },
        saving: false,
        locale: "pt",
        lessonsTab,
        onSubmit: () => undefined,
        onCancel: () => undefined,
      }),
    );
    expect(html).toContain("adminStudio.modules.newTitle");
    expect(html).toContain("adminStudio.modules.validation.titlePt");
    expect(html).toContain('id="module-title-pt-error"');
    expect(html).toContain('aria-describedby="module-title-pt-error"');
    expect(html).toContain("adminStudio.modules.validation.slug");
    expect(html).toContain('id="module-slug-error"');
    expect(html).toContain("adminStudio.modules.validation.position");
    expect(html).toContain('id="module-position-error"');
  });

  it("oferece os três status editoriais no seletor", () => {
    const html = renderToStaticMarkup(
      createElement(ModuleForm, {
        editing: false,
        module: null,
        initialValues: EMPTY_MODULE_FORM,
        errors: {},
        saving: false,
        locale: "pt",
        lessonsTab,
        onSubmit: () => undefined,
        onCancel: () => undefined,
      }),
    );
    expect(html).toContain('value="DRAFT"');
    expect(html).toContain('value="PUBLISHED"');
    expect(html).toContain('value="ARCHIVED"');
    expect(html).toContain("adminStudio.statusDraft");
    expect(html).toContain("adminStudio.statusPublished");
    expect(html).toContain("adminStudio.statusArchived");
  });
});

describe("ModulesPanel — erro de ação (issue #117)", () => {
  it("usa o messageKey do servidor e cai em errors.generic quando não há chave", () => {
    expect(resolveModuleActionErrorKey({ status: 404, messageKey: "adminStudio.errors.notFound" })).toBe(
      "adminStudio.errors.notFound",
    );
    expect(
      resolveModuleActionErrorKey({ status: 409, messageKey: "adminStudio.errors.slugAlreadyExists" }),
    ).toBe("adminStudio.errors.slugAlreadyExists");
    expect(resolveModuleActionErrorKey({ status: 409, messageKey: null })).toBe("errors.generic");
    expect(resolveModuleActionErrorKey({ status: 422, messageKey: null })).toBe("errors.generic");
    expect(resolveModuleActionErrorKey({ status: 500, messageKey: "" })).toBe("errors.generic");
  });
});
