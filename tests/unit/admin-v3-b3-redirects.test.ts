import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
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
import AdminSiteMenusPage from "@/app/[locale]/admin/site/aparencia/menus/page";
import AdminSiteUiTextsPage from "@/app/[locale]/admin/site/aparencia/textos/page";

const REPO_ROOT = resolve(import.meta.dirname, "../..");

/**
 * Rotas antigas do Estúdio que viram redirect server-side nas Fases B3 (#122) e F (#126):
 * Configurações → Gerais; Listas → Quiz/Lista; Taxonomia por tipo → `?tab=`; Aparência ›
 * Menus/Textos → `?tab=menu`/`?tab=textos` (Fase F). A antiga Área Gratuita
 * (`/admin/site/area-gratuita`) foi removida de vez na Fase G3 (#127).
 */
const V3_REDIRECTS: ReadonlyArray<
  readonly [string, (props: { params: Promise<{ locale: string }> }) => Promise<unknown>, string]
> = [
  ["/admin/configuracoes", AdminConfiguracoesPage, "/admin/gerais"],
  ["/admin/ensino/listas", AdminTeachingListsPage, "/admin/ensino/quizzes?kind=EXERCISE_LIST"],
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
  ["/admin/site/aparencia/menus", AdminSiteMenusPage, "/admin/site/aparencia?tab=menu"],
  ["/admin/site/aparencia/textos", AdminSiteUiTextsPage, "/admin/site/aparencia?tab=textos"],
];

describe("Estúdio IA v3 — B3/F: redirects server-side para as rotas/abas unificadas", () => {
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

  it("Fase G3 (#127): /admin/site/area-gratuita e o redirect para Materiais saíram do Estúdio", () => {
    expect(existsSync(join(REPO_ROOT, "src/app/[locale]/admin/site/area-gratuita/page.tsx"))).toBe(
      false,
    );
    const shellSource = readFileSync(
      join(REPO_ROOT, "src/components/admin/AdminStudioShell.tsx"),
      "utf8",
    );
    expect(shellSource).not.toContain("area-gratuita");
    expect(shellSource).not.toContain("navFreeArea");
  });
});