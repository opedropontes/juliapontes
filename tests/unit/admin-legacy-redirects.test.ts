import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

import AdminAgendaPage from "@/app/[locale]/admin/agenda/page";
import AdminAppearancePage from "@/app/[locale]/admin/aparencia/page";
import AdminClientsPage from "@/app/[locale]/admin/clientes/page";
import AdminCommercialPage from "@/app/[locale]/admin/comercial/page";
import AdminContentPage from "@/app/[locale]/admin/conteudo/page";
import AdminCoursesPage from "@/app/[locale]/admin/cursos/page";
import AdminExercisesPage from "@/app/[locale]/admin/exercicios/page";
import AdminPagesPage from "@/app/[locale]/admin/paginas/page";
import AdminTextsPage from "@/app/[locale]/admin/textos/page";

const LEGACY_REDIRECTS: ReadonlyArray<
  readonly [string, (props: { params: Promise<{ locale: string }> }) => Promise<unknown>, string]
> = [
  ["/admin/conteudo", AdminContentPage, "/admin/site/artigos"],
  ["/admin/cursos", AdminCoursesPage, "/admin/ensino/cursos"],
  ["/admin/exercicios", AdminExercisesPage, "/admin/ensino/perguntas"],
  ["/admin/agenda", AdminAgendaPage, "/admin/ensino/aulas-101"],
  ["/admin/comercial", AdminCommercialPage, "/admin/comercial/condicoes"],
  ["/admin/paginas", AdminPagesPage, "/admin/site/paginas"],
  ["/admin/textos", AdminTextsPage, "/admin/site/aparencia/menus"],
  ["/admin/aparencia", AdminAppearancePage, "/admin/site/aparencia"],
  ["/admin/clientes", AdminClientsPage, "/admin/comercial/clientes"],
];

describe("Rotas legadas do Estúdio — redirect server-side para as rotas canônicas (navegação v2)", () => {
  for (const [legacy, page, target] of LEGACY_REDIRECTS) {
    it(`${legacy} redireciona para ${target} preservando o locale`, async () => {
      await expect(page({ params: Promise.resolve({ locale: "it" }) })).rejects.toThrow(
        `NEXT_REDIRECT:/it${target}`,
      );
      await expect(page({ params: Promise.resolve({ locale: "pt" }) })).rejects.toThrow(
        `NEXT_REDIRECT:/pt${target}`,
      );
    });
  }
});
