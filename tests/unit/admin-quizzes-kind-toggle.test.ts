// Spec: .hermes/plans/2026-12-29_172939-estudio-v3-sidebar-abas-lote.md (Fase E — Página única Quiz / Lista de Exercícios com toggle, card E8 de #125)
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AssessmentKind, AssessmentRecord } from "@/domain/assessments/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
}));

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
    useRouter: () => ({
      replace: mocks.replace,
      push: vi.fn(),
      refresh: vi.fn(),
      prefetch: vi.fn(),
    }),
    usePathname: () => "/admin/ensino/quizzes",
  };
});

vi.mock("@/components/admin/MediaLibraryModal", () => ({
  MediaLibraryModal: () => null,
}));

vi.mock("@/components/admin/ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/admin/ui")>();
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
    ...actual,
    AdminActionButton: button("AdminActionButton"),
    AdminRestoreButton: button("AdminRestoreButton"),
    AdminTitleEditButton: button("AdminTitleEditButton"),
    AdminTrashToggle: TrashStub,
    ConfirmInlineAction: button("ConfirmInlineAction"),
    useAdminToast: () => ({ pushToast: vi.fn() }),
  };
});

import { ExercisesListsClient } from "@/components/admin/exercises/ExercisesListsClient";
import {
  ASSESSMENT_KIND_IDS,
  DEFAULT_ASSESSMENT_KIND,
  assessmentKindHref,
  isAssessmentKind,
  resolveAssessmentKind,
} from "@/components/admin/exercises/assessment-kind";

const TAXONOMY: TaxonomySnapshot = { disciplines: [], categories: [], tags: [] };

function assessment(
  overrides: Pick<AssessmentRecord, "id" | "kind" | "slug" | "titlePt">,
): AssessmentRecord {
  return {
    selectionMode: "MANUAL",
    disciplineId: null,
    cefrLevel: null,
    difficulty: null,
    titleIt: null,
    descriptionPt: null,
    descriptionIt: null,
    passingScorePct: 60,
    showModelAnswerImmediately: false,
    isFreeArea: false,
    freeAreaUntil: null,
    freeAccessGate: "FREE_ACCOUNT",
    status: "DRAFT",
    items: [],
    randomRules: [],
    categoryIds: [],
    tagIds: [],
    disciplineIds: [],
    createdAt: "2026-12-30T00:00:00.000Z",
    updatedAt: "2026-12-30T00:00:00.000Z",
    ...overrides,
  };
}

const QUIZ_ITEM = assessment({
  id: "01950000-0000-7000-8000-0000000000a1",
  kind: "QUIZ",
  slug: "quiz-de-gramatica",
  titlePt: "Quiz de gramática",
});
const LIST_ITEM = assessment({
  id: "01950000-0000-7000-8000-0000000000b2",
  kind: "EXERCISE_LIST",
  slug: "lista-de-verbos",
  titlePt: "Lista de verbos",
});
const ASSESSMENTS: readonly AssessmentRecord[] = [QUIZ_ITEM, LIST_ITEM];

function renderClient(fixedKind: AssessmentKind): string {
  return renderToStaticMarkup(
    createElement(ExercisesListsClient, {
      initialQuestions: [],
      initialAssessments: ASSESSMENTS,
      initialTaxonomy: TAXONOMY,
      fixedKind,
    }),
  );
}

describe("Helpers do toggle Quiz / Lista de Exercícios (Fase E8, #125)", () => {
  it("aceita só QUIZ e EXERCISE_LIST (nessa ordem) e cai em QUIZ para ausente/inválido/repetido", () => {
    expect(ASSESSMENT_KIND_IDS).toEqual(["QUIZ", "EXERCISE_LIST"]);
    expect(DEFAULT_ASSESSMENT_KIND).toBe("QUIZ");
    expect(isAssessmentKind("QUIZ")).toBe(true);
    expect(isAssessmentKind("EXERCISE_LIST")).toBe(true);
    expect(isAssessmentKind("INVALID")).toBe(false);
    expect(isAssessmentKind("")).toBe(false);

    expect(resolveAssessmentKind("QUIZ")).toBe("QUIZ");
    expect(resolveAssessmentKind("EXERCISE_LIST")).toBe("EXERCISE_LIST");
    expect(resolveAssessmentKind(undefined)).toBe("QUIZ");
    expect(resolveAssessmentKind(null)).toBe("QUIZ");
    expect(resolveAssessmentKind("INVALID")).toBe("QUIZ");
    expect(resolveAssessmentKind(["EXERCISE_LIST", "QUIZ"])).toBe("QUIZ");
  });

  it("monta o href canônico de cada tipo para o router.replace", () => {
    expect(assessmentKindHref("QUIZ")).toBe("/admin/ensino/quizzes?kind=QUIZ");
    expect(assessmentKindHref("EXERCISE_LIST")).toBe("/admin/ensino/quizzes?kind=EXERCISE_LIST");
  });
});

