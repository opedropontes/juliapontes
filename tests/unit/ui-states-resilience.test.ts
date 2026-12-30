import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "@/domain/identity/types";
import nextConfig from "../../next.config";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";

/**
 * Regressão da UI de estados (issue #42): loading/error/not-found em PT-BR e IT
 * e distinção entre falha de busca (`ok=false`/exceção) e lista vazia.
 */

const mocks = vi.hoisted(() => ({
  contentService: {
    listBlogPosts: vi.fn(),
    getBlogPostBySlug: vi.fn(),
    getPublicSettings: vi.fn(),
  },
  catalogBillingService: {
    listCatalogProducts: vi.fn(),
    getProductBySlug: vi.fn(),
  },
  lmsService: { getStudentDashboard: vi.fn() },
  adminService: {
    listBlogPosts: vi.fn(),
    listFreeResources: vi.fn(),
    listMediaAssets: vi.fn(),
    listProductsAndCourses: vi.fn(),
    listCommercialRules: vi.fn(),
    listSubmissionsQueue: vi.fn(),
    listCommentsForModeration: vi.fn(),
    listLibraryLessons: vi.fn(),
    getSiteSettings: vi.fn(),
    listAuditLogs: vi.fn(),
    listMediaProviderStatuses: vi.fn(),
    getDashboard: vi.fn(),
    getCommercialOverview: vi.fn(),
    listSubscriptions: vi.fn(),
    listContactMessages: vi.fn(),
  },
  taxonomyService: { getSnapshot: vi.fn(), listSupportMaterials: vi.fn() },
  assessmentsService: {
    listAssessments: vi.fn(),
    listEssayQueue: vi.fn(),
    listQuestions: vi.fn(),
  },
  aiTutorService: {
    getAdminIntegrationsOverview: vi.fn(),
    listAdminKnowledgeDocuments: vi.fn(),
  },
  bookingService: { getAdminScheduleOverview: vi.fn() },
  containerOk: {
    content: true,
    billing: true,
    lms: true,
    admin: true,
    taxonomy: true,
    assessments: true,
    aiTutor: true,
    booking: true,
  },
  getServerSessionActor: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt",
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async (arg?: string | { readonly locale?: string; readonly namespace?: string }) => {
    const namespace = typeof arg === "string" ? arg : (arg?.namespace ?? "");
    return (key: string) => (namespace ? `${namespace}.${key}` : key);
  }),
  getLocale: vi.fn(async () => "pt"),
  setRequestLocale: vi.fn(),
  getMessages: vi.fn(async () => ({})),
}));

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) =>
    namespace ? `${namespace}.${key}` : key,
  useLocale: () => "pt",
  hasLocale: () => true,
  NextIntlClientProvider: ({ children }: { readonly children?: ReactNode }) => children ?? null,
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children }: { readonly children?: ReactNode }) => children ?? null,
  useRouter: () => ({
    refresh: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/",
  redirect: vi.fn(),
  getPathname: () => "/",
}));

vi.mock("next/image", () => ({ default: () => null }));

vi.mock("@/infrastructure/http/auth-http", () => ({
  getServerSessionActor: () => mocks.getServerSessionActor(),
}));

vi.mock("@/infrastructure/bootstrap/content.container", () => ({
  createContentContainer: () =>
    mocks.containerOk.content
      ? { ok: true as const, data: { contentService: mocks.contentService } }
      : { ok: false as const },
}));

vi.mock("@/infrastructure/bootstrap/billing.container", () => ({
  createCatalogBillingContainer: () =>
    mocks.containerOk.billing
      ? { ok: true as const, data: { catalogBillingService: mocks.catalogBillingService } }
      : { ok: false as const },
}));

vi.mock("@/infrastructure/bootstrap/lms.container", () => ({
  createLmsContainer: () =>
    mocks.containerOk.lms
      ? { ok: true as const, data: { lmsService: mocks.lmsService } }
      : { ok: false as const },
}));

vi.mock("@/infrastructure/bootstrap/admin.container", () => ({
  createAdminContainer: () =>
    mocks.containerOk.admin
      ? { ok: true as const, data: { adminService: mocks.adminService } }
      : { ok: false as const },
}));

vi.mock("@/infrastructure/bootstrap/taxonomy.container", () => ({
  createTaxonomyContainer: () =>
    mocks.containerOk.taxonomy
      ? { ok: true as const, data: { taxonomyService: mocks.taxonomyService } }
      : { ok: false as const },
}));

vi.mock("@/infrastructure/bootstrap/assessments.container", () => ({
  createAssessmentsContainer: () =>
    mocks.containerOk.assessments
      ? { ok: true as const, data: { assessmentsService: mocks.assessmentsService } }
      : { ok: false as const },
}));

