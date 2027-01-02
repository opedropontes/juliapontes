import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AdminSellableOption } from "@/domain/admin/types";
import {
  availableCoursesForFormation,
  buildFormationUpsertPayload,
  EMPTY_FORMATION_FORM,
  formationCourseIds,
  formationFormValuesFrom,
  formationStatusLabelKey,
  formationTitle,
  moveCourseOrder,
  needsMoreCoursesToPublish,
  type FormationPanelRecord,
} from "@/components/admin/teaching/formations-helpers";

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
      readonly ariaPressed?: boolean;
    }) {
      return React.createElement(
        "button",
        {
          type: props.type ?? "button",
          title: props.tooltip ?? "",
          disabled: props.disabled ?? false,
          "aria-pressed": props.ariaPressed,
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

import { FormationForm } from "@/components/admin/teaching/FormationForm";
import { FormationsPanel, resolveFormationActionErrorKey } from "@/components/admin/teaching/FormationsPanel";

const baseFormation: FormationPanelRecord = {
  id: "01950000-0000-7000-8000-000000000101",
  slug: "formacao-a1",
  status: "DRAFT",
  position: 0,
  isFreeArea: false,
  freeAreaUntil: null,
  translations: {
    pt: { locale: "pt", title: "Formação A1", summary: "Do zero ao A1.", description: "Descrição PT" },
    it: { locale: "it", title: "Formazione A1", summary: "Da zero ad A1.", description: "Descrizione IT" },
  },
  courses: [{ courseId: "c-1", position: 1, title: "Curso A1" }],
};

const formationPublished: FormationPanelRecord = {
  id: "01950000-0000-7000-8000-000000000102",
  slug: "formacao-b1",
  status: "PUBLISHED",
  position: 1,
  isFreeArea: false,
  freeAreaUntil: null,
  translations: {
    pt: { locale: "pt", title: "Formação B1", summary: "Intermediário.", description: "" },
  },
  courses: [
    { courseId: "c-1", position: 1, title: "Curso A1" },
    { courseId: "c-2", position: 2, title: "Curso B1" },
  ],
};

const courses: readonly AdminSellableOption[] = [
  { id: "c-1", labelPt: "Curso A1", labelIt: "Corso A1" },
  { id: "c-2", labelPt: "Curso B1", labelIt: "Corso B1" },
  { id: "c-3", labelPt: "Curso C1", labelIt: "Corso C1" },
];

const coursesTab = {
  courses,
  busy: false,
  busyCourseId: null,
  onAdd: () => undefined,
  onRemove: () => undefined,
  onMove: () => undefined,
};

describe("Formations helpers — payload e validação (issue #117)", () => {
  it("monta payload com trim, position numérica e as duas traduções", () => {
    const res = buildFormationUpsertPayload({
      id: null,
      values: {
        slug: "  formacao-b1  ",
        position: "2",
        titlePt: " Formação B1 ",
        summaryPt: " Intermediário ",
        descriptionPt: "",
        titleIt: "Formazione B1",
        summaryIt: "Intermedio",
        descriptionIt: "Testo IT",
        isFreeArea: false,
        freeAreaUntil: "",
      },
    });
    expect(res).toEqual({
      ok: true,
      payload: {
        slug: "formacao-b1",
        position: 2,
        pt: { title: "Formação B1", summary: "Intermediário", description: "" },
        it: { title: "Formazione B1", summary: "Intermedio", description: "Testo IT" },
        isFreeArea: false,
        freeAreaUntil: null,
      },
    });
  });

  it("inclui id ao editar e omite a tradução deixada em branco", () => {
    const res = buildFormationUpsertPayload({
      id: baseFormation.id,
      values: { ...EMPTY_FORMATION_FORM, slug: "formacao-a1", titlePt: "Formação A1", summaryPt: "Do zero ao A1." },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.payload.id).toBe(baseFormation.id);
    expect(res.payload.pt?.title).toBe("Formação A1");
    expect(res.payload.it).toBeUndefined();
  });

  it("rejeita slug inválido, posição fora do intervalo e tradução incompleta", () => {
    const res = buildFormationUpsertPayload({
      id: null,
      values: {
        slug: "Formação A1!",
        position: "1000",
        titlePt: "A",
        summaryPt: "curto",
        descriptionPt: "",
        titleIt: "",
        summaryIt: "",
        descriptionIt: "",
        isFreeArea: false,
        freeAreaUntil: "",
      },
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errors.slug).toBe("adminStudio.formations.validation.slug");
    expect(res.errors.position).toBe("adminStudio.formations.validation.position");
    expect(res.errors.pt).toBe("adminStudio.formations.validation.translation");
  });

  it("exige ao menos uma tradução quando os dois idiomas ficam vazios", () => {
    const res = buildFormationUpsertPayload({ id: null, values: { ...EMPTY_FORMATION_FORM, slug: "formacao-a1" } });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errors.translations).toBe("adminStudio.formations.validation.translationsRequired");
  });
});

describe("Formations helpers — título, status e cursos (issue #117)", () => {
  it("usa o título do locale com fallback para o slug", () => {
    expect(formationTitle(baseFormation, "pt")).toBe("Formação A1");
    expect(formationTitle(baseFormation, "it")).toBe("Formazione A1");
    expect(formationTitle({ ...baseFormation, translations: {} }, "it")).toBe("formacao-a1");
  });

  it("mapeia status para as chaves i18n do Estúdio", () => {
    expect(formationStatusLabelKey("DRAFT")).toBe("adminStudio.statusDraft");
    expect(formationStatusLabelKey("PUBLISHED")).toBe("adminStudio.statusPublished");
    expect(formationStatusLabelKey("ARCHIVED")).toBe("adminStudio.statusArchived");
  });

  it("preenche o formulário a partir da formação e zera para nova", () => {
    expect(formationFormValuesFrom(baseFormation)).toEqual({
      slug: "formacao-a1",
      position: "0",
      titlePt: "Formação A1",
      summaryPt: "Do zero ao A1.",
      descriptionPt: "Descrição PT",
      titleIt: "Formazione A1",
      summaryIt: "Da zero ad A1.",
      descriptionIt: "Descrizione IT",
      isFreeArea: false,
      freeAreaUntil: "",
    });
    expect(formationFormValuesFrom(null)).toEqual(EMPTY_FORMATION_FORM);
  });

  it("lista apenas os cursos ainda não vinculados", () => {
    expect(availableCoursesForFormation(baseFormation, courses).map((c) => c.id)).toEqual(["c-2", "c-3"]);
  });

  it("reordena cursos sem mutar a lista original e devolve null nos limites", () => {
    const ids = formationCourseIds({
      ...baseFormation,
      courses: [
        { courseId: "c-1", position: 1, title: null },
        { courseId: "c-2", position: 2, title: null },
        { courseId: "c-3", position: 3, title: null },
      ],
    });
    expect(moveCourseOrder(ids, 1, -1)).toEqual(["c-2", "c-1", "c-3"]);
    expect(moveCourseOrder(ids, 1, 1)).toEqual(["c-1", "c-3", "c-2"]);
    expect(moveCourseOrder(ids, 0, -1)).toBeNull();
    expect(moveCourseOrder(ids, 2, 1)).toBeNull();
    expect(moveCourseOrder(ids, 9, 1)).toBeNull();
    expect(ids).toEqual(["c-1", "c-2", "c-3"]);
  });

  it("sinaliza quando falta curso para publicar (DRAFT com <2) e não sinaliza publicada", () => {
    expect(needsMoreCoursesToPublish(baseFormation)).toBe(true);
    const twoCourses: FormationPanelRecord = {
      ...baseFormation,
      courses: [
        { courseId: "c-1", position: 1, title: null },
        { courseId: "c-2", position: 2, title: null },
      ],
    };
    expect(needsMoreCoursesToPublish(twoCourses)).toBe(false);
    expect(needsMoreCoursesToPublish({ ...baseFormation, status: "PUBLISHED" })).toBe(false);
  });
});

describe("FormationsPanel — render (issue #117)", () => {
  it("lista formações com título do locale, slug, status e ações de gestão de cursos", () => {
    const html = renderToStaticMarkup(
      createElement(FormationsPanel, {
        initialFormations: [baseFormation, formationPublished],
        courses,
        locale: "pt",
      }),
    );
    expect(html).toContain("Formação A1");
    expect(html).toContain("Formação B1");
    expect(html).toContain("formacao-a1");
    expect(html).toContain("adminStudio.statusDraft");
    expect(html).toContain("adminStudio.statusPublished");
    expect(html).toContain("adminStudio.formations.removeCourseCta");
    expect(html).toContain("adminStudio.moveUpCta");
    expect(html).toContain("adminStudio.moveDownCta");
    expect(html).toContain("adminStudio.formations.addCourseCta");
    expect(html).toContain("adminStudio.editCta");
    expect(html).toContain("adminStudio.deleteCta");
  });

  it("mantém a ordem dos cursos vinculados na lista da formação", () => {
    const html = renderToStaticMarkup(
      createElement(FormationsPanel, { initialFormations: [formationPublished], courses, locale: "pt" }),
    );
    const listHtml = html.slice(html.indexOf("<ol"));
    const first = listHtml.indexOf("Curso A1");
    const second = listHtml.indexOf("Curso B1");
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
  });

  it("exibe publicar só para formação não publicada e a dica de mínimo de cursos só quando falta curso", () => {
    const draftHtml = renderToStaticMarkup(
      createElement(FormationsPanel, { initialFormations: [baseFormation], courses, locale: "pt" }),
    );
    expect(draftHtml).toContain("adminStudio.formations.publishCta");
    expect(draftHtml.match(/adminStudio\.formations\.minCoursesHint/g)?.length).toBe(1);

    const publishedHtml = renderToStaticMarkup(
      createElement(FormationsPanel, { initialFormations: [formationPublished], courses, locale: "pt" }),
    );
    expect(publishedHtml).not.toContain("adminStudio.formations.publishCta");
    expect(publishedHtml).not.toContain("adminStudio.formations.minCoursesHint");
  });

  it("oferece no seletor apenas cursos ainda não vinculados à formação", () => {
    const html = renderToStaticMarkup(
      createElement(FormationsPanel, { initialFormations: [baseFormation], courses, locale: "pt" }),
    );
    expect(html).not.toContain('value="c-1"');
    expect(html).toContain('value="c-2"');
    expect(html).toContain('value="c-3"');
  });

  it("mostra estado vazio orientado quando não há formações", () => {
    const html = renderToStaticMarkup(
      createElement(FormationsPanel, { initialFormations: [], courses, locale: "pt" }),
    );
    expect(html).toContain("adminStudio.formations.emptyTitle");
    expect(html).toContain("adminStudio.formations.emptyDescription");
    expect(html).toContain("adminStudio.formations.newCta");
  });

  it("usa o título italiano quando o locale é it", () => {
    const html = renderToStaticMarkup(
      createElement(FormationsPanel, { initialFormations: [baseFormation], courses, locale: "it" }),
    );
    expect(html).toContain("Formazione A1");
  });

  it("abre a edição com as 6 abas habilitadas quando initialEditingId aponta para uma formação existente", () => {
    const html = renderToStaticMarkup(
      createElement(FormationsPanel, {
        initialFormations: [baseFormation],
        courses,
        locale: "pt",
        initialEditingId: baseFormation.id,
      }),
    );
    expect(html.match(/role="radio"/g)?.length).toBe(6);
    expect(html).not.toMatch(/<button[^>]*role="radio"[^>]*disabled=""/u);
    expect(html).toContain("adminStudio.formations.editTitle");
    expect(html).toContain('id="formation-slug"');
    expect(html).toContain('value="formacao-a1"');
    expect(html).toContain("adminStudio.entityTabs.prerequisites");
    expect(html).toContain("adminStudio.entityTabs.quizzes");
  });

  it("mantém o formulário fechado quando initialEditingId não existe na lista", () => {
    const html = renderToStaticMarkup(
      createElement(FormationsPanel, {
        initialFormations: [baseFormation],
        courses,
        locale: "pt",
        initialEditingId: "01950000-0000-7000-8000-00000000ffff",
      }),
    );
    expect(html).not.toContain('id="formation-slug"');
    expect(html).not.toContain('role="radiogroup"');
  });
});

describe("FormationForm — criação/edição com traduções PT/IT (issue #117)", () => {
  it("preenche slug, posição e seções PT/IT ao editar", () => {
    const html = renderToStaticMarkup(
      createElement(FormationForm, {
        editing: true,
        formation: baseFormation,
        initialValues: formationFormValuesFrom(baseFormation),
        errors: {},
        saving: false,
        locale: "pt",
        coursesTab,
        onSubmit: () => undefined,
        onCancel: () => undefined,
      }),
    );
    expect(html).toContain("adminStudio.formations.editTitle");
    expect(html).toContain('value="formacao-a1"');
    expect(html).toContain('value="Formação A1"');
    expect(html).toContain("Formazione A1");
    expect(html).toContain("adminStudio.formations.ptSection");
    expect(html).toContain("adminStudio.formations.itSection");
    expect(html).toContain("adminStudio.saveCta");
    expect(html).toContain("adminStudio.cancelCta");
  });

  it("exibe erros de validação ligados aos campos e o erro de traduções", () => {
    const html = renderToStaticMarkup(
      createElement(FormationForm, {
        editing: false,
        formation: null,
        initialValues: EMPTY_FORMATION_FORM,
        errors: {
          slug: "adminStudio.formations.validation.slug",
          pt: "adminStudio.formations.validation.translation",
          translations: "adminStudio.formations.validation.translationsRequired",
        },
        saving: false,
        locale: "pt",
        coursesTab,
        onSubmit: () => undefined,
        onCancel: () => undefined,
      }),
    );
    expect(html).toContain("adminStudio.formations.newTitle");
    expect(html).toContain("adminStudio.formations.validation.slug");
    expect(html).toContain('id="formation-slug-error"');
    expect(html).toContain('aria-describedby="formation-slug-error"');
    expect(html).toContain("adminStudio.formations.validation.translation");
    expect(html).toContain("adminStudio.formations.validation.translationsRequired");
  });
});

describe("FormationsPanel — publish e erro 422 FORMATION_MIN_COURSES (issue #117)", () => {
  it("resolve a chave i18n da mensagem do servidor e cai em errors.generic nos demais casos", () => {
    expect(
      resolveFormationActionErrorKey({ status: 422, messageKey: "teaching.errors.formationMinCourses" }),
    ).toBe("teaching.errors.formationMinCourses");
    expect(resolveFormationActionErrorKey({ status: 422, messageKey: null })).toBe(
      "teaching.errors.formationMinCourses",
    );
    expect(resolveFormationActionErrorKey({ status: 409, messageKey: null })).toBe("errors.generic");
    expect(resolveFormationActionErrorKey({ status: 500, messageKey: "errors.generic" })).toBe(
      "errors.generic",
    );
  });
});
