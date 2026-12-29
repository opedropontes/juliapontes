import { redirect } from "next/navigation";

/** `/admin/agenda` (legado) → `/admin/ensino/aulas-101` (navegação v2). */
export default async function LegacyAdminSchedulePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/ensino/aulas-101`);
}