vi.mock("@/infrastructure/bootstrap/ai-tutor.container", () => ({
  createAiTutorContainer: () =>
    mocks.containerOk.aiTutor
      ? { ok: true as const, data: { aiTutorService: mocks.aiTutorService } }
      : { ok: false as const },
}));

vi.mock("@/infrastructure/bootstrap/booking.container", () => ({
  createBookingContainer: () =>
    mocks.containerOk.booking
      ? { ok: true as const, data: { bookingService: mocks.bookingService } }
      : { ok: false as const },
}));

vi.mock("@/components/editorial/SiteHeader", () => ({ SiteHeader: vi.fn(() => null) }));
vi.mock("@/components/editorial/SiteFooter", () => ({ SiteFooter: vi.fn(() => null) }));
vi.mock("@/components/auth/AuthPageShell", () => ({ AuthPageShell: vi.fn(() => null) }));
vi.mock("@/components/admin/AdminStudioShell", () => ({
  AdminStudioShell: vi.fn(() => null),
}));
vi.mock("@/components/admin/AdminContentClient", () => ({
  AdminContentClient: vi.fn(() => null),
}));
vi.mock("@/components/admin/AdminCoursesClient", () => ({
  AdminCoursesClient: vi.fn(() => null),
}));
vi.mock("@/components/admin/AdminExercisesClient", () => ({
  AdminExercisesClient: vi.fn(() => null),
}));
vi.mock("@/components/admin/AdminSettingsClient", () => ({
  AdminSettingsClient: vi.fn(() => null),
}));
vi.mock("@/components/admin/IntegrationsClient", () => ({
  IntegrationsClient: vi.fn(() => null),
}));
vi.mock("@/components/admin/AdminScheduleClient", () => ({
  AdminScheduleClient: vi.fn(() => null),
}));
vi.mock("@/components/admin/AdminDashboardClient", () => ({
  AdminDashboardClient: vi.fn(() => null),
}));
vi.mock("@/components/admin/site/SiteArticlesClient", () => ({
  SiteArticlesClient: vi.fn(() => null),
}));
vi.mock("@/components/admin/courses/CoursesCatalogClient", () => ({
  CoursesCatalogClient: vi.fn(() => null),
}));
vi.mock("@/components/admin/courses/CoursesCommentsClient", () => ({
  CoursesCommentsClient: vi.fn(() => null),
}));
vi.mock("@/components/admin/exercises/ExercisesBankClient", () => ({
  ExercisesBankClient: vi.fn(() => null),
}));
vi.mock("@/components/admin/commercial/CommercialRulesClient", () => ({
  CommercialRulesClient: vi.fn(() => null),
}));

/**
 * Percorre a árvore de elementos React devolvida por um Server Component sem renderizá-la.
 *
 * @param node Nó React (elemento, array ou primitivo).
 * @returns Todos os elementos React encontrados em pré-ordem.
 * @throws Nunca lança.
 *
 * @example
 * collectElements(<div><span /></div>).length; // => 2
 */
function collectElements(node: ReactNode): Array<ReactElement<Record<string, unknown>>> {
  const found: Array<ReactElement<Record<string, unknown>>> = [];
  const visit = (current: ReactNode): void => {
    if (Array.isArray(current)) {
      for (const child of current) visit(child);
      return;
    }
    if (!isValidElement(current)) return;
    const element = current as ReactElement<Record<string, unknown>>;
    found.push(element);
    visit(element.props["children"] as ReactNode);
  };
  visit(node);
  return found;
}

/**
 * Concatena todo o texto visível (nós string/número) de uma árvore React.
 *
 * @param node Nó React a inspecionar.
 * @returns Texto acumulado separado por espaços.
 * @throws Nunca lança.
 *
 * @example
 * collectText(<p>Olá <strong>mundo</strong></p>); // => "Olá mundo"
 */
function collectText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(" ");
  if (isValidElement(node)) {
    return collectText((node.props as { readonly children?: ReactNode }).children);
  }
  return "";
}

/**
 * Filtra os elementos da árvore pelo tipo de componente (ex.: `ErrorRetryCallout`).
 *
 * @param tree Árvore React devolvida pela página.
 * @param type Tipo do componente procurado.
 * @returns Elementos encontrados com aquele tipo.
 * @throws Nunca lança.
 *
 * @example
 * findElements(tree, ErrorRetryCallout).length; // => 1 quando a busca falhou
 */
function findElements(tree: ReactNode, type: unknown): Array<ReactElement<Record<string, unknown>>> {
  return collectElements(tree).filter((element) => element.type === type);
}

/**
 * Lê um caminho pontilhado de um objeto de mensagens i18n.
 *
 * @param source Objeto de mensagens (`messages/pt.json` etc.).
 * @param path Caminho pontilhado, ex.: `"notFound.title"`.
 * @returns Valor textual encontrado ou `undefined`.
 * @throws Nunca lança.
 *
 * @example
 * readMessage(ptMessages, "errors.retry"); // => "Tentar novamente"
 */
