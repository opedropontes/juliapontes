import { redirect } from "next/navigation";

/** `/admin/textos` (legado) → `/admin/site/aparencia/menus` (navegação v2). */
export default async function LegacyAdminTextsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/site/aparencia/menus`);
}
