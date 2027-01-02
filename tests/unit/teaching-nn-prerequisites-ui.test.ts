import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type {
  AdminLibraryLessonRecord,
  AdminProductCourseSummary,
} from "@/domain/admin/types";
import type {
  AssessmentRecord,
  QuestionBankItemRecord,
} from "@/domain/assessments/types";
import type {
  FormationRecord,
  ModuleRecord,
  PrerequisiteRecord,
  TeachingEntityType,
} from "@/domain/teaching/types";
import type {
  SupportMaterialRecord,
  TaxonomySnapshot,
} from "@/domain/taxonomy/types";
import {
  buildAddPrerequisitePayload,
  extractPrerequisiteCandidates,
  filterPrerequisiteCandidates,
  prerequisiteCatalogUrl,
  prerequisiteDisplayTitle,
  prerequisiteKey,
  type PrerequisiteCandidate,
} from "@/components/admin/teaching/prerequisites-helpers";

const DISC_A = "01950000-0000-7000-8000-000000000601";
const DISC_B = "01950000-0000-7000-8000-000000000602";
const CAT_ROOT = "01950000-0000-7000-8000-000000000501";
const CAT_CHILD = "01950000-0000-7000-8000-000000000502";
const TAG_A = "01950000-0000-7000-8000-000000000701";
const LESSON_A = "01950000-0000-7000-8000-000000001001";
const LESSON_B = "01950000-0000-7000-8000-000000001002";
const PREREQ_ID = "01950000-0000-7000-8000-000000009001";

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
    Link: function StubLink(props: {
      readonly href: string;
      readonly children?: unknown;
      readonly className?: string;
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
    AdminActionLink: function StubActionLink(props: { readonly label?: string }) {
      return React.createElement("a", null, props.label ?? null);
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
    AdminSearchableEntityPicker: function StubPicker(props: {
      readonly searchValue?: string;
      readonly searchPlaceholder?: string;
      readonly filters?: unknown;
      readonly items?: readonly {
        readonly id: string;
        readonly title: string;
        readonly alreadyLinked?: boolean;
      }[];
      readonly selectLabel?: string;
      readonly alreadyLinkedLabel?: string;
      readonly emptyLabel?: string;
    }) {
      return React.createElement(
        "div",
        { "data-picker": "1" },
        React.createElement("input", {
          type: "search",
          "aria-label": props.searchPlaceholder ?? "",
          placeholder: props.searchPlaceholder ?? "",
          defaultValue: props.searchValue ?? "",
          readOnly: true,
        }),
        props.filters as never,
        React.createElement(
          "ul",
          null,
          (props.items ?? []).map((item) =>
            React.createElement(
              "li",
              { key: item.id },
              React.createElement("span", null, item.title),
              item.alreadyLinked
                ? React.createElement("span", null, props.alreadyLinkedLabel ?? "")
                : React.createElement("button", { type: "button" }, props.selectLabel ?? ""),
            ),
          ),
        ),
        (props.items ?? []).length === 0
          ? React.createElement("p", null, props.emptyLabel ?? "")
          : null,
      );
    },
    CefrMultiSelect: function StubCefr() {
      return null;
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
    ModuleSwitch: function StubSwitch(props: { readonly label?: string }) {
      return React.createElement("span", null, props.label ?? "");
    },
    FreeAreaBadge: () => null,
    FreeAreaFields: function StubFreeAreaFields(props: { readonly idPrefix?: string }) {
      return React.createElement("span", { "data-free-area-fields": props.idPrefix ?? "" });
    },
    SegmentedControl: function StubSegmented() {
      return null;
    },
    handleBrlDecimalKeyDown: () => undefined,
    handleIntegerKeyDown: () => undefined,
    sanitizeBrlDecimalInput: (value: string) => value,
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

import { PrerequisitesEditor } from "@/components/admin/teaching/PrerequisitesEditor";
import { CoursesLessonForm } from "@/components/admin/courses/CoursesLessonForm";
import { ContentMaterialForm } from "@/components/admin/content/ContentMaterialForm";
import { useContentMaterialForm } from "@/components/admin/content/useContentMaterialForm";
import { resolveMaterialDisciplineIds } from "@/components/admin/content/useContentMaterialForm";
import { ExercisesAssessmentForm } from "@/components/admin/exercises/ExercisesAssessmentForm";
import { ExercisesQuestionForm } from "@/components/admin/exercises/ExercisesQuestionForm";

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
  ],
  tags: [{ id: TAG_A, slug: "conversacao", namePt: "Conversação", nameIt: "Conversazione" }],
};

const baseLesson: AdminLibraryLessonRecord = {
  id: LESSON_A,
  titlePt: "Aula A",
  titleIt: "Lezione A",
  summaryPt: "Resumo A",
  summaryIt: "Riassunto A",
  contentNotesPt: "Notas A",
  contentNotesIt: "Note A",
  videoProvider: "YOUTUBE",
  videoExternalId: "M7lc1UVf-VE",
  durationSeconds: 600,
  isFreePreview: false,
  isFreeArea: false,
  freeAreaUntil: null,
  indexInTutor: false,
  usageCount: 0,
  courses: [],
  categoryIds: [CAT_CHILD],
  disciplineIds: [DISC_A],
  tagIds: [TAG_A],
};

const baseAssessment: AssessmentRecord = {
  id: "01950000-0000-7000-8000-000000004001",
  kind: "QUIZ",
  selectionMode: "MANUAL",
  disciplineId: DISC_A,
  cefrLevel: "A1",
  difficulty: null,
  slug: "quiz-a1",
  titlePt: "Quiz A1",
  titleIt: "Quiz A1 IT",
  descriptionPt: null,
  descriptionIt: null,
  passingScorePct: 70,
  showModelAnswerImmediately: true,
  isFreeArea: false,
  freeAreaUntil: null,
  freeAccessGate: "PUBLIC",
  status: "PUBLISHED",
  items: [],
  randomRules: [],
  categoryIds: [CAT_ROOT],
  tagIds: [TAG_A],
  disciplineIds: [DISC_A],
  createdAt: "2026-12-29T00:00:00.000Z",
  updatedAt: "2026-12-29T00:00:00.000Z",
};

const baseQuestion: QuestionBankItemRecord = {
  id: "01950000-0000-7000-8000-000000005001",
  disciplineId: DISC_B,
  questionType: "TRUE_FALSE",
  cefrLevel: "A1",
  difficulty: "EASY",
  promptPt: "O verbo essere é irregular?",
  promptIt: "Il verbo essere è irregolare?",
  options: [],
  correctAnswer: "TRUE",
  explanationPt: null,
  explanationIt: null,
  isActive: true,
  media: [],
  categoryIds: [CAT_CHILD],
  tagIds: [TAG_A],
  disciplineIds: [DISC_B],
  createdAt: "2026-12-29T00:00:00.000Z",
  updatedAt: "2026-12-29T00:00:00.000Z",
};

describe("Prerequisites helpers — catálogo, filtro e payload (issue #117)", () => {
  it("monta a chave e a URL do catálogo por tipo de entidade", () => {
    expect(prerequisiteKey("LESSON", LESSON_A)).toBe(`LESSON:${LESSON_A}`);
    expect(prerequisiteCatalogUrl("LESSON")).toBe("/api/admin/lessons?page=1&pageSize=100");
    expect(prerequisiteCatalogUrl("MODULE")).toBe("/api/admin/modules");
    expect(prerequisiteCatalogUrl("COURSE")).toBe("/api/admin/courses");
    expect(prerequisiteCatalogUrl("FORMATION")).toBe("/api/admin/formations");
    expect(prerequisiteCatalogUrl("SUPPORT_MATERIAL")).toBe("/api/admin/materials");
    expect(prerequisiteCatalogUrl("ASSESSMENT")).toBe("/api/admin/assessments");
    expect(prerequisiteCatalogUrl("QUESTION")).toBe("/api/admin/questions");
  });

  it("extrai candidatos das respostas reais de cada endpoint, sem duplicar cursos", () => {
    const lessons = extractPrerequisiteCandidates("LESSON", {
      items: [{ ...baseLesson, categoryIds: [], tagIds: [], disciplineIds: [] }],
      total: 1,
      page: 1,
      pageSize: 100,
    });
    expect(lessons).toEqual([
      { type: "LESSON", id: LESSON_A, titlePt: "Aula A", titleIt: "Lezione A" },
    ]);

    const modules = extractPrerequisiteCandidates("MODULE", {
      modules: [
        {
          id: "m-1",
          slug: null,
          status: "DRAFT",
          position: 1,
          titlePt: "Módulo 1",
          titleIt: "Modulo 1",
          isFreeArea: false,
          freeAreaUntil: null,
          createdAt: new Date("2026-12-29T00:00:00.000Z"),
          deletedAt: null,
          lessons: [],
          courses: [],
        } satisfies ModuleRecord,
      ],
    });
    expect(modules).toEqual([
      { type: "MODULE", id: "m-1", titlePt: "Módulo 1", titleIt: "Modulo 1" },
    ]);

    const courseProduct = (id: string, courseId: string | null): AdminProductCourseSummary => ({
      id,
      productType: "RECORDED_COURSE",
      sellableType: null,
      sellableId: null,
      discipline: "ITALIAN",
      level: "ALL",
      cefrLevels: [],
      commercialRuleId: null,
      priceCents: 1000,
      billingInterval: "ONE_TIME",
      maxInstallments: 1,
      creditsGranted: 0,
      includesAiTutor: false,
      status: "PUBLISHED",
      coverImagePath: null,
      slugPt: "curso-a1",
      titlePt: "Curso A1",
      subtitlePt: "",
      slugIt: "corso-a1",
      titleIt: "Corso A1",
      subtitleIt: "",
      courseId,
      workloadHours: 10,
      certificateEnabled: true,
      isFreeArea: false,
      freeAreaUntil: null,
      modules: [],
      cohorts: [],
      categoryIds: [],
      disciplineIds: [],
      tagIds: [],
      deletedAt: null,
    });
    const courses = extractPrerequisiteCandidates("COURSE", {
      products: [courseProduct("p-1", "c-1"), courseProduct("p-2", "c-1"), courseProduct("p-3", null)],
    });
    expect(courses).toEqual([{ type: "COURSE", id: "c-1", titlePt: "Curso A1", titleIt: "Corso A1" }]);

    const formations = extractPrerequisiteCandidates("FORMATION", {
      formations: [
        {
          id: "f-1",
          slug: "formacao-a1",
          status: "DRAFT",
          position: 0,
          isFreeArea: false,
          freeAreaUntil: null,
          createdAt: new Date("2026-12-29T00:00:00.000Z"),
          updatedAt: new Date("2026-12-29T00:00:00.000Z"),
          deletedAt: null,
          translations: {
            pt: { locale: "pt", title: "Formação A1", summary: "Do zero.", description: "" },
          },
          courses: [],
        } satisfies FormationRecord,
      ],
    });
    expect(formations).toEqual([
      { type: "FORMATION", id: "f-1", titlePt: "Formação A1", titleIt: "" },
    ]);

    const materials = extractPrerequisiteCandidates("SUPPORT_MATERIAL", {
      materials: [
        {
          id: "mat-1",
          translations: { pt: { slug: "guia", title: "Guia de verbos", summary: "Resumo", richContent: null } },
        } satisfies Partial<SupportMaterialRecord>,
      ],
    });
    expect(materials).toEqual([
      { type: "SUPPORT_MATERIAL", id: "mat-1", titlePt: "Guia de verbos", titleIt: "" },
    ]);

    const assessments = extractPrerequisiteCandidates("ASSESSMENT", {
      assessments: [baseAssessment],
    });
    expect(assessments).toEqual([
      { type: "ASSESSMENT", id: baseAssessment.id, titlePt: "Quiz A1", titleIt: "Quiz A1 IT" },
    ]);

    const questions = extractPrerequisiteCandidates("QUESTION", {
      questions: [baseQuestion],
    });
    expect(questions).toEqual([
      {
        type: "QUESTION",
        id: baseQuestion.id,
        titlePt: "O verbo essere é irregular?",
        titleIt: "Il verbo essere è irregolare?",
      },
    ]);
  });

  it("filtra por tipo e busca (PT/IT, sem acento obrigatório), exclui a própria entidade e marca já configurados", () => {
    const catalog: readonly PrerequisiteCandidate[] = [
      { type: "LESSON", id: LESSON_A, titlePt: "Aula A", titleIt: "Lezione A" },
      { type: "LESSON", id: LESSON_B, titlePt: "Aula B", titleIt: "Lezione B" },
      { type: "MODULE", id: "m-1", titlePt: "Módulo 1", titleIt: "Modulo 1" },
    ];
    const items = filterPrerequisiteCandidates(catalog, {
      type: "LESSON",
      query: "",
      self: { type: "LESSON", id: LESSON_A },
      existingKeys: new Set([prerequisiteKey("LESSON", LESSON_B)]),
    });
    expect(items).toEqual([
      {
        type: "LESSON",
        id: LESSON_B,
        titlePt: "Aula B",
        titleIt: "Lezione B",
        alreadyLinked: true,
      },
    ]);

    const byIt = filterPrerequisiteCandidates(catalog, {
      type: "LESSON",
      query: "lezione b",
      self: null,
    });
    expect(byIt.map((c) => c.id)).toEqual([LESSON_B]);
    expect(byIt[0]?.alreadyLinked).toBe(false);

    const byModule = filterPrerequisiteCandidates(catalog, { type: "MODULE", query: "modulo" });
    expect(byModule.map((c) => c.id)).toEqual(["m-1"]);
  });

  it("monta o payload de adicionar e rejeita pré-requisito vazio ou auto-referência", () => {
    expect(
      buildAddPrerequisitePayload({
        entityType: "LESSON",
        entityId: LESSON_A,
        prerequisiteType: "LESSON",
        prerequisiteId: LESSON_B,
        blocksAccess: true,
      }),
    ).toEqual({
      ok: true,
      payload: {
        entityType: "LESSON",
        entityId: LESSON_A,
        prerequisiteType: "LESSON",
        prerequisiteId: LESSON_B,
        blocksAccess: true,
      },
    });
    expect(
      buildAddPrerequisitePayload({
        entityType: "LESSON",
        entityId: LESSON_A,
        prerequisiteType: "LESSON",
        prerequisiteId: "",
        blocksAccess: false,
      }),
    ).toEqual({ ok: false, reason: "missingPrerequisite" });
    expect(
      buildAddPrerequisitePayload({
        entityType: "LESSON",
        entityId: LESSON_A,
        prerequisiteType: "LESSON",
        prerequisiteId: LESSON_A,
        blocksAccess: false,
      }),
    ).toEqual({ ok: false, reason: "self" });
  });

  it("resolve o título exibido de um pré-requisito pelo catálogo, com fallback curto do id", () => {
    const index = new Map<string, PrerequisiteCandidate>([
      [
        prerequisiteKey("LESSON", LESSON_B),
        { type: "LESSON", id: LESSON_B, titlePt: "Aula B", titleIt: "Lezione B" },
      ],
    ]);
    const record: PrerequisiteRecord = {
      id: PREREQ_ID,
      entityType: "LESSON",
      entityId: LESSON_A,
      prerequisiteType: "LESSON",
      prerequisiteId: LESSON_B,
      blocksAccess: true,
    };
    expect(prerequisiteDisplayTitle(record, index, "pt")).toBe("Aula B");
    expect(prerequisiteDisplayTitle(record, index, "it")).toBe("Lezione B");
    expect(
      prerequisiteDisplayTitle(
        { ...record, prerequisiteId: "01950000-0000-7000-8000-00000000ffff" },
        index,
        "pt",
      ),
    ).toBe("01950000");
  });
});

describe("PrerequisitesEditor — bloco de pré-requisitos no formulário (issue #117)", () => {
  it("sem id (item novo) orienta a salvar antes de configurar pré-requisitos", () => {
    const html = renderToStaticMarkup(
      createElement(PrerequisitesEditor, {
        entityType: "LESSON",
        entityId: null,
        locale: "pt",
      }),
    );
    expect(html).toContain("adminStudio.prerequisites.legend");
    expect(html).toContain("adminStudio.prerequisites.saveFirstHint");
    expect(html).not.toContain('data-picker="1"');
  });

  it("lista os pré-requisitos configurados com título, selo de bloqueio e remoção, e oferece busca por tipo", () => {
    const existing: readonly PrerequisiteRecord[] = [
      {
        id: PREREQ_ID,
        entityType: "LESSON",
        entityId: LESSON_A,
        prerequisiteType: "LESSON",
        prerequisiteId: LESSON_B,
        blocksAccess: true,
      },
    ];
    const candidates: readonly PrerequisiteCandidate[] = [
      { type: "LESSON", id: LESSON_A, titlePt: "Aula A", titleIt: "Lezione A" },
      { type: "LESSON", id: LESSON_B, titlePt: "Aula B", titleIt: "Lezione B" },
      { type: "MODULE", id: "m-1", titlePt: "Módulo 1", titleIt: "Modulo 1" },
    ];
    const html = renderToStaticMarkup(
      createElement(PrerequisitesEditor, {
        entityType: "LESSON",
        entityId: LESSON_A,
        locale: "pt",
        initialPrerequisites: existing,
        initialCandidates: candidates,
      }),
    );
    expect(html).toContain("adminStudio.prerequisites.legend");
    expect(html).toContain("Aula B");
    expect(html).toContain("adminStudio.prerequisites.blockingBadge");
    expect(html).toContain("adminStudio.prerequisites.removeCta");
    expect(html).toContain("adminStudio.prerequisites.blocksAccessLabel");
    expect(html).toContain("adminStudio.prerequisites.searchPlaceholder");
    // A própria aula não aparece como candidata e a já configurada aparece marcada
    expect(html).not.toContain("<span>Aula A</span>");
    expect(html).toContain("adminStudio.prerequisites.alreadyLinkedLabel");
    // Tipos disponíveis no filtro
    for (const type of [
      "LESSON",
      "MODULE",
      "COURSE",
      "FORMATION",
      "SUPPORT_MATERIAL",
      "ASSESSMENT",
      "QUESTION",
    ] as readonly TeachingEntityType[]) {
      expect(html).toContain(`adminStudio.prerequisites.types.${type}`);
    }
  });
});

const noop = () => undefined;

describe("Formulários do Ensino — taxonomia N-N e pré-requisitos (issue #117)", () => {
  it("CoursesLessonForm: aba Dados mantém os seletores múltiplos e a aba Pré-requisitos monta o editor (Fase E5)", () => {
    const dataHtml = renderToStaticMarkup(
      createElement(CoursesLessonForm, {
        lesson: baseLesson,
        taxonomy,
        locale: "pt",
        onCancel: noop,
        onSaved: noop,
      }),
    );
    expect(dataHtml).toContain("adminStudio.taxonomy.classificationLegend");
    expect(dataHtml).toContain("adminStudio.taxonomy.disciplinesTitle");
    expect(dataHtml).toContain('id="lesson-taxonomy-discipline-' + DISC_A + '"');
    expect(dataHtml).toMatch(new RegExp(`id="lesson-taxonomy-discipline-${DISC_A}"[^>]*checked`));
    expect(dataHtml).toMatch(new RegExp(`id="lesson-taxonomy-category-${CAT_CHILD}"[^>]*checked`));
    expect(dataHtml).toMatch(new RegExp(`id="lesson-taxonomy-tag-${TAG_A}"[^>]*checked`));
    expect(dataHtml).not.toContain("adminStudio.prerequisites.legend");

    const prerequisitesHtml = renderToStaticMarkup(
      createElement(CoursesLessonForm, {
        lesson: baseLesson,
        taxonomy,
        locale: "pt",
        initialTab: "prerequisites",
        onCancel: noop,
        onSaved: noop,
      }),
    );
    expect(prerequisitesHtml).toContain("adminStudio.prerequisites.legend");
    expect(prerequisitesHtml).toContain("adminStudio.prerequisites.loading");
  });

  it("CoursesLessonForm: aula nova mostra a aba Dados com a orientação de salvar o item antes das abas de relação", () => {
    const html = renderToStaticMarkup(
      createElement(CoursesLessonForm, {
        lesson: null,
        taxonomy,
        locale: "pt",
        onCancel: noop,
        onSaved: noop,
      }),
    );
    expect(html).toContain("adminStudio.entityTabs.saveFirstHint");
    expect(html).not.toContain("adminStudio.prerequisites.legend");
  });

  it("ExercisesAssessmentForm: Quiz em página fixa trava o tipo, usa disciplinas N-N e pré-requisitos", () => {
    const html = renderToStaticMarkup(
      createElement(ExercisesAssessmentForm, {
        editingAssessment: baseAssessment,
        questions: [],
        taxonomy,
        setTaxonomy: noop,
        defaultKind: "QUIZ",
        onClose: noop,
        onSaved: noop,
      }),
    );
    expect(html).toContain("adminStudio.taxonomy.classificationLegend");
    expect(html).toMatch(new RegExp(`id="assessment-taxonomy-discipline-${DISC_A}"[^>]*checked`));
    expect(html).toMatch(new RegExp(`id="assessment-taxonomy-category-${CAT_ROOT}"[^>]*checked`));
    expect(html).toMatch(new RegExp(`id="assessment-taxonomy-tag-${TAG_A}"[^>]*checked`));
    expect(html).toMatch(/<select(?=[^>]*id="a-kind")(?=[^>]*disabled)[^>]*>/);
    expect(html).not.toMatch(/<select(?=[^>]*id="a-kind")(?![^>]*disabled)[^>]*>/);
    expect(html).toContain("adminStudio.prerequisites.legend");
    expect(html).toContain("adminStudio.prerequisites.loading");
    // Quiz sem aula: o formulário não exige/possui campo de aula
    expect(html).not.toContain('name="lessonId"');
    expect(html).not.toContain('id="a-lesson"');
  });

  it("ExercisesAssessmentForm: item novo mostra pré-requisitos desabilitados até salvar", () => {
    const html = renderToStaticMarkup(
      createElement(ExercisesAssessmentForm, {
        editingAssessment: null,
        questions: [],
        taxonomy,
        setTaxonomy: noop,
        defaultKind: "EXERCISE_LIST",
        onClose: noop,
        onSaved: noop,
      }),
    );
    expect(html).toContain("adminStudio.prerequisites.saveFirstHint");
  });

  it("ExercisesQuestionForm: disciplinas N-N, categorias/palavras-chave e pré-requisitos", () => {
    const html = renderToStaticMarkup(
      createElement(ExercisesQuestionForm, {
        editingQuestion: baseQuestion,
        taxonomy,
        setTaxonomy: noop,
        onClose: noop,
        onSaved: noop,
      }),
    );
    expect(html).toContain("adminStudio.taxonomy.classificationLegend");
    expect(html).toMatch(new RegExp(`id="question-taxonomy-discipline-${DISC_B}"[^>]*checked`));
    expect(html).toMatch(new RegExp(`id="question-taxonomy-category-${CAT_CHILD}"[^>]*checked`));
    expect(html).toMatch(new RegExp(`id="question-taxonomy-tag-${TAG_A}"[^>]*checked`));
    expect(html).toContain("adminStudio.prerequisites.legend");
    expect(html).toContain("adminStudio.prerequisites.loading");
  });

  it("ContentMaterialForm: seletor múltiplo de disciplinas (N-N) e pré-requisitos", () => {
    function OpenMaterialFormHarness() {
      const form = useContentMaterialForm({
        taxonomy,
        setTaxonomy: noop,
        media: [],
        setMaterials: noop,
        openMediaPicker: noop,
      });
      return createElement(ContentMaterialForm, { form: { ...form, showResourceForm: true } });
    }
    const openHtml = renderToStaticMarkup(createElement(OpenMaterialFormHarness));
    expect(openHtml).toContain("adminStudio.taxonomy.classificationLegend");
    expect(openHtml).toContain('id="material-taxonomy-discipline-' + DISC_A + '"');
    expect(openHtml).toMatch(new RegExp(`id="material-taxonomy-discipline-${DISC_A}"[^>]*checked`));
    expect(openHtml).toContain("adminStudio.taxonomy.categoriesLabel");
    expect(openHtml).toContain("adminStudio.taxonomy.tagsLabel");
    expect(openHtml).toContain("adminStudio.prerequisites.legend");
    expect(openHtml).toContain("adminStudio.prerequisites.saveFirstHint");
  });

  it("resolveMaterialDisciplineIds preserva o legado single-discipline quando N-N está vazio", () => {
    expect(
      resolveMaterialDisciplineIds({ disciplineId: DISC_B, disciplineIds: [DISC_A] }),
    ).toEqual([DISC_A]);
    expect(resolveMaterialDisciplineIds({ disciplineId: DISC_B, disciplineIds: [] })).toEqual([
      DISC_B,
    ]);
    expect(resolveMaterialDisciplineIds({ disciplineId: null, disciplineIds: [] })).toEqual([]);
  });
});