describe("ExercisesListsClient — toggle Quiz | Lista de Exercícios (Fase E8, #125)", () => {
  it("renderiza o SegmentedControl com Quiz e Listas de Exercício na ordem e o tipo ativo marcado", () => {
    const quizHtml = renderClient("QUIZ");
    expect(quizHtml).toContain('role="radiogroup"');
    expect(quizHtml).toContain('aria-label="adminStudio.exercises.kindToggleAriaLabel"');

    const quizIdx = quizHtml.indexOf("adminStudio.navQuizzes");
    const listIdx = quizHtml.indexOf("adminStudio.navExerciseLists");
    expect(quizIdx).toBeGreaterThan(-1);
    expect(listIdx).toBeGreaterThan(quizIdx);

    expect([...quizHtml.matchAll(/role="radio"[^>]*aria-checked="true"/gu)]).toHaveLength(1);
    const activeQuiz = quizHtml.match(/role="radio"[^>]*aria-checked="true"[^>]*>[\s\S]*?<\/button>/u)?.[0] ?? "";
    expect(activeQuiz).toContain("adminStudio.navQuizzes");
    expect(activeQuiz).not.toContain("adminStudio.navExerciseLists");

    const listHtml = renderClient("EXERCISE_LIST");
    expect([...listHtml.matchAll(/role="radio"[^>]*aria-checked="true"/gu)]).toHaveLength(1);
    const activeList = listHtml.match(/role="radio"[^>]*aria-checked="true"[^>]*>[\s\S]*?<\/button>/u)?.[0] ?? "";
    expect(activeList).toContain("adminStudio.navExerciseLists");
    expect(activeList).not.toContain("adminStudio.navQuizzes");
  });

  it("em QUIZ lista só quizzes e em EXERCISE_LIST lista só listas (painel fixado no tipo ativo)", () => {
    const quizHtml = renderClient("QUIZ");
    expect(quizHtml).toContain("Quiz de gramática");
    expect(quizHtml).not.toContain("Lista de verbos");

    const listHtml = renderClient("EXERCISE_LIST");
    expect(listHtml).toContain("Lista de verbos");
    expect(listHtml).not.toContain("Quiz de gramática");

    // Tipo fixado esconde o seletor de Formato do toolbar (não é uma página "todos os tipos").
    expect(quizHtml).not.toContain('aria-label="adminStudio.exercises.kindLabel"');
    expect(listHtml).not.toContain('aria-label="adminStudio.exercises.kindLabel"');
  });

  it("as keys i18n do toggle existem em pt e it (pt/it paritários)", () => {
    for (const messages of [ptMessages, itMessages]) {
      const studio = messages.adminStudio as Record<string, unknown>;
      const exercises = studio["exercises"] as Record<string, unknown>;
      expect(typeof studio["navQuizzes"]).toBe("string");
      expect(typeof studio["navExerciseLists"]).toBe("string");
      expect(typeof exercises["kindToggleAriaLabel"]).toBe("string");
    }
    expect((ptMessages.adminStudio as Record<string, unknown>)["navQuizzes"]).toBe("Quiz");
    expect((ptMessages.adminStudio as Record<string, unknown>)["navExerciseLists"]).toBe(
      "Listas de Exercício",
    );
    expect((itMessages.adminStudio as Record<string, unknown>)["navQuizzes"]).toBe("Quiz");
    expect((itMessages.adminStudio as Record<string, unknown>)["navExerciseLists"]).toBe(
      "Liste di Esercizi",
    );
  });
});
