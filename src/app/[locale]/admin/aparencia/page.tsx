import { redirect } from "next/navigation";

/** `/admin/aparencia` (legado) → `/admin/site/aparencia` (navegação v2). */
export default async function LegacyAdminAppearancePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/site/aparencia`);
}
