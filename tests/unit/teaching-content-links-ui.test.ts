import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";
import type { ContentLinkRecord } from "@/domain/teaching/types";
import {
  contentLinksQuerySchema,
  linkContentSchema,
} from "@/application/contracts/teaching.contracts";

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
    useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
    usePathname: () => "/pt/admin/ensino/formacoes",
  };
});

import { AdminToastProvider } from "@/components/admin/ui/AdminToast";
import { EntityDetailTabs } from "@/components/admin/teaching/EntityDetailTabs";
import { ContentLinksEditor } from "@/components/admin/teaching/ContentLinksEditor";
import {
  buildAddContentLinkPayload,
  contentLinkCatalogUrl,
  contentLinkChildType,
  contentLinkDisplayTitle,
  contentLinkQueryUrl,
  extractContentLinkCandidates,
  filterContentLinkCandidates,
  visibleContentLinks,
  type ContentLinkCandidate,
} from "@/components/admin/teaching/content-links-helpers";

const PARENT_ID = "01950000-0000-7000-8000-000000000201";
const LINK_MATERIAL = "01950000-0000-7000-8000-000000009101";
const LINK_QUIZ = "01950000-0000-7000-8000-000000009102";
const LINK_LIST = "01950000-0000-7000-8000-000000009103";
const MATERIAL_ID = "01950000-0000-7000-8000-000000002301";
const QUIZ_ID = "01950000-0000-7000-8000-000000002401";
const LIST_ID = "01950000-0000-7000-8000-000000002402";

const MATERIALS_PAYLOAD = {
  materials: [
    {
      id: MATERIAL_ID,
      slug: "material-1",
      deletedAt: null,
      translations: {
        pt: { title: "Material de Apoio 1", description: "x" },
        it: { title: "Materiale di supporto 1", description: "x" },
      },
    },
    {
      id: "01950000-0000-7000-8000-000000002399",
      slug: "material-deleted",
      deletedAt: new Date("2026-01-02T00:00:00Z"),
      translations: { pt: { title: "Excluído" }, it: { title: "Eliminato" } },
    },
  ],
};

const ASSESSMENTS_PAYLOAD = {
  assessments: [
    {
      id: QUIZ_ID,
      slug: "quiz-1",
      kind: "QUIZ",
      titlePt: "Quiz 1",
      titleIt: "Quiz 1 IT",
      deletedAt: null,
    },
    {
      id: LIST_ID,
      slug: "lista-1",
      kind: "EXERCISE_LIST",
      titlePt: "Lista 1",
      titleIt: "Lista 1 IT",
      deletedAt: null,
    },
  ],
};

function linkRecord(
  id: string,
  childType: ContentLinkRecord["childType"],
  childId: string,
): ContentLinkRecord {
  return {
    id,
    parentType: "COURSE",
    parentId: PARENT_ID,
    childType,
    childId,
    position: 1,
    createdAt: new Date("2026-01-01T00:00:00Z"),
  };
}

