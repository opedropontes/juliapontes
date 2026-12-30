import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

import AdminConfiguracoesPage from "@/app/[locale]/admin/configuracoes/page";
import AdminTaxonomyCategoriesPage from "@/app/[locale]/admin/configuracoes/taxonomia/categorias/page";
import AdminTaxonomyDisciplinesPage from "@/app/[locale]/admin/configuracoes/taxonomia/disciplinas/page";
import AdminTaxonomyKeywordsPage from "@/app/[locale]/admin/configuracoes/taxonomia/palavras-chave/page";
import AdminTeachingListsPage from "@/app/[locale]/admin/ensino/listas/page";
import AdminSiteAppearanceMenusPage from "@/app/[locale]/admin/site/aparencia/menus/page";
import AdminSiteAppearanceTextsPage from "@/app/[locale]/admin/site/aparencia/textos/page";
import AdminSiteFreeAreaPage from "@/app/[locale]/admin/site/area-gratuita/page";

/**
 * Rotas antigas do Estúdio que viram redirect server-side na Fase B3 (Estúdio IA v3, #122):
 * Configurações → Gerais; Aparência › Menus/Textos → abas da Aparência; Listas → Quiz/Lista;
 * Área Gratuita → Materiais; Taxonomia por tipo → aba `?tab=`.
 */
const V3_REDIRECTS: ReadonlyArray<
  readonly [string, (props: { params: Promise<{ locale: string }> }) => Promise<unknown>, string]
> = [
  ["/admin/configuracoes", AdminConfiguracoesPage, "/admin/gerais"],
  ["/admin/site/aparencia/menus", AdminSiteAppearanceMenusPage, "/admin/site/aparencia?tab=menus"],
  ["/admin/site/aparencia/textos", AdminSiteAppearanceTextsPage, "/admin/site/aparencia?tab=textos"],
  ["/admin/ensino/listas", AdminTeachingListsPage, "/admin/ensino/quizzes?kind=EXERCISE_LIST"],
  ["/admin/site/area-gratuita", AdminSiteFreeAreaPage, "/admin/ensino/materiais"],
  [
    "/admin/configuracoes/taxonomia/disciplinas",
    AdminTaxonomyDisciplinesPage,
    "/admin/configuracoes/taxonomia?tab=disciplinas",
  ],
  [
    "/admin/configuracoes/taxonomia/categorias",
    AdminTaxonomyCategoriesPage,
    "/admin/configuracoes/taxonomia?tab=categorias",
  ],
  [
    "/admin/configuracoes/taxonomia/palavras-chave",
    AdminTaxonomyKeywordsPage,
    "/admin/configuracoes/taxonomia?tab=palavras-chave",
  ],
];

describe("Estúdio IA v3 — B3: redirects server-side para as rotas/abas unificadas", () => {
  for (const [legacy, page, target] of V3_REDIRECTS) {
    it(`${legacy} redireciona para ${target} preservando o locale`, async () => {
      await expect(page({ params: Promise.resolve({ locale: "it" }) })).rejects.toThrow(
        `NEXT_REDIRECT:/it${target}`,
      );
      await expect(page({ params: Promise.resolve({ locale: "pt" }) })).rejects.toThrow(
        `NEXT_REDIRECT:/pt${target}`,
      );
    });
  }

  it("locale desconhecido cai no fallback pt (sem echo de segmento não suportado)", async () => {
    await expect(
      AdminConfiguracoesPage({ params: Promise.resolve({ locale: "es" }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/pt/admin/gerais");
  });
});