function readMessage(source: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (current, segment) =>
        current && typeof current === "object"
          ? (current as Record<string, unknown>)[segment]
          : undefined,
      source,
    );
}

const LOCALE_APP_DIR = resolve(import.meta.dirname, "../../src/app/[locale]");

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

const EDITOR_ACTOR: AuthenticatedActor = {
  ...ADMIN_ACTOR,
  twoFactorEnabled: false,
  twoFactorVerifiedAt: null,
  user: {
    ...ADMIN_ACTOR.user,
    id: "01950000-0000-7000-8000-000000000002",
    email: "editor@exemplo.com",
    name: "Editor",
    role: "EDITOR",
  },
};

const FAILURE = { ok: false as const, error: { code: "INTERNAL_ERROR", messageKey: "errors.generic" } };
const EMPTY_TAXONOMY = { disciplines: [], categories: [], tags: [] };
const EMPTY_PAGE = { items: [], total: 0, page: 1, pageSize: 15 };

/**
 * Restaura todas as respostas padrão (tudo ok, listas vazias) antes de cada teste.
 *
 * @returns Nada.
 * @throws Nunca lança.
 *
 * @example
 * beforeEach(() => { resetMocks(); });
 */
function applyDefaultMocks(): void {
  Object.assign(mocks.containerOk, {
    content: true,
    billing: true,
    lms: true,
    admin: true,
    taxonomy: true,
    assessments: true,
    aiTutor: true,
    booking: true,
  });

  mocks.contentService.listBlogPosts.mockResolvedValue([]);
  mocks.contentService.getPublicSettings.mockResolvedValue(null);
  mocks.contentService.getBlogPostBySlug.mockResolvedValue(null);
  mocks.catalogBillingService.listCatalogProducts.mockResolvedValue([]);
  mocks.catalogBillingService.getProductBySlug.mockResolvedValue(null);
  mocks.lmsService.getStudentDashboard.mockResolvedValue({
    ok: true,
    data: { enrolledCourses: [], certificates: [], availableLessonCredits: 0 },
  });

  for (const fn of [
    mocks.adminService.listBlogPosts,
    mocks.adminService.listFreeResources,
    mocks.adminService.listMediaAssets,
    mocks.adminService.listProductsAndCourses,
    mocks.adminService.listCommercialRules,
    mocks.adminService.listSubmissionsQueue,
    mocks.adminService.listCommentsForModeration,
    mocks.adminService.listMediaProviderStatuses,
    mocks.taxonomyService.listSupportMaterials,
    mocks.assessmentsService.listAssessments,
    mocks.assessmentsService.listEssayQueue,
    mocks.assessmentsService.listQuestions,
  ]) {
    fn.mockResolvedValue({ ok: true, data: [] });
  }
  mocks.taxonomyService.getSnapshot.mockResolvedValue({ ok: true, data: EMPTY_TAXONOMY });
  mocks.adminService.listLibraryLessons.mockResolvedValue({
    ok: true,
    data: { items: [], total: 0, page: 1, pageSize: 10 },
  });
  mocks.adminService.getSiteSettings.mockResolvedValue({
    ok: true,
    data: { resendConfigured: false, contactEmail: "contato@juliapontes.com.br" },
  });
  mocks.adminService.listAuditLogs.mockResolvedValue({ ok: true, data: EMPTY_PAGE });
  mocks.adminService.getDashboard.mockResolvedValue({
    ok: true,
    data: { pendingSubmissionsCount: 0, flaggedCommentsCount: 0 },
  });
  mocks.adminService.getCommercialOverview.mockResolvedValue({
    ok: true,
    data: {
      commercialRules: [],
      offerCampaigns: [],
      coupons: [],
      students: EMPTY_PAGE,
      orders: EMPTY_PAGE,
      contacts: EMPTY_PAGE,
      products: [],
    },
  });
  mocks.adminService.listSubscriptions.mockResolvedValue({ ok: true, data: EMPTY_PAGE });
  mocks.adminService.listContactMessages.mockResolvedValue({ ok: true, data: EMPTY_PAGE });
  mocks.aiTutorService.getAdminIntegrationsOverview.mockResolvedValue({
    ok: true,
    data: { settings: { enabled: false }, providers: [] },
  });
  mocks.aiTutorService.listAdminKnowledgeDocuments.mockResolvedValue({
    ok: true,
    data: { documents: [], products: [] },
  });
  mocks.bookingService.getAdminScheduleOverview.mockResolvedValue({
    ok: true,
    data: {
      policy: {
        defaultMeetingProvider: "ZOOM",
        rescheduleMinHours: 24,
        minLeadHours: 6,
        fallbackMeetingUrl: null,
      },
      rules: [],
      blocks: [],
      bookings: [],
      outboxSummary: {},
      googleCalendarConfigured: false,
      zoomConfigured: false,
    },
  });
  mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: ADMIN_ACTOR });
}

