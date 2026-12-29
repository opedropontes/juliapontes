import { redirect } from "next/navigation";

/** `/admin/paginas` (legado) → `/admin/site/paginas` (navegação v2). */
export default async function LegacyAdminPagesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/site/paginas`);
}
