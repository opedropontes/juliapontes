import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAssessmentsContainer } from "@/infrastructure/bootstrap/assessments.container";
import { createTaxonomyContainer } from "@/infrastructure/bootstrap/taxonomy.container";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { ExercisesListsClient } from "@/components/admin/exercises/ExercisesListsClient";
import { resolveAssessmentKind } from "@/components/admin/exercises/assessment-kind";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * `/admin/ensino/quizzes` — página única de avaliações: `?kind=EXERCISE_LIST` exibe as Listas de
 * Exercício (título "Listas de Exercício"); ausência ou qualquer outro valor mantém os Quizzes
 * (`QUIZ`). O toggle Quiz | Listas de Exercício vive no `ExercisesListsClient` (Fase E8).
 */
export default async function AdminTeachingQuizzesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ kind?: string | string[] }>;
}) {
  const { locale } = await params;
  const { kind: rawKind } = await searchParams;
  const fixedKind = resolveAssessmentKind(rawKind);
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "content:manage_blog");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fensino%2Fquizzes`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/ensino/quizzes"
        eyebrow={tAdmin("eyebrow")}
        title={tAdmin("forbiddenTitle")}
        subtitle={tAdmin("forbiddenBody")}
      >
        <EditorialCallout tone="danger" role="alert">{tAdmin("forbiddenBody")}</EditorialCallout>
      </AuthPageShell>
    );
  }

  const tStudio = await getTranslations("adminStudio");
  const assessmentsContainer = createAssessmentsContainer();
  const taxContainer = createTaxonomyContainer();

  const [questionsRes, assessmentsRes, taxRes] = await Promise.all([
    assessmentsContainer.ok
      ? assessmentsContainer.data.assessmentsService.listQuestions(auth.data)
      : Promise.resolve({ ok: false as const }),
    assessmentsContainer.ok
      ? assessmentsContainer.data.assessmentsService.listAssessments(auth.data)
      : Promise.resolve({ ok: false as const }),
    taxContainer.ok
      ? taxContainer.data.taxonomyService.getSnapshot(auth.data)
      : Promise.resolve({ ok: false as const }),
  ]);

  // Falha de qualquer listagem ≠ lista vazia: callout único com retry (issue #42).
  const quizzesData =
    questionsRes.ok && assessmentsRes.ok && taxRes.ok
      ? {
          questions: questionsRes.data,
          assessments: assessmentsRes.data,
          taxonomy: taxRes.data,
        }
      : null;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="assessments"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio(fixedKind === "EXERCISE_LIST" ? "navExerciseLists" : "navQuizzes")}
      subtitle={tStudio("exercises.subtitle")}
    >
      {quizzesData ? (
        <ExercisesListsClient
          initialQuestions={quizzesData.questions}
          initialAssessments={quizzesData.assessments}
          initialTaxonomy={quizzesData.taxonomy}
          fixedKind={fixedKind}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
