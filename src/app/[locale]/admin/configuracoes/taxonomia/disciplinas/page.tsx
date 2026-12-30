import { redirect } from "next/navigation";

/**
 * `/admin/configuracoes/taxonomia/disciplinas` → aba "Disciplinas" da taxonomia (Estúdio v3, Fase B3).
 *
 * @param props `params` com o locale da rota.
 * @returns Nunca retorna — dispara redirect server-side.
 * @throws Sempre lança o redirect do Next.js (`NEXT_REDIRECT`).
 * @example
 * // GET /pt/admin/configuracoes/taxonomia/disciplinas → 307 ...taxonomia?tab=disciplinas
 */
export default async function AdminTaxonomyDisciplinesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/configuracoes/taxonomia?tab=disciplinas`);
}
