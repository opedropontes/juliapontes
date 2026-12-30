import { redirect } from "next/navigation";

/**
 * `/admin/site/aparencia/textos` → aba Textos da Aparência (Estúdio IA v3, Fase F — #126).
 *
 * @param props `params` com o locale da rota.
 * @returns Nunca retorna — dispara redirect server-side.
 * @throws Sempre lança o redirect do Next.js (`NEXT_REDIRECT`).
 * @example
 * // GET /pt/admin/site/aparencia/textos → 307 ...aparencia?tab=textos
 */
export default async function AdminSiteUiTextsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/site/aparencia?tab=textos`);
}