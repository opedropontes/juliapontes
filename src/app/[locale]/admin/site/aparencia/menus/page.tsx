import { redirect } from "next/navigation";

/**
 * `/admin/site/aparencia/menus` → aba Menu da Aparência (Estúdio IA v3, Fase F — #126).
 *
 * @param props `params` com o locale da rota.
 * @returns Nunca retorna — dispara redirect server-side.
 * @throws Sempre lança o redirect do Next.js (`NEXT_REDIRECT`).
 * @example
 * // GET /pt/admin/site/aparencia/menus → 307 ...aparencia?tab=menu
 */
export default async function AdminSiteMenusPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/site/aparencia?tab=menu`);
}