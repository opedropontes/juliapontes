import { redirect } from "next/navigation";

/** `/admin/comercial` (legado) → `/admin/comercial/condicoes` (navegação v2). */
export default async function LegacyAdminCommercialPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/comercial/condicoes`);
}
