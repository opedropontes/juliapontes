// Spec: .hermes/plans/2026-12-29_172939-estudio-v3-sidebar-abas-lote.md (Fase E — Taxonomia em página única com abas, card E7 de #125)
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";

const mocks = vi.hoisted(() => ({
  taxonomyService: { getSnapshot: vi.fn() },
  getServerSessionActor: vi.fn(),
  replace: vi.fn(),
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
    usePathname: () => "/admin/configuracoes/taxonomia",
  };
});

vi.mock("@/infrastructure/http/auth-http", () => ({
  getServerSessionActor: () => mocks.getServerSessionActor(),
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

vi.mock("@/components/auth/AuthPageShell", () => ({
  AuthPageShell: vi.fn(() => null),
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

import AdminTaxonomyPage from "@/app/[locale]/admin/configuracoes/taxonomia/page";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { TaxonomyPanel } from "@/components/admin/TaxonomyPanel";
import { TaxonomyTabsClient } from "@/components/admin/content/TaxonomyTabsClient";
import {
  TAXONOMY_TAB_IDS,
  isTaxonomyTabId,
  resolveTaxonomyTab,
  taxonomyTabHref,
  taxonomyTabSection,
} from "@/components/admin/content/taxonomy-tabs";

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
    emailVerifiedAt: new Date("2026-12-30T00:00:00.000Z"),
    phone: null,
    birthDate: null,
    guardianName: null,
    guardianEmail: null,
    guardianConsentAt: null,
    acceptedTermsAt: new Date("2026-12-30T00:00:00.000Z"),
    marketingConsentAt: null,
    anonymizedAt: null,
    createdAt: new Date("2026-12-30T00:00:00.000Z"),
    updatedAt: new Date("2026-12-30T00:00:00.000Z"),
  },
};

const SNAPSHOT: TaxonomySnapshot = {
  disciplines: [
    {
      id: "disc-1",
      slug: "gramatica",
      legacyCode: null,
      namePt: "Gramática",
      nameIt: "Grammatica",
      descriptionPt: null,
      descriptionIt: null,
      position: 1,
      isActive: true,
    },
  ],
  categories: [
    {
      id: "cat-1",
      parentId: null,
      disciplineId: null,
      slug: "concordancia",
      namePt: "Concordância",
      nameIt: "Concordanza",
      descriptionPt: null,
      descriptionIt: null,
      position: 1,
    },
  ],
  tags: [
    {
      id: "tag-1",
      slug: "dica",
      namePt: "dica",
      nameIt: "consiglio",
    },
  ],
};

function pageProps(tab?: string | string[]) {
  return {
    params: Promise.resolve({ locale: "pt" }),
    searchParams: Promise.resolve(tab === undefined ? {} : { tab }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: ADMIN_ACTOR });
  mocks.taxonomyService.getSnapshot.mockResolvedValue({ ok: true, data: SNAPSHOT });
});

describe("Taxonomia em página única — helpers de aba (Fase E7, #125)", () => {
  it("aceita só os três slugs de ?tab= e cai em disciplinas para ausente/inválido/repetido", () => {
    expect(TAXONOMY_TAB_IDS).toEqual(["disciplinas", "categorias", "palavras-chave"]);
    expect(isTaxonomyTabId("disciplinas")).toBe(true);
    expect(isTaxonomyTabId("categorias")).toBe(true);
    expect(isTaxonomyTabId("palavras-chave")).toBe(true);
    expect(isTaxonomyTabId("tags")).toBe(false);
    expect(isTaxonomyTabId("")).toBe(false);

    expect(resolveTaxonomyTab("disciplinas")).toBe("disciplinas");
    expect(resolveTaxonomyTab("categorias")).toBe("categorias");
    expect(resolveTaxonomyTab("palavras-chave")).toBe("palavras-chave");
    expect(resolveTaxonomyTab(undefined)).toBe("disciplinas");
    expect(resolveTaxonomyTab("desconhecida")).toBe("disciplinas");
    expect(resolveTaxonomyTab(["categorias", "palavras-chave"])).toBe("disciplinas");
  });

  it("mapeia cada slug para a seção do TaxonomyPanel e para o href canônico", () => {
    expect(taxonomyTabSection("disciplinas")).toBe("disciplines");
    expect(taxonomyTabSection("categorias")).toBe("categories");
    expect(taxonomyTabSection("palavras-chave")).toBe("keywords");

    expect(taxonomyTabHref("disciplinas")).toBe("/admin/configuracoes/taxonomia?tab=disciplinas");
    expect(taxonomyTabHref("categorias")).toBe("/admin/configuracoes/taxonomia?tab=categorias");
    expect(taxonomyTabHref("palavras-chave")).toBe(
      "/admin/configuracoes/taxonomia?tab=palavras-chave",
    );
  });
});

describe("Página /admin/configuracoes/taxonomia — leitura de ?tab= (Fase E7, #125)", () => {
  it("?tab= ausente cai em disciplinas e renderiza TaxonomyTabsClient com o snapshot", async () => {
    const tree = await AdminTaxonomyPage(pageProps());

    const shells = findByType(tree, AdminStudioShell);
    expect(shells).toHaveLength(1);
    expect(shells[0]?.props["currentSection"]).toBe("taxonomy");
    expect(shells[0]?.props["title"]).toBe("adminStudio.navTaxonomy");

    const clients = findByType(tree, TaxonomyTabsClient);
    expect(clients).toHaveLength(1);
    expect(clients[0]?.props["initialTab"]).toBe("disciplinas");
    expect(clients[0]?.props["initialTaxonomy"]).toEqual(SNAPSHOT);
  });

  it("?tab=disciplinas|categorias|palavras-chave repassa a aba ao client", async () => {
    for (const tab of TAXONOMY_TAB_IDS) {
      const tree = await AdminTaxonomyPage(pageProps(tab));
      const clients = findByType(tree, TaxonomyTabsClient);
      expect(clients).toHaveLength(1);
      expect(clients[0]?.props["initialTab"]).toBe(tab);
    }
  });

  it("?tab= desconhecido ou repetido (?tab=a&tab=b) cai em disciplinas", async () => {
    for (const raw of ["taxonomy", ["categorias", "palavras-chave"]]) {
      const tree = await AdminTaxonomyPage(pageProps(raw as string | string[]));
      const clients = findByType(tree, TaxonomyTabsClient);
      expect(clients[0]?.props["initialTab"]).toBe("disciplinas");
    }
  });
});

describe("TaxonomyTabsClient — abas Disciplinas | Categorias | Palavras-chave (Fase E7, #125)", () => {
  function renderTabs(initialTab: "disciplinas" | "categorias" | "palavras-chave"): string {
    return renderToStaticMarkup(
      createElement(TaxonomyTabsClient, { initialTaxonomy: SNAPSHOT, initialTab }),
    );
  }

  it("renderiza o radiogroup com as 3 abas na ordem e a aba inicial marcada", () => {
    const html = renderTabs("categorias");

    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-label="adminStudio.taxonomy.tabsAriaLabel"');

    const disciplinesIdx = html.indexOf("adminStudio.navDisciplines");
    const categoriesIdx = html.indexOf("adminStudio.navCategories");
    const keywordsIdx = html.indexOf("adminStudio.navKeywords");
    expect(disciplinesIdx).toBeGreaterThan(-1);
    expect(categoriesIdx).toBeGreaterThan(disciplinesIdx);
    expect(keywordsIdx).toBeGreaterThan(categoriesIdx);

    // A aba ativa recebe aria-checked="true"; as demais ficam false.
    const checkedRadios = [...html.matchAll(/role="radio"[^>]*aria-checked="true"[^>]*>/gu)].length;
    expect(checkedRadios).toBe(1);
    expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?adminStudio\.navCategories/u);
  });

  it("cada aba mostra somente a seção correspondente do TaxonomyPanel", () => {
    const disciplines = renderTabs("disciplinas");
    expect(disciplines).toContain("adminStudio.taxonomy.disciplinesTitle");
    expect(disciplines).toContain("Gramática");
    expect(disciplines).not.toContain("adminStudio.taxonomy.categoriesLabel");
    expect(disciplines).not.toContain("adminStudio.taxonomy.tagsLabel");

    const categories = renderTabs("categorias");
    expect(categories).toContain("adminStudio.taxonomy.categoriesLabel");
    expect(categories).toContain("Concordância");
    expect(categories).not.toContain("adminStudio.taxonomy.disciplinesTitle");
    expect(categories).not.toContain("adminStudio.taxonomy.tagsLabel");

    const keywords = renderTabs("palavras-chave");
    expect(keywords).toContain("adminStudio.taxonomy.tagsLabel");
    expect(keywords).not.toContain("adminStudio.taxonomy.disciplinesTitle");
    expect(keywords).not.toContain("adminStudio.taxonomy.categoriesLabel");
  });

  it("reusa TaxonomyPanel com a seção mapeada da aba e mantém o painel de cada aba", () => {
    const tree = createElement(TaxonomyTabsClient, {
      initialTaxonomy: SNAPSHOT,
      initialTab: "palavras-chave",
    });
    expect(tree.type).toBe(TaxonomyTabsClient);
    const html = renderTabs("palavras-chave");
    // Form de criação de palavra-chave presente (painel real, não placeholder).
    expect(html).toContain("adminStudio.taxonomy.quickTagPlaceholder");
    expect(html).toContain("adminStudio.taxonomy.addTagCta");
    expect(TaxonomyPanel).toBeTypeOf("function");
  });

  it("as keys i18n das abas existem em pt e it (pt/it paritários)", () => {
    for (const messages of [ptMessages, itMessages]) {
      const studio = messages.adminStudio as Record<string, unknown>;
      const taxonomy = studio["taxonomy"] as Record<string, string>;
      expect(typeof studio["navDisciplines"]).toBe("string");
      expect(typeof studio["navCategories"]).toBe("string");
      expect(typeof studio["navKeywords"]).toBe("string");
      expect(typeof taxonomy["tabsAriaLabel"]).toBe("string");
    }
    expect((ptMessages.adminStudio as Record<string, unknown>)["navDisciplines"]).toBe("Disciplinas");
    expect((itMessages.adminStudio as Record<string, unknown>)["navDisciplines"]).toBe("Discipline");
  });
});
