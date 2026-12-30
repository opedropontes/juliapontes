import { redirect } from "next/navigation";

/**
 * `/admin/configuracoes/taxonomia/categorias` → aba "Categorias" da taxonomia (Estúdio v3, Fase B3).
 *
 * @param props `params` com o locale da rota.
 * @returns Nunca retorna — dispara redirect server-side.
 * @throws Sempre lança o redirect do Next.js (`NEXT_REDIRECT`).
 * @example
 * // GET /pt/admin/configuracoes/taxonomia/categorias → 307 ...taxonomia?tab=categorias
 */
export default async function AdminTaxonomyCategoriesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/configuracoes/taxonomia?tab=categorias`);
}
