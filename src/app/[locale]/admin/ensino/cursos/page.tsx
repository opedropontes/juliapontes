import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { createAssessmentsContainer } from "@/infrastructure/bootstrap/assessments.container";
import { createTaxonomyContainer } from "@/infrastructure/bootstrap/taxonomy.container";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { CoursesCatalogClient } from "@/components/admin/courses/CoursesCatalogClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/** `/admin/ensino/cursos` — catálogo de cursos/produtos e construtor de currículo (aba "courses" de `/admin/cursos`). */
export default async function AdminTeachingCoursesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "lms:manage_courses");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fensino%2Fcursos`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/ensino/cursos"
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
  const taxContainer = createTaxonomyContainer();
  const assessmentsContainer = createAssessmentsContainer();

  const [productsRes, rulesRes, taxRes, materialsRes, assessmentsRes] = await Promise.all([
    container.ok
      ? container.data.adminService.listProductsAndCourses(auth.data)
      : Promise.resolve({ ok: false as const }),
    container.ok
      ? container.data.adminService.listCommercialRules(auth.data)
      : Promise.resolve({ ok: false as const }),
    taxContainer.ok
      ? taxContainer.data.taxonomyService.getSnapshot(auth.data)
      : Promise.resolve({ ok: false as const }),
    taxContainer.ok
      ? taxContainer.data.taxonomyService.listSupportMaterials(auth.data)
      : Promise.resolve({ ok: false as const }),
    assessmentsContainer.ok
      ? assessmentsContainer.data.assessmentsService.listAssessments(auth.data)
      : Promise.resolve({ ok: false as const }),
  ]);

  // Falha de qualquer listagem ≠ lista vazia: callout único com retry (issue #42).
  const coursesData =
    productsRes.ok && rulesRes.ok && taxRes.ok && materialsRes.ok && assessmentsRes.ok
      ? {
          products: productsRes.data,
          rules: rulesRes.data,
          taxonomy: taxRes.data,
          materials: materialsRes.data,
          assessments: assessmentsRes.data,
        }
      : null;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="courses"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navCourses")}
      subtitle={tStudio("coursesSubtitle")}
    >
      {coursesData ? (
        <CoursesCatalogClient
          locale={resolvedLocale}
          initialProducts={coursesData.products}
          initialCommercialRules={coursesData.rules}
          initialTaxonomy={coursesData.taxonomy}
          initialMaterials={coursesData.materials}
          initialAssessments={coursesData.assessments}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
