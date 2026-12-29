import { redirect } from "next/navigation";

/** `/admin/exercicios` (legado) → `/admin/ensino/perguntas` (navegação v2). */
export default async function LegacyAdminExercisesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/ensino/perguntas`);
}
