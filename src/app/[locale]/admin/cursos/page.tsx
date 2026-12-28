import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { createAssessmentsContainer } from "@/infrastructure/bootstrap/assessments.container";
import { createTaxonomyContainer } from "@/infrastructure/bootstrap/taxonomy.container";
import { AdminCoursesClient } from "@/components/admin/AdminCoursesClient";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export default async function AdminCoursesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "lms:moderate_comments");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fcursos`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/cursos"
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
  const isAdmin = auth.data.user.role === "ADMIN";

  const taxContainer = createTaxonomyContainer();
  const assessmentsContainer = createAssessmentsContainer();

  const [
    productsRes,
    commercialRulesRes,
    subsRes,
    commentsRes,
    lessonsRes,
    taxRes,
    materialsRes,
    assessmentsRes,
    essaysRes,
  ] = await Promise.all([
    container.ok && isAdmin ? container.data.adminService.listProductsAndCourses(auth.data) : null,
    container.ok && isAdmin ? container.data.adminService.listCommercialRules(auth.data) : null,
    container.ok && isAdmin
      ? container.data.adminService.listSubmissionsQueue(auth.data, resolvedLocale)
      : null,
    container.ok
      ? container.data.adminService.listCommentsForModeration(auth.data, resolvedLocale)
      : null,
    container.ok && isAdmin
      ? container.data.adminService.listLibraryLessons(auth.data, { page: 1, pageSize: 10 })
      : null,
    taxContainer.ok && isAdmin
      ? taxContainer.data.taxonomyService.getSnapshot(auth.data)
      : null,
    taxContainer.ok && isAdmin
      ? taxContainer.data.taxonomyService.listSupportMaterials(auth.data)
      : null,
    assessmentsContainer.ok && isAdmin
      ? assessmentsContainer.data.assessmentsService.listAssessments(auth.data)
      : null,
    assessmentsContainer.ok && isAdmin
      ? assessmentsContainer.data.assessmentsService.listEssayQueue(auth.data)
      : null,
  ]);

  // Falha de qualquer listagem ≠ lista vazia: callout único com retry (issue #42).
  // Para EDITOR (moderação) só os comentários são carregados — os demais vazios são intencionais.
  const coursesData = (() => {
    if (!isAdmin) {
      return commentsRes?.ok
        ? {
            initialProducts: [],
            initialCommercialRules: [],
            initialSubmissions: [],
            initialComments: commentsRes.data,
            initialTaxonomy: { disciplines: [], categories: [], tags: [] },
            initialMaterials: [],
            initialAssessments: [],
            initialEssays: [],
          }
        : null;
    }
    if (
      !container.ok ||
      !productsRes?.ok ||
      !commercialRulesRes?.ok ||
      !subsRes?.ok ||
      !commentsRes?.ok ||
      !lessonsRes?.ok ||
      !taxRes?.ok ||
      !materialsRes?.ok ||
      !assessmentsRes?.ok ||
      !essaysRes?.ok
    ) {
      return null;
    }
    return {
      initialProducts: productsRes.data,
      initialCommercialRules: commercialRulesRes.data,
      initialSubmissions: subsRes.data,
      initialComments: commentsRes.data,
      initialLessons: lessonsRes.data,
      initialTaxonomy: taxRes.data,
      initialMaterials: materialsRes.data,
      initialAssessments: assessmentsRes.data,
      initialEssays: essaysRes.data,
    };
  })();

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="courses"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={isAdmin ? tStudio("coursesTitle") : tStudio("navModeration")}
      subtitle={tStudio("coursesSubtitle")}
    >
      {coursesData ? (
        <AdminCoursesClient
          locale={resolvedLocale}
          actorRole={auth.data.user.role}
          initialProducts={coursesData.initialProducts}
          initialCommercialRules={coursesData.initialCommercialRules}
          initialSubmissions={coursesData.initialSubmissions}
          initialComments={coursesData.initialComments}
          initialLessons={coursesData.initialLessons}
          initialTaxonomy={coursesData.initialTaxonomy}
          initialMaterials={coursesData.initialMaterials}
          initialAssessments={coursesData.initialAssessments}
          initialEssays={coursesData.initialEssays}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