describe("content-links-helpers (Fase E1, #125)", () => {
  it("mapeia kind para childType: MATERIAL→SUPPORT_MATERIAL, QUIZ/EXERCISE_LIST→ASSESSMENT", () => {
    expect(contentLinkChildType("MATERIAL")).toBe("SUPPORT_MATERIAL");
    expect(contentLinkChildType("QUIZ")).toBe("ASSESSMENT");
    expect(contentLinkChildType("EXERCISE_LIST")).toBe("ASSESSMENT");
  });

  it("monta a URL de listagem e a URL do catálogo por kind", () => {
    expect(contentLinkQueryUrl("COURSE", PARENT_ID)).toBe(
      `/api/admin/content-links?parentType=COURSE&parentId=${PARENT_ID}`,
    );
    expect(contentLinkCatalogUrl("MATERIAL")).toBe("/api/admin/materials");
    expect(contentLinkCatalogUrl("QUIZ")).toBe("/api/admin/assessments");
    expect(contentLinkCatalogUrl("EXERCISE_LIST")).toBe("/api/admin/assessments");
  });

  it("extrai candidatos de materiais ignorando excluídos e mantendo títulos bilíngues", () => {
    const candidates = extractContentLinkCandidates("MATERIAL", MATERIALS_PAYLOAD);
    expect(candidates).toEqual([
      {
        id: MATERIAL_ID,
        titlePt: "Material de Apoio 1",
        titleIt: "Materiale di supporto 1",
        kind: null,
      },
    ]);
  });

  it("extrai candidatos de avaliações filtrando pelo kind (QUIZ vs EXERCISE_LIST)", () => {
    const quizzes = extractContentLinkCandidates("QUIZ", ASSESSMENTS_PAYLOAD);
    expect(quizzes.map((c) => c.id)).toEqual([QUIZ_ID]);
    expect(quizzes[0]?.kind).toBe("QUIZ");

    const lists = extractContentLinkCandidates("EXERCISE_LIST", ASSESSMENTS_PAYLOAD);
    expect(lists.map((c) => c.id)).toEqual([LIST_ID]);
    expect(lists[0]?.kind).toBe("EXERCISE_LIST");
  });

  it("payload inválido ou nulo devolve lista vazia", () => {
    expect(extractContentLinkCandidates("MATERIAL", null)).toEqual([]);
    expect(extractContentLinkCandidates("QUIZ", {})).toEqual([]);
  });

  it("visíveis: só os vínculos do kind do editor, com título resolvido por locale", () => {
    const links = [
      linkRecord(LINK_MATERIAL, "SUPPORT_MATERIAL", MATERIAL_ID),
      linkRecord(LINK_QUIZ, "ASSESSMENT", QUIZ_ID),
      linkRecord(LINK_LIST, "ASSESSMENT", LIST_ID),
    ];
    const quizCandidates = extractContentLinkCandidates("QUIZ", ASSESSMENTS_PAYLOAD);
    const quizLinks = visibleContentLinks(links, quizCandidates, "QUIZ");
    expect(quizLinks).toEqual([
      { linkId: LINK_QUIZ, childId: QUIZ_ID, titlePt: "Quiz 1", titleIt: "Quiz 1 IT" },
    ]);
    expect(contentLinkDisplayTitle(quizLinks[0]!, "pt")).toBe("Quiz 1");
    expect(contentLinkDisplayTitle(quizLinks[0]!, "it")).toBe("Quiz 1 IT");

    const materialCandidates = extractContentLinkCandidates("MATERIAL", MATERIALS_PAYLOAD);
    const materialLinks = visibleContentLinks(links, materialCandidates, "MATERIAL");
    expect(materialLinks.map((l) => l.childId)).toEqual([MATERIAL_ID]);

    const listCandidates = extractContentLinkCandidates("EXERCISE_LIST", ASSESSMENTS_PAYLOAD);
    expect(visibleContentLinks(links, listCandidates, "EXERCISE_LIST").map((l) => l.childId)).toEqual([
      LIST_ID,
    ]);
  });

  it("material vinculado fora do catálogo ainda aparece (fallback id) para permitir remover", () => {
    const links = [
      linkRecord(LINK_MATERIAL, "SUPPORT_MATERIAL", "01950000-0000-7000-8000-0000000023ff"),
    ];
    const visible = visibleContentLinks(links, [], "MATERIAL");
    expect(visible).toHaveLength(1);
    expect(contentLinkDisplayTitle(visible[0]!, "pt")).toBe("01950000");
  });

  it("filtra candidatos pela busca e marca já vinculados", () => {
    const candidates: readonly ContentLinkCandidate[] = [
      { id: QUIZ_ID, titlePt: "Quiz A", titleIt: "Quiz A IT", kind: "QUIZ" },
      { id: LIST_ID, titlePt: "Lista B", titleIt: "Lista B IT", kind: "EXERCISE_LIST" },
    ];
    const all = filterContentLinkCandidates(candidates, {
      query: "",
      existingChildIds: new Set([QUIZ_ID]),
    });
    expect(all.map((c) => [c.id, c.alreadyLinked])).toEqual([
      [QUIZ_ID, true],
      [LIST_ID, false],
    ]);
    const filtered = filterContentLinkCandidates(candidates, {
      query: "lista",
      existingChildIds: new Set(),
    });
    expect(filtered.map((c) => c.id)).toEqual([LIST_ID]);
  });

  it("monta o payload do POST e recusa childId vazio", () => {
    const built = buildAddContentLinkPayload({
      parentType: "COURSE",
      parentId: PARENT_ID,
      kind: "QUIZ",
      childId: QUIZ_ID,
    });
    expect(built).toEqual({
      ok: true,
      payload: {
        parentType: "COURSE",
        parentId: PARENT_ID,
        childType: "ASSESSMENT",
        childId: QUIZ_ID,
      },
    });
    expect(
      buildAddContentLinkPayload({
        parentType: "COURSE",
        parentId: PARENT_ID,
        kind: "MATERIAL",
        childId: "  ",
      }),
    ).toEqual({ ok: false, reason: "missingChild" });
  });

  it("payload do POST e URL de listagem são aceitos pelos contratos reais da rota", () => {
    for (const [kind, childId, childType] of [
      ["MATERIAL", MATERIAL_ID, "SUPPORT_MATERIAL"],
      ["QUIZ", QUIZ_ID, "ASSESSMENT"],
      ["EXERCISE_LIST", LIST_ID, "ASSESSMENT"],
    ] as const) {
      const built = buildAddContentLinkPayload({
        parentType: "FORMATION",
        parentId: PARENT_ID,
        kind,
        childId,
      });
      expect(built.ok).toBe(true);
      if (!built.ok) continue;
      const parsed = linkContentSchema.safeParse(built.payload);
      expect(parsed.success, `linkContentSchema (${kind})`).toBe(true);
      if (parsed.success) {
        expect(parsed.data.childType).toBe(childType);
        expect(parsed.data.position).toBe(1);
      }
    }
    const url = new URL(contentLinkQueryUrl("MODULE", PARENT_ID), "https://example.test");
    expect(
      contentLinksQuerySchema.safeParse({
        parentType: url.searchParams.get("parentType"),
        parentId: url.searchParams.get("parentId"),
      }).success,
    ).toBe(true);
  });
});

describe("EntityDetailTabs (Fase E1, #125)", () => {
  const tabs = [
    { id: "data", label: "Dados" },
    { id: "prerequisites", label: "Pré-requisitos" },
    { id: "quizzes", label: "Quizzes" },
  ] as const;

  it("renderiza as abas no SegmentedControl com a ativa marcada e o conteúdo em <section aria-label> (UX-21)", () => {
    const html = renderToStaticMarkup(
      createElement(
        EntityDetailTabs,
        { tabs, active: "prerequisites", onChange: () => undefined },
        createElement("p", null, "Conteúdo da aba"),
      ),
    );
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain("adminStudio.entityTabs.ariaLabel");
    expect(html).toContain(">Dados<");
    expect(html).toContain(">Pré-requisitos<");
    expect(html).toContain(">Quizzes<");
    expect(html).toMatch(/<button[^>]*aria-checked="true"[^>]*>[\s\S]*?Pré-requisitos/u);
    expect(html).toMatch(
      /<section[^>]*aria-label="Pré-requisitos"[^>]*>[\s\S]*?Conteúdo da aba[\s\S]*?<\/section>/u,
    );
    expect(html).not.toContain('role="tabpanel"');
  });
});

describe("ContentLinksEditor (Fase E1, #125)", () => {
  it("lista os vínculos do kind com título, botão remover e seletor de candidatos marcando já vinculados", () => {
    const html = renderToStaticMarkup(
      createElement(
        AdminToastProvider,
        null,
        createElement(ContentLinksEditor, {
          parentType: "COURSE",
          parentId: PARENT_ID,
          kind: "QUIZ",
          locale: "pt",
          initialLinks: [
            linkRecord(LINK_MATERIAL, "SUPPORT_MATERIAL", MATERIAL_ID),
            linkRecord(LINK_QUIZ, "ASSESSMENT", QUIZ_ID),
            linkRecord(LINK_LIST, "ASSESSMENT", LIST_ID),
          ],
          initialCandidates: [
            ...extractContentLinkCandidates("QUIZ", ASSESSMENTS_PAYLOAD),
            {
              id: "01950000-0000-7000-8000-000000002403",
              titlePt: "Quiz 2",
              titleIt: "Quiz 2 IT",
              kind: "QUIZ" as const,
            },
          ],
        }),
      ),
    );
    expect(html).toContain("adminStudio.contentLinks.kinds.QUIZ");
    // Só o Quiz vinculado aparece para o editor kind=QUIZ
    expect(html).toContain("Quiz 1");
    expect(html).toContain("Quiz 2");
    expect(html).not.toContain("Lista 1");
    expect(html).not.toContain("Material de Apoio 1");
    expect(html).toContain("adminStudio.contentLinks.remove");
    expect(html).toContain("adminStudio.contentLinks.alreadyLinked");
    expect(html).toContain("adminStudio.contentLinks.searchPlaceholder");
    expect(html).toContain("adminStudio.contentLinks.pick");
    expect(html).toContain("adminStudio.contentLinks.add");
    expect(html).not.toContain("adminStudio.contentLinks.empty");
  });

  it("mostra o estado vazio quando não há vínculos do kind", () => {
    const html = renderToStaticMarkup(
      createElement(
        AdminToastProvider,
        null,
        createElement(ContentLinksEditor, {
          parentType: "LESSON",
          parentId: PARENT_ID,
          kind: "MATERIAL",
          locale: "pt",
          initialLinks: [],
          initialCandidates: extractContentLinkCandidates("MATERIAL", MATERIALS_PAYLOAD),
        }),
      ),
    );
    expect(html).toContain("adminStudio.contentLinks.empty");
    expect(html).toContain("Material de Apoio 1");
    expect(html).toContain("adminStudio.contentLinks.pick");
  });

  it("mostra carregando enquanto busca a lista e o catálogo", () => {
    const html = renderToStaticMarkup(
      createElement(
        AdminToastProvider,
        null,
        createElement(ContentLinksEditor, {
          parentType: "LESSON",
          parentId: PARENT_ID,
          kind: "EXERCISE_LIST",
          locale: "pt",
        }),
      ),
    );
    expect(html).toContain("adminStudio.contentLinks.loading");
    expect(html).toContain("adminStudio.contentLinks.kinds.EXERCISE_LIST");
  });

  it("dicionários pt/it têm as chaves adminStudio.entityTabs.* e adminStudio.contentLinks.*", () => {
    const expectedTabs = [
      "ariaLabel",
      "data",
      "prerequisites",
      "courses",
      "modules",
      "lessons",
      "materials",
      "lists",
      "quizzes",
    ];
    const expectedLinks = [
      "empty",
      "add",
      "remove",
      "pick",
      "saved",
      "error",
      "removed",
      "loading",
      "unavailable",
      "searchPlaceholder",
      "clearSearchLabel",
      "alreadyLinked",
      "noCandidates",
      "resultsCount",
      "loadMore",
    ];
    for (const [label, messages] of [
      ["pt", ptMessages],
      ["it", itMessages],
    ] as const) {
      const studio = (messages as { readonly adminStudio: Record<string, unknown> }).adminStudio;
      const tabs = studio.entityTabs as Record<string, unknown> | undefined;
      const links = studio.contentLinks as Record<string, unknown> | undefined;
      expect(tabs, `${label}: adminStudio.entityTabs`).toBeTruthy();
      expect(links, `${label}: adminStudio.contentLinks`).toBeTruthy();
      for (const key of expectedTabs) {
        expect(typeof tabs?.[key], `${label}: entityTabs.${key}`).toBe("string");
        expect((tabs?.[key] as string).length, `${label}: entityTabs.${key}`).toBeGreaterThan(0);
      }
      for (const key of expectedLinks) {
        expect(typeof links?.[key], `${label}: contentLinks.${key}`).toBe("string");
        expect((links?.[key] as string).length, `${label}: contentLinks.${key}`).toBeGreaterThan(0);
      }
      const kinds = links?.kinds as Record<string, unknown> | undefined;
      for (const kind of ["MATERIAL", "EXERCISE_LIST", "QUIZ"]) {
        expect(typeof kinds?.[kind], `${label}: contentLinks.kinds.${kind}`).toBe("string");
      }
    }
  });
});
