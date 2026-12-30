import { redirect } from "next/navigation";

/**
 * `/admin/ensino/listas` → `/admin/ensino/quizzes?kind=EXERCISE_LIST` (página única Quiz/Lista, Fase B3).
 *
 * @param props `params` com o locale da rota.
 * @returns Nunca retorna — dispara redirect server-side.
 * @throws Sempre lança o redirect do Next.js (`NEXT_REDIRECT`).
 * @example
 * // GET /pt/admin/ensino/listas → 307 /pt/admin/ensino/quizzes?kind=EXERCISE_LIST
 */
export default async function AdminTeachingListsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/ensino/quizzes?kind=EXERCISE_LIST`);
}
