import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { createAssessmentsContainer } from "@/infrastructure/bootstrap/assessments.container";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { CoursesSubmissionsClient } from "@/components/admin/courses/CoursesSubmissionsClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/** `/admin/ensino/correcoes` — fila de correções de tarefas e redações (aba "submissions" de `/admin/cursos`). */
export default async function AdminTeachingCorrectionsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "lms:grade_assignments");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fensino%2Fcorrecoes`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/ensino/correcoes"
        eyebrow={tAdmin("eyebrow")}
        title={tAdmin("forbiddenTitle")}
        subtitle={tAdmin("forbiddenBody")}
      >
        <EditorialCallout tone="danger" role="alert">{tAdmin("forbiddenBody")}</EditorialCallout>
      </AuthPageShell>
    );
  }

  const tStudio = await getTranslations("adminStudio");
  const container = createAdminContainer();
  const assessmentsContainer = createAssessmentsContainer();

  const [submissionsRes, essaysRes] = await Promise.all([
    container.ok
      ? container.data.adminService.listSubmissionsQueue(auth.data, resolvedLocale)
      : Promise.resolve({ ok: false as const }),
    assessmentsContainer.ok
      ? assessmentsContainer.data.assessmentsService.listEssayQueue(auth.data)
      : Promise.resolve({ ok: false as const }),
  ]);

  // Falha de qualquer listagem ≠ lista vazia: callout único com retry (issue #42).
  const correctionsData =
    submissionsRes.ok && essaysRes.ok
      ? { submissions: submissionsRes.data, essays: essaysRes.data }
      : null;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="corrections"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navCorrections")}
    >
      {correctionsData ? (
        <CoursesSubmissionsClient
          locale={resolvedLocale}
          initialSubmissions={correctionsData.submissions}
          initialEssays={correctionsData.essays}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
