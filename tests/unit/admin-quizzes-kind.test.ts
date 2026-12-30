import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "@/domain/identity/types";

const mocks = vi.hoisted(() => ({
  assessmentsService: {
    listQuestions: vi.fn(),
    listAssessments: vi.fn(),
  },
  taxonomyService: { getSnapshot: vi.fn() },
  getServerSessionActor: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(
    async (arg?: string | { readonly locale?: string; readonly namespace?: string }) => {
      const namespace = typeof arg === "string" ? arg : (arg?.namespace ?? "");
      return (key: string) => (namespace ? `${namespace}.${key}` : key);
    },
  ),
  setRequestLocale: vi.fn(),
}));

vi.mock("@/infrastructure/http/auth-http", () => ({
  getServerSessionActor: () => mocks.getServerSessionActor(),
}));

vi.mock("@/infrastructure/bootstrap/assessments.container", () => ({
  createAssessmentsContainer: () => ({
    ok: true as const,
    data: { assessmentsService: mocks.assessmentsService },
  }),
}));

vi.mock("@/infrastructure/bootstrap/taxonomy.container", () => ({
  createTaxonomyContainer: () => ({
    ok: true as const,
    data: { taxonomyService: mocks.taxonomyService },
  }),
}));

vi.mock("@/components/admin/AdminStudioShell", () => ({
  AdminStudioShell: vi.fn(() => null),
}));

vi.mock("@/components/admin/exercises/ExercisesListsClient", () => ({
  ExercisesListsClient: vi.fn(() => null),
}));

vi.mock("@/components/auth/AuthPageShell", () => ({
  AuthPageShell: vi.fn(() => null),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children }: { readonly children?: ReactNode }) => children ?? null,
}));

import AdminTeachingQuizzesPage from "@/app/[locale]/admin/ensino/quizzes/page";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { ExercisesListsClient } from "@/components/admin/exercises/ExercisesListsClient";

type AnyElement = ReactElement<Record<string, unknown>>;

/** Percorre a árvore de elementos React devolvida por um Server Component sem renderizá-la. */
function collectElements(node: ReactNode): AnyElement[] {
  const found: AnyElement[] = [];
  const visit = (current: ReactNode): void => {
    if (Array.isArray(current)) {
      for (const child of current) visit(child);
      return;
    }
    if (!isValidElement(current)) return;
    const element = current as AnyElement;
    found.push(element);
    visit(element.props["children"] as ReactNode);
  };
  visit(node);
  return found;
}

function findByType(tree: ReactNode, type: unknown): AnyElement[] {
  return collectElements(tree).filter((element) => element.type === type);
}

const ADMIN_ACTOR: AuthenticatedActor = {
  sessionId: "session-hash",
  twoFactorEnabled: true,
  twoFactorVerifiedAt: new Date("2026-12-26T00:00:00.000Z"),
  user: {
    id: "01950000-0000-7000-8000-000000000001",
    email: "admin@exemplo.com",
    name: "Usuária Admin",
    passwordHash: "hash",
    role: "ADMIN",
    preferredLocale: "pt",
    emailVerifiedAt: new Date("2026-12-26T00:00:00.000Z"),
    phone: null,
    birthDate: null,
    guardianName: null,
    guardianEmail: null,
    guardianConsentAt: null,
    acceptedTermsAt: new Date("2026-12-26T00:00:00.000Z"),
    marketingConsentAt: null,
    anonymizedAt: null,
    createdAt: new Date("2026-12-26T00:00:00.000Z"),
    updatedAt: new Date("2026-12-26T00:00:00.000Z"),
  },
};

function pageProps(kind?: string | string[]) {
  return {
    params: Promise.resolve({ locale: "pt" }),
    searchParams: Promise.resolve(kind === undefined ? {} : { kind }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: ADMIN_ACTOR });
  mocks.assessmentsService.listQuestions.mockResolvedValue({ ok: true, data: [] });
  mocks.assessmentsService.listAssessments.mockResolvedValue({ ok: true, data: [] });
  mocks.taxonomyService.getSnapshot.mockResolvedValue({
    ok: true,
    data: { categories: [], disciplines: [], keywords: [] },
  });
});

describe("Estúdio IA v3 — /admin/ensino/quizzes?kind= (página única Quiz/Lista)", () => {
  it("kind=EXERCISE_LIST fixa a página em Listas de Exercício (título e fixedKind)", async () => {
    const tree = await AdminTeachingQuizzesPage(pageProps("EXERCISE_LIST"));

    const shells = findByType(tree, AdminStudioShell);
    expect(shells).toHaveLength(1);
    expect(shells[0]?.props["title"]).toBe("adminStudio.navExerciseLists");

    const clients = findByType(tree, ExercisesListsClient);
    expect(clients).toHaveLength(1);
    expect(clients[0]?.props["fixedKind"]).toBe("EXERCISE_LIST");
  });

  it("sem kind (ou kind=QUIZ) mantém a página em Quiz", async () => {
    for (const kind of [undefined, "QUIZ"] as const) {
      const tree = await AdminTeachingQuizzesPage(pageProps(kind));

      const shells = findByType(tree, AdminStudioShell);
      expect(shells[0]?.props["title"]).toBe("adminStudio.navQuizzes");

      const clients = findByType(tree, ExercisesListsClient);
      expect(clients[0]?.props["fixedKind"]).toBe("QUIZ");
    }
  });

  it("kind desconhecido ou repetido (?kind=a&kind=b) cai no fallback QUIZ", async () => {
    for (const kind of ["INVALID", ["EXERCISE_LIST", "QUIZ"]] as const) {
      const tree = await AdminTeachingQuizzesPage(pageProps(kind as string | string[]));

      const shells = findByType(tree, AdminStudioShell);
      expect(shells[0]?.props["title"]).toBe("adminStudio.navQuizzes");

      const clients = findByType(tree, ExercisesListsClient);
      expect(clients[0]?.props["fixedKind"]).toBe("QUIZ");
    }
  });
});
