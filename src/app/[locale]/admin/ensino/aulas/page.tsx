import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { createTaxonomyContainer } from "@/infrastructure/bootstrap/taxonomy.container";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { CoursesLessonsPanel } from "@/components/admin/courses/CoursesLessonsPanel";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/** `/admin/ensino/aulas` — biblioteca reutilizável de aulas (aba "lessons" de `/admin/cursos`, item 9 do PO). */
export default async function AdminTeachingLessonsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "lms:manage_lessons");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fensino%2Faulas`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/ensino/aulas"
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
  const isAdmin = auth.data.user.role === "ADMIN";

  const [lessonsRes, productsRes, taxRes] = await Promise.all([
    container.ok
      ? container.data.adminService.listLibraryLessons(auth.data, { page: 1, pageSize: 10 })
      : Promise.resolve({ ok: false as const }),
    container.ok && isAdmin
      ? container.data.adminService.listProductsAndCourses(auth.data)
      : Promise.resolve({ ok: true as const, data: [] }),
    taxContainer.ok
      ? taxContainer.data.taxonomyService.getSnapshot(auth.data)
      : Promise.resolve({ ok: false as const }),
  ]);

  // Falha de qualquer listagem ≠ lista vazia: callout único com retry (issue #42).
  const lessonsData =
    lessonsRes.ok && productsRes.ok && taxRes.ok
      ? { lessons: lessonsRes.data, products: productsRes.data, taxonomy: taxRes.data }
      : null;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="lessons"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navLessons")}
    >
      {lessonsData ? (
        <CoursesLessonsPanel
          initialData={lessonsData.lessons}
          products={lessonsData.products}
          taxonomy={lessonsData.taxonomy}
          locale={resolvedLocale}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
