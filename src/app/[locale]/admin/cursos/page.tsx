import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/application/admin/container";
import { createAssessmentsContainer } from "@/application/assessments/container";
import { createTaxonomyContainer } from "@/application/taxonomy/container";
import { AdminCoursesClient } from "@/components/admin/AdminCoursesClient";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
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
      <AdminCoursesClient
        locale={resolvedLocale}
        actorRole={auth.data.user.role}
        initialProducts={productsRes && productsRes.ok ? productsRes.data : []}
        initialCommercialRules={
          commercialRulesRes && commercialRulesRes.ok ? commercialRulesRes.data : []
        }
        initialSubmissions={subsRes && subsRes.ok ? subsRes.data : []}
        initialComments={commentsRes && commentsRes.ok ? commentsRes.data : []}
        initialTaxonomy={
          taxRes && taxRes.ok ? taxRes.data : { disciplines: [], categories: [], tags: [] }
        }
        initialMaterials={materialsRes && materialsRes.ok ? materialsRes.data : []}
        initialAssessments={assessmentsRes && assessmentsRes.ok ? assessmentsRes.data : []}
        initialEssays={essaysRes && essaysRes.ok ? essaysRes.data : []}
      />
    </AdminStudioShell>
  );
}