beforeEach(() => {
  vi.clearAllMocks();
  applyDefaultMocks();
});

describe("Arquivos especiais de [locale] (loading/error/not-found) — issue #42", () => {
  it("existe loading.tsx, error.tsx e not-found.tsx em src/app/[locale]", () => {
    expect(existsSync(join(LOCALE_APP_DIR, "loading.tsx"))).toBe(true);
    expect(existsSync(join(LOCALE_APP_DIR, "error.tsx"))).toBe(true);
    expect(existsSync(join(LOCALE_APP_DIR, "not-found.tsx"))).toBe(true);
  });

  it("404 global cobre rotas inexistentes com documento próprio e locale do header next-intl", () => {
    const globalNotFoundPath = resolve(
      import.meta.dirname,
      "../../src/app/global-not-found.tsx",
    );
    expect(existsSync(globalNotFoundPath)).toBe(true);
    const source = readFileSync(globalNotFoundPath, "utf8");
    expect(source).toContain("<html");
    expect(source).toContain("<body");
    expect(source).toContain("X-NEXT-INTL-LOCALE");
    expect(source).toContain("getTranslations");
    expect(source).toContain('namespace: "notFound"');
  });

  it("next.config.ts habilita experimental.globalNotFound para o 404 fora de [locale]", () => {
    expect(nextConfig.experimental?.globalNotFound).toBe(true);
  });

  it("error.tsx é Client Component que expõe retry() (Next 16) e copy via next-intl", () => {
    const source = readFileSync(join(LOCALE_APP_DIR, "error.tsx"), "utf8");
    expect(source.startsWith('"use client"')).toBe(true);
    expect(source).toContain("useTranslations");
    expect(source).toMatch(/retry\s*:\s*\(\)\s*=>\s*void/);
    expect(source).toContain("retry()");
    expect(source).not.toMatch(/\breset\s*:\s*\(\)\s*=>\s*void/);
  });

  it("loading.tsx exibe skeleton acessível com rótulo traduzido", async () => {
    const { default: LocaleLoading } = await import("@/app/[locale]/loading");
    const tree = await LocaleLoading();
    const elements = collectElements(tree);

    expect(elements.some((element) => element.props["role"] === "status")).toBe(true);
    expect(
      elements.some(
        (element) =>
          typeof element.props["className"] === "string" &&
          element.props["className"].includes("jp-skeleton"),
      ),
    ).toBe(true);
    expect(collectText(tree)).toContain("loading.label");
  });

  it("not-found.tsx renderiza 404 editorial com links de recuperação em PT", async () => {
    const { default: LocaleNotFound } = await import("@/app/[locale]/not-found");
    const { Link } = await import("@/i18n/navigation");
    const { SiteHeader } = await import("@/components/editorial/SiteHeader");
    const tree = await LocaleNotFound();

    const text = collectText(tree);
    expect(text).toContain("notFound.eyebrow");
    expect(text).toContain("notFound.title");
    expect(text).toContain("notFound.body");

    const hrefs = findElements(tree, Link).map((element) => element.props["href"]);
    expect(hrefs).toEqual(expect.arrayContaining(["/", "/blog", "/cursos", "/contato"]));

    const header = findElements(tree, SiteHeader)[0];
    expect(header?.props["locale"]).toBe("pt");
  });

  it("not-found.tsx resolve o locale italiano da requisição (copy IT)", async () => {
    const { getLocale, getTranslations } = await import("next-intl/server");
    vi.mocked(getLocale).mockResolvedValueOnce("it");
    const { default: LocaleNotFound } = await import("@/app/[locale]/not-found");
    const { SiteHeader } = await import("@/components/editorial/SiteHeader");

    const tree = await LocaleNotFound();

    expect(vi.mocked(getTranslations)).toHaveBeenCalledWith({
      locale: "it",
      namespace: "notFound",
    });
    expect(findElements(tree, SiteHeader)[0]?.props["locale"]).toBe("it");
  });

  it("error.tsx renderiza alerta e botão de tentar novamente com copy traduzida", async () => {
    const { default: LocaleError } = await import("@/app/[locale]/error");
    const retry = vi.fn();
    const html = renderToStaticMarkup(createElement(LocaleError, { error: new Error("boom"), retry }));

    expect(html).toContain('role="alert"');
    expect(html).toContain("errorPage.title");
    expect(html).toContain("errorPage.body");
    expect(html).toContain("errors.retry");
    expect(html).toMatch(/<button[^>]*type="button"/);
  });

  it("mantém todas as chaves de copy dos estados em pt.json e it.json", () => {
    const requiredKeys = [
      "errors.retry",
      "errors.retrying",
      "errors.loadFailedTitle",
      "errors.loadFailedBody",
      "errorPage.eyebrow",
      "errorPage.title",
      "errorPage.body",
      "errorPage.homeCta",
      "errorPage.digestLabel",
      "notFound.eyebrow",
      "notFound.title",
      "notFound.body",
      "notFound.homeCta",
      "notFound.blogCta",
      "notFound.catalogCta",
      "notFound.contactCta",
      "loading.label",
    ];
    for (const [locale, messages] of [
      ["pt", ptMessages],
      ["it", itMessages],
    ] as const) {
      for (const key of requiredKeys) {
        const value = readMessage(messages, key);
        expect(typeof value, `${locale}:${key} deve existir`).toBe("string");
        expect(String(value).trim().length, `${locale}:${key} não pode ser vazio`).toBeGreaterThan(0);
      }
    }
  });
});

