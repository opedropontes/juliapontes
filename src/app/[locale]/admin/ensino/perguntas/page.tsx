import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAssessmentsContainer } from "@/infrastructure/bootstrap/assessments.container";
import { createTaxonomyContainer } from "@/infrastructure/bootstrap/taxonomy.container";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { ExercisesBankClient } from "@/components/admin/exercises/ExercisesBankClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/** `/admin/ensino/perguntas` — banco de perguntas (aba "bank" de `/admin/exercicios`, `question_bank_items`). */
export default async function AdminTeachingQuestionsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "content:manage_blog");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fensino%2Fperguntas`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/ensino/perguntas"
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

  const [questionsRes, taxRes] = await Promise.all([
    assessmentsContainer.ok
      ? assessmentsContainer.data.assessmentsService.listQuestions(auth.data)
      : Promise.resolve({ ok: false as const }),
    taxContainer.ok
      ? taxContainer.data.taxonomyService.getSnapshot(auth.data)
      : Promise.resolve({ ok: false as const }),
  ]);

  // Falha de qualquer listagem ≠ lista vazia: callout único com retry (issue #42).
  const questionsData =
    questionsRes.ok && taxRes.ok
      ? { questions: questionsRes.data, taxonomy: taxRes.data }
      : null;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="questions"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navQuestions")}
      subtitle={tStudio("exercises.subtitle")}
    >
      {questionsData ? (
        <ExercisesBankClient
          initialQuestions={questionsData.questions}
          initialTaxonomy={questionsData.taxonomy}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
