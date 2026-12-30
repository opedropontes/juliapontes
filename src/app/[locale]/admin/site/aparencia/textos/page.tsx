import { redirect } from "next/navigation";

/**
 * `/admin/site/aparencia/textos` → aba "Textos" de `/admin/site/aparencia` (Estúdio v3, Fase B3).
 *
 * @param props `params` com o locale da rota.
 * @returns Nunca retorna — dispara redirect server-side.
 * @throws Sempre lança o redirect do Next.js (`NEXT_REDIRECT`).
 * @example
 * // GET /pt/admin/site/aparencia/textos → 307 /pt/admin/site/aparencia?tab=textos
 */
export default async function AdminSiteAppearanceTextsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/site/aparencia?tab=textos`);
}