describe("ErrorRetryCallout — falha de dados com retry (issue #42)", () => {
  it("renderiza callout role=alert com título, mensagem e botão de tentar novamente", async () => {
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");
    const html = renderToStaticMarkup(createElement(ErrorRetryCallout, {}));

    expect(html).toContain('role="alert"');
    expect(html).toContain("errors.loadFailedTitle");
    expect(html).toContain("errors.loadFailedBody");
    expect(html).toContain("errors.retry");
    expect(html).toMatch(/<button[^>]*type="button"/);
  });

  it("aceita título/mensagem customizados e handler de retry próprio", async () => {
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");
    const html = renderToStaticMarkup(
      createElement(ErrorRetryCallout, {
        title: "Título próprio",
        message: "Mensagem própria",
        onRetry: () => undefined,
      }),
    );

    expect(html).toContain("Título próprio");
    expect(html).toContain("Mensagem própria");
    expect(html).toContain("errors.retry");
  });
});

describe("Blog index — falha de busca ≠ lista vazia (issue #42)", () => {
  it("mostra erro com retry quando listBlogPosts lança, sem exibir o vazio editorial", async () => {
    mocks.contentService.listBlogPosts.mockRejectedValue(new Error("db down"));
    const { default: BlogIndexPage } = await import("@/app/[locale]/blog/page");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await BlogIndexPage({
      params: Promise.resolve({ locale: "pt" }),
      searchParams: Promise.resolve({}),
    });

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(collectText(tree)).not.toContain("blog.empty");
  });

  it("mantém o vazio editorial quando a chamada tem sucesso e retorna []", async () => {
    mocks.contentService.listBlogPosts.mockResolvedValue([]);
    const { default: BlogIndexPage } = await import("@/app/[locale]/blog/page");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await BlogIndexPage({
      params: Promise.resolve({ locale: "pt" }),
      searchParams: Promise.resolve({}),
    });

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(0);
    expect(collectText(tree)).toContain("blog.empty");
  });
});

describe("Catálogo (/cursos) — falha de busca ≠ lista vazia (issue #42)", () => {
  it("mostra erro com retry quando listCatalogProducts lança", async () => {
    mocks.catalogBillingService.listCatalogProducts.mockRejectedValue(new Error("db down"));
    const { default: CatalogPage } = await import("@/app/[locale]/cursos/page");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await CatalogPage({
      params: Promise.resolve({ locale: "pt" }),
      searchParams: Promise.resolve({}),
    });

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(collectText(tree)).not.toContain("catalog.empty");
  });

  it("mostra erro com retry quando o container de catálogo está indisponível (não mascara como vazio)", async () => {
    mocks.containerOk.billing = false;
    const { default: CatalogPage } = await import("@/app/[locale]/cursos/page");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await CatalogPage({
      params: Promise.resolve({ locale: "pt" }),
      searchParams: Promise.resolve({}),
    });

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(collectText(tree)).not.toContain("catalog.empty");
  });

  it("mantém o vazio editorial quando a chamada tem sucesso e retorna []", async () => {
    mocks.catalogBillingService.listCatalogProducts.mockResolvedValue([]);
    const { default: CatalogPage } = await import("@/app/[locale]/cursos/page");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await CatalogPage({
      params: Promise.resolve({ locale: "pt" }),
      searchParams: Promise.resolve({}),
    });

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(0);
    expect(collectText(tree)).toContain("catalog.empty");
  });
});

describe("Área do aluno (/aluno) — falha de dashboard ≠ curso vazio (issue #42)", () => {
  it("mostra erro com retry quando getStudentDashboard retorna ok=false", async () => {
    mocks.lmsService.getStudentDashboard.mockResolvedValue(FAILURE);
    const { default: StudentDashboardPage } = await import("@/app/[locale]/aluno/page");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await StudentDashboardPage({ params: Promise.resolve({ locale: "pt" }) });

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(1);
    const text = collectText(tree);
    expect(text).not.toContain("lms.noCoursesYet");
    expect(text).not.toContain("lms.noCertificatesYet");
  });

  it("mostra erro com retry quando o container LMS está indisponível", async () => {
    mocks.containerOk.lms = false;
    const { default: StudentDashboardPage } = await import("@/app/[locale]/aluno/page");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await StudentDashboardPage({ params: Promise.resolve({ locale: "pt" }) });

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(collectText(tree)).not.toContain("lms.noCoursesYet");
  });

  it("mantém os vazios de cursos e certificados quando o dashboard carrega com sucesso", async () => {
    const { default: StudentDashboardPage } = await import("@/app/[locale]/aluno/page");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await StudentDashboardPage({ params: Promise.resolve({ locale: "pt" }) });

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(0);
    const text = collectText(tree);
    expect(text).toContain("lms.noCoursesYet");
    expect(text).toContain("lms.noCertificatesYet");
  });
});

