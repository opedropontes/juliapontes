import { redirect } from "next/navigation";

/** `/admin/conteudo` (legado) → `/admin/site/artigos` (navegação v2). */
export default async function LegacyAdminContentPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/site/artigos`);
}
