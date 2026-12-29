import { redirect } from "next/navigation";

/** `/admin/cursos` (legado) → `/admin/ensino/cursos` (navegação v2). */
export default async function LegacyAdminCoursesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/ensino/cursos`);
}