describe("Detalhes (/blog/[slug] e /cursos/[slug]) — 404 real ≠ falha de serviço", () => {
  it("blog/[slug]: post inexistente continua acionando notFound() (404 editorial)", async () => {
    mocks.contentService.getBlogPostBySlug.mockResolvedValue(null);
    const { default: BlogPostPage } = await import("@/app/[locale]/blog/[slug]/page");

    await expect(
      BlogPostPage({ params: Promise.resolve({ locale: "pt", slug: "sumiu" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("blog/[slug]: container indisponível lança erro para o error.tsx (não mascara como 404)", async () => {
    mocks.containerOk.content = false;
    const { default: BlogPostPage } = await import("@/app/[locale]/blog/[slug]/page");

    await expect(
      BlogPostPage({ params: Promise.resolve({ locale: "pt", slug: "qualquer" }) }),
    ).rejects.toThrow("content-service-unavailable");
  });

  it("cursos/[slug]: produto inexistente continua acionando notFound() (404 editorial)", async () => {
    mocks.catalogBillingService.getProductBySlug.mockResolvedValue(null);
    const { default: ProductDetailPage } = await import("@/app/[locale]/cursos/[slug]/page");

    await expect(
      ProductDetailPage({ params: Promise.resolve({ locale: "pt", slug: "sumiu" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("cursos/[slug]: container indisponível lança erro para o error.tsx (não mascara como 404)", async () => {
    mocks.containerOk.billing = false;
    const { default: ProductDetailPage } = await import("@/app/[locale]/cursos/[slug]/page");

    await expect(
      ProductDetailPage({ params: Promise.resolve({ locale: "pt", slug: "qualquer" }) }),
    ).rejects.toThrow("catalog-service-unavailable");
  });
});

describe("Estúdio Administrativo — falha de fetch mostra erro + retry, não EmptyStateCard", () => {
  const localeParams = { params: Promise.resolve({ locale: "pt" }) };

  it("admin/site/artigos: falha em listBlogPosts troca o client pelo callout de erro", async () => {
    mocks.adminService.listBlogPosts.mockResolvedValue(FAILURE);
    const { default: AdminSiteArticlesPage } = await import("@/app/[locale]/admin/site/artigos/page");
    const { SiteArticlesClient } = await import("@/components/admin/site/SiteArticlesClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminSiteArticlesPage(localeParams);

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findElements(tree, SiteArticlesClient)).toHaveLength(0);
  });

  it("admin/site/artigos: com todas as listagens ok renderiza o client sem callout", async () => {
    const { default: AdminSiteArticlesPage } = await import("@/app/[locale]/admin/site/artigos/page");
    const { SiteArticlesClient } = await import("@/components/admin/site/SiteArticlesClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminSiteArticlesPage(localeParams);

    expect(findElements(tree, SiteArticlesClient)).toHaveLength(1);
    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(0);
  });

  it("admin/ensino/cursos (ADMIN): falha em getSnapshot (taxonomia) troca o client pelo callout", async () => {
    mocks.taxonomyService.getSnapshot.mockResolvedValue(FAILURE);
    const { default: AdminTeachingCoursesPage } = await import("@/app/[locale]/admin/ensino/cursos/page");
    const { CoursesCatalogClient } = await import("@/components/admin/courses/CoursesCatalogClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminTeachingCoursesPage(localeParams);

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findElements(tree, CoursesCatalogClient)).toHaveLength(0);
  });

  it("admin/ensino/cursos (ADMIN): com todas as listagens ok renderiza o client sem callout", async () => {
    const { default: AdminTeachingCoursesPage } = await import("@/app/[locale]/admin/ensino/cursos/page");
    const { CoursesCatalogClient } = await import("@/components/admin/courses/CoursesCatalogClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminTeachingCoursesPage(localeParams);

    expect(findElements(tree, CoursesCatalogClient)).toHaveLength(1);
    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(0);
  });

  it("admin/ensino/comentarios (EDITOR): moderador vê o client com comentários; falha vira callout", async () => {
    mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: EDITOR_ACTOR });
    const { default: AdminTeachingCommentsPage } = await import("@/app/[locale]/admin/ensino/comentarios/page");
    const { CoursesCommentsClient } = await import("@/components/admin/courses/CoursesCommentsClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const okTree = await AdminTeachingCommentsPage(localeParams);
    expect(findElements(okTree, CoursesCommentsClient)).toHaveLength(1);
    expect(findElements(okTree, ErrorRetryCallout)).toHaveLength(0);

    mocks.adminService.listCommentsForModeration.mockResolvedValue(FAILURE);
    const failedTree = await AdminTeachingCommentsPage(localeParams);
    expect(findElements(failedTree, ErrorRetryCallout)).toHaveLength(1);
    expect(findElements(failedTree, CoursesCommentsClient)).toHaveLength(0);
  });

  it("admin/ensino/perguntas: falha em listQuestions troca o client pelo callout", async () => {
    mocks.assessmentsService.listQuestions.mockResolvedValue(FAILURE);
    const { default: AdminTeachingQuestionsPage } = await import("@/app/[locale]/admin/ensino/perguntas/page");
    const { ExercisesBankClient } = await import("@/components/admin/exercises/ExercisesBankClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminTeachingQuestionsPage(localeParams);

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findElements(tree, ExercisesBankClient)).toHaveLength(0);
  });

  it("admin/ensino/perguntas: com todas as listagens ok renderiza o client sem callout", async () => {
    const { default: AdminTeachingQuestionsPage } = await import("@/app/[locale]/admin/ensino/perguntas/page");
    const { ExercisesBankClient } = await import("@/components/admin/exercises/ExercisesBankClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminTeachingQuestionsPage(localeParams);

    expect(findElements(tree, ExercisesBankClient)).toHaveLength(1);
    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(0);
  });

  it("admin/registro-atividades: falha na trilha de auditoria troca o client pelo callout", async () => {
    mocks.adminService.listAuditLogs.mockResolvedValue(FAILURE);
    const { default: AdminActivityLogPage } = await import(
      "@/app/[locale]/admin/registro-atividades/page"
    );
    const { AdminSettingsClient } = await import("@/components/admin/AdminSettingsClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminActivityLogPage(localeParams);

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findElements(tree, AdminSettingsClient)).toHaveLength(0);
  });

  it("admin/registro-atividades: com a chamada ok renderiza o client sem callout", async () => {
    const { default: AdminActivityLogPage } = await import(
      "@/app/[locale]/admin/registro-atividades/page"
    );
    const { AdminSettingsClient } = await import("@/components/admin/AdminSettingsClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminActivityLogPage(localeParams);

    expect(findElements(tree, AdminSettingsClient)).toHaveLength(1);
    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(0);
  });

  it("admin/whatsapp-contato: falha ao carregar as configurações troca o client pelo callout", async () => {
    mocks.adminService.getSiteSettings.mockResolvedValue(FAILURE);
    const { default: AdminWhatsappContactPage } = await import(
      "@/app/[locale]/admin/whatsapp-contato/page"
    );
    const { AdminSettingsClient } = await import("@/components/admin/AdminSettingsClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminWhatsappContactPage(localeParams);

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findElements(tree, AdminSettingsClient)).toHaveLength(0);
  });

  it("admin/whatsapp-contato: com as chamadas ok renderiza o client sem callout", async () => {
    const { default: AdminWhatsappContactPage } = await import(
      "@/app/[locale]/admin/whatsapp-contato/page"
    );
    const { AdminSettingsClient } = await import("@/components/admin/AdminSettingsClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminWhatsappContactPage(localeParams);

    expect(findElements(tree, AdminSettingsClient)).toHaveLength(1);
    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(0);
  });

  it("admin/integracoes: falha nos documentos do tutor troca o client pelo callout", async () => {
    mocks.aiTutorService.listAdminKnowledgeDocuments.mockResolvedValue(FAILURE);
    const { default: AdminIntegrationsPage } = await import("@/app/[locale]/admin/integracoes/page");
    const { IntegrationsClient } = await import("@/components/admin/IntegrationsClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminIntegrationsPage({
      params: Promise.resolve({ locale: "pt" }),
      searchParams: Promise.resolve({}),
    });

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findElements(tree, IntegrationsClient)).toHaveLength(0);
  });

  it("admin/integracoes: com as chamadas ok renderiza o client sem callout", async () => {
    const { default: AdminIntegrationsPage } = await import("@/app/[locale]/admin/integracoes/page");
    const { IntegrationsClient } = await import("@/components/admin/IntegrationsClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminIntegrationsPage({
      params: Promise.resolve({ locale: "pt" }),
      searchParams: Promise.resolve({}),
    });

    expect(findElements(tree, IntegrationsClient)).toHaveLength(1);
    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(0);
  });

  it("admin/comercial/condicoes: falha em listCommercialRules mostra callout com retry", async () => {
    mocks.adminService.listCommercialRules.mockResolvedValue(FAILURE);
    const { default: AdminCommercialRulesPage } = await import("@/app/[locale]/admin/comercial/condicoes/page");
    const { CommercialRulesClient } = await import("@/components/admin/commercial/CommercialRulesClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminCommercialRulesPage(localeParams);

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findElements(tree, CommercialRulesClient)).toHaveLength(0);
  });

  it("admin/mensagens: falha em listContactMessages mostra callout com retry", async () => {
    mocks.adminService.listContactMessages.mockResolvedValue(FAILURE);
    const { default: AdminMessagesPage } = await import("@/app/[locale]/admin/mensagens/page");
    const { CommercialContactsClient } = await import(
      "@/components/admin/commercial/CommercialContactsClient"
    );
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminMessagesPage(localeParams);

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findElements(tree, CommercialContactsClient)).toHaveLength(0);
  });

  it("admin/mensagens: com a listagem ok renderiza CommercialContactsClient com a primeira página", async () => {
    const { default: AdminMessagesPage } = await import("@/app/[locale]/admin/mensagens/page");
    const { CommercialContactsClient } = await import(
      "@/components/admin/commercial/CommercialContactsClient"
    );
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminMessagesPage(localeParams);

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(0);
    const clients = findElements(tree, CommercialContactsClient);
    expect(clients).toHaveLength(1);
    expect(clients[0]?.props.locale).toBe("pt");
    expect(clients[0]?.props.initialContactsPage).toEqual(EMPTY_PAGE);
  });

  it("admin/relatorios: renderiza CommercialReportsPanel (ADMIN com reports:view_commercial)", async () => {
    const { default: AdminReportsPage } = await import("@/app/[locale]/admin/relatorios/page");
    const { CommercialReportsPanel } = await import(
      "@/components/admin/commercial/CommercialReportsPanel"
    );

    const tree = await AdminReportsPage(localeParams);

    const panels = findElements(tree, CommercialReportsPanel);
    expect(panels).toHaveLength(1);
    expect(panels[0]?.props.locale).toBe("pt");
  });

  it("admin/ensino/aulas-101: falha no overview mostra callout com retry", async () => {
    mocks.bookingService.getAdminScheduleOverview.mockResolvedValue(FAILURE);
    const { default: AdminTeachingLive101Page } = await import("@/app/[locale]/admin/ensino/aulas-101/page");
    const { AdminScheduleClient } = await import("@/components/admin/AdminScheduleClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminTeachingLive101Page(localeParams);

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findElements(tree, AdminScheduleClient)).toHaveLength(0);
  });

  it("admin (dashboard): falha no snapshot mostra callout com retry", async () => {
    mocks.adminService.getDashboard.mockResolvedValue(FAILURE);
    const { default: AdminPage } = await import("@/app/[locale]/admin/page");
    const { AdminDashboardClient } = await import("@/components/admin/AdminDashboardClient");
    const { ErrorRetryCallout } = await import("@/components/ui/ErrorRetryCallout");

    const tree = await AdminPage(localeParams);

    expect(findElements(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findElements(tree, AdminDashboardClient)).toHaveLength(0);
  });

  it("nenhuma página admin mascara falha com '*.ok ? *.data : []'", () => {
    const adminDir = join(LOCALE_APP_DIR, "admin");
    const pageFiles: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name === "page.tsx") pageFiles.push(full);
      }
    };
    walk(adminDir);

    expect(pageFiles.length).toBeGreaterThanOrEqual(8);
    const silentFallback = /\.ok\s*\?\s*[\w.?]+\s*:\s*\[\]/u;
    const offenders = pageFiles
      .filter((file) => silentFallback.test(readFileSync(file, "utf8")))
      .map((file) => file.replace(LOCALE_APP_DIR, "src/app/[locale]"));
    expect(offenders).toEqual([]);
  });

  it("MediaLibraryModal distingue erro de biblioteca vazia e oferece retry", () => {
    const source = readFileSync(
      resolve(import.meta.dirname, "../../src/components/admin/MediaLibraryModal.tsx"),
      "utf8",
    );

    expect(source).toMatch(/catch\s*(\([^)]*\))?\s*\{[\s\S]{0,200}setLoadError\(true\)/u);
    expect(source).toContain("ErrorRetryCallout");
    expect(source).toContain("onRetry={() => void loadAssets()}");
    expect(source).toMatch(/if\s*\(!res\.ok\)\s*throw/u);
    // O ramo de erro precisa ser avaliado antes do vazio editorial.
    const errorBranchIndex = source.indexOf("loadError ?");
    const emptyBranchIndex = source.indexOf("assets.length === 0 ?");
    expect(errorBranchIndex).toBeGreaterThan(-1);
    expect(emptyBranchIndex).toBeGreaterThan(errorBranchIndex);
  });
});
