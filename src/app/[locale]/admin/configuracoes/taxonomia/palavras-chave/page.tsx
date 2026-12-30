import { redirect } from "next/navigation";

/**
 * `/admin/configuracoes/taxonomia/palavras-chave` → aba "Palavras-chave" da taxonomia (Estúdio v3, Fase B3).
 *
 * @param props `params` com o locale da rota.
 * @returns Nunca retorna — dispara redirect server-side.
 * @throws Sempre lança o redirect do Next.js (`NEXT_REDIRECT`).
 * @example
 * // GET /pt/admin/configuracoes/taxonomia/palavras-chave → 307 ...taxonomia?tab=palavras-chave
 */
export default async function AdminTaxonomyKeywordsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/configuracoes/taxonomia?tab=palavras-chave`);
}
