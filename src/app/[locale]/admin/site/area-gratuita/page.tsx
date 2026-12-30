import { redirect } from "next/navigation";

/**
 * `/admin/site/area-gratuita` → `/admin/ensino/materiais` (Estúdio v3, Fase B3).
 *
 * @param props `params` com o locale da rota.
 * @returns Nunca retorna — dispara redirect server-side.
 * @throws Sempre lança o redirect do Next.js (`NEXT_REDIRECT`).
 * @example
 * // GET /pt/admin/site/area-gratuita → 307 /pt/admin/ensino/materiais
 */
export default async function AdminSiteFreeAreaPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/ensino/materiais`);
}
