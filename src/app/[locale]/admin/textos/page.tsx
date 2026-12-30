import { redirect } from "next/navigation";

/** `/admin/textos` (legado) → aba Menu da Aparência (`?tab=menu` — Fase F, #126). */
export default async function LegacyAdminTextsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/site/aparencia?tab=menu`);
}