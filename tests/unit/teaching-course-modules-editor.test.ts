import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ModuleCourseLink } from "@/domain/teaching/types";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string, values?: Record<string, unknown>) => {
    const full = namespace ? `${namespace}.${key}` : key;
    return values && "count" in values ? `${full}(${String(values.count)})` : full;
  },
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
      readonly variant?: string;
      readonly type?: string;
    }) {
      return React.createElement(
        "button",
        {
          type: props.type ?? "button",
          title: props.tooltip ?? "",
          disabled: props.disabled ?? false,
          "data-variant": props.variant ?? "",
        },
        props.label ?? null,
      );
    },
    adminApiFetch: vi.fn(),
    useAdminApi: () => ({
      request: vi.fn(),
      errorToast: vi.fn(),
      errorTitle: (key: string | null | undefined) => key ?? "",
    }),
    useAdminToast: () => ({ pushToast: vi.fn() }),
  };
});

import { CourseModulesEditor } from "@/components/admin/teaching/CourseModulesEditor";
import {
  applyModuleCourseLink,
  availableModulesForCourse,
  linkedModulesForCourse,
  moduleCourseLinkPosition,
} from "@/components/admin/teaching/course-modules-helpers";
import type { ModulePanelRecord } from "@/components/admin/teaching/modules-helpers";

const COURSE_ID = "01950000-0000-7000-8000-000000000901";
const OTHER_COURSE_ID = "01950000-0000-7000-8000-000000000902";

function makeModule(
  id: string,
  titlePt: string,
  titleIt: string,
  courses: readonly ModuleCourseLink[] = [],
  position = 1,
): ModulePanelRecord {
  return {
    id,
    slug: null,
    status: "DRAFT",
    position,
    titlePt,
    titleIt,
    isFreeArea: false,
    freeAreaUntil: null,
    lessons: [],
    courses,
  };
}

const modules: readonly ModulePanelRecord[] = [
  makeModule("m-1", "Módulo B", "Modulo B", [{ courseId: COURSE_ID, position: 2, title: null }], 2),
  makeModule("m-2", "Módulo A", "Modulo A", [{ courseId: COURSE_ID, position: 1, title: null }], 1),
  makeModule("m-3", "Módulo Livre", "Modulo libero", [{ courseId: OTHER_COURSE_ID, position: 1, title: null }], 3),
  makeModule("m-4", "Módulo Sem Curso", "Modulo senza corso", [], 4),
];

describe("course-modules-helpers — vínculo curso × módulo (Fase E3, #125)", () => {
  it("linkedModulesForCourse filtra pelos módulos do curso e ordena pela posição em course_modules", () => {
    const linked = linkedModulesForCourse(modules, COURSE_ID);
    expect(linked.map((entry) => entry.module.id)).toEqual(["m-2", "m-1"]);
    expect(linked.map((entry) => entry.position)).toEqual([1, 2]);
  });

  it("availableModulesForCourse traz só os módulos ainda não vinculados ao curso, na ordem do catálogo", () => {
    expect(availableModulesForCourse(modules, COURSE_ID).map((m) => m.id)).toEqual(["m-3", "m-4"]);
  });

  it("moduleCourseLinkPosition devolve a posição do vínculo ou null", () => {
    expect(moduleCourseLinkPosition(modules[0]!, COURSE_ID)).toBe(2);
    expect(moduleCourseLinkPosition(modules[2]!, COURSE_ID)).toBeNull();
  });

  it("applyModuleCourseLink vincula no fim da lista do curso e desvincula sem duplicar", () => {
    const linked = applyModuleCourseLink(modules, "m-3", COURSE_ID, true);
    expect(moduleCourseLinkPosition(linked.find((m) => m.id === "m-3")!, COURSE_ID)).toBe(3);
    expect(linkedModulesForCourse(linked, COURSE_ID).map((e) => e.module.id)).toEqual([
      "m-2",
      "m-1",
      "m-3",
    ]);
    expect(availableModulesForCourse(linked, COURSE_ID).map((m) => m.id)).toEqual(["m-4"]);
    // não altera os módulos não envolvidos
    expect(linked.find((m) => m.id === "m-1")).toBe(modules[0]);

    // idempotente ao vincular de novo
    const again = applyModuleCourseLink(linked, "m-3", COURSE_ID, true);
    expect(again.find((m) => m.id === "m-3")?.courses).toHaveLength(2);

    const unlinked = applyModuleCourseLink(linked, "m-3", COURSE_ID, false);
    expect(availableModulesForCourse(unlinked, COURSE_ID).map((m) => m.id)).toEqual(["m-3", "m-4"]);
    expect(unlinked.find((m) => m.id === "m-3")?.courses).toEqual([
      { courseId: OTHER_COURSE_ID, position: 1, title: null },
    ]);
  });
});

describe("CourseModulesEditor — aba Módulos do Curso (Fase E3, #125)", () => {
  function renderEditor(
    props: Partial<Parameters<typeof CourseModulesEditor>[0]> = {},
  ): string {
    return renderToStaticMarkup(
      createElement(CourseModulesEditor, {
        courseId: COURSE_ID,
        locale: "pt",
        initialModules: modules,
        ...props,
      }),
    );
  }

  it("lista os módulos vinculados na ordem do curso com botão Desvincular e só os disponíveis no seletor", () => {
    const html = renderEditor();
    expect(html).toContain("adminStudio.courseModules.legend");
    expect(html).toContain("adminStudio.courseModules.hint");
    expect(html).toContain("adminStudio.courseModules.linkedCount(2)");
    expect(html).toContain('aria-label="adminStudio.courseModules.linkedListLabel"');
    expect(html.indexOf("Módulo A")).toBeGreaterThan(-1);
    expect(html.indexOf("Módulo A")).toBeLessThan(html.indexOf("Módulo B"));
    expect(html).toContain('title="adminStudio.courseModules.unlinkCta: Módulo A"');
    expect(html).toContain('title="adminStudio.courseModules.unlinkCta: Módulo B"');
    expect(html).toContain("adminStudio.courseModules.addLabel");
    expect(html).toContain("adminStudio.courseModules.addPlaceholder");
    expect(html).toContain('value="m-3"');
    expect(html).toContain('value="m-4"');
    expect(html).toContain("Módulo Livre");
    expect(html).toContain("Módulo Sem Curso");
    expect(html).not.toContain('<option value="m-2"');
    expect(html).not.toContain('<option value="m-1"');
    expect(html).toContain("adminStudio.courseModules.linkCta");
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/u);
  });

  it("usa o título em italiano no locale it", () => {
    const html = renderEditor({ locale: "it" });
    expect(html).toContain("Modulo A");
    expect(html).toContain("Modulo B");
    expect(html).toContain("Modulo libero");
  });

  it("respeita disabled: desabilita o seletor e os botões de vínculo/desvínculo", () => {
    const html = renderEditor({ disabled: true });
    expect(html).toMatch(/<select[^>]*disabled=""/u);
    expect(html.match(/<button[^>]*title="adminStudio\.courseModules\.unlinkCta: [^"]*"[^>]*disabled=""/gu)?.length).toBe(2);
  });

  it("sem módulos vinculados mostra o vazio e o seletor com todos os módulos", () => {
    const html = renderEditor({
      initialModules: [modules[2]!, modules[3]!],
    });
    expect(html).toContain("adminStudio.courseModules.empty");
    expect(html).toContain("adminStudio.courseModules.linkedCount(0)");
    expect(html).toContain('<option value="m-3"');
    expect(html).toContain('<option value="m-4"');
  });

  it("com todos os módulos já vinculados mostra o aviso e não renderiza o seletor", () => {
    const html = renderEditor({ initialModules: [modules[0]!, modules[1]!] });
    expect(html).toContain("adminStudio.courseModules.noAvailable");
    expect(html).not.toContain("<select");
  });

  it("sem módulos no catálogo mostra emptyCatalog e não renderiza o seletor", () => {
    const html = renderEditor({ initialModules: [] });
    expect(html).toContain("adminStudio.courseModules.empty");
    expect(html).toContain("adminStudio.courseModules.emptyCatalog");
    expect(html).not.toContain("<select");
  });

  it("enquanto busca GET /api/admin/modules (sem pré-carga) mostra o estado de carregamento", () => {
    const html = renderToStaticMarkup(
      createElement(CourseModulesEditor, { courseId: COURSE_ID, locale: "pt" }),
    );
    expect(html).toContain("adminStudio.courseModules.loading");
    expect(html).toContain('role="status"');
    expect(html).not.toContain("<select");
  });
});
