import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { PagesStudioClient } from "@/components/admin/pages/PagesStudioClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * `/admin/site/paginas` — CRUD de páginas institucionais (movido de `/admin/paginas`): listagem
 * paginada, criação/edição em drawer com editor rico PT/IT, publicação, exclusão lógica
 * e restauração. Exige `content:manage_pages` (ADMIN com 2FA ou EDITOR).
 */
export default async function AdminSitePagesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "content:manage_pages");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") {
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fsite%2Fpaginas`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") {
      redirect(`/${resolvedLocale}/2fa?next=admin`);
    }
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/site/paginas"
        eyebrow={tAdmin("eyebrow")}
        title={tAdmin("forbiddenTitle")}
        subtitle={tAdmin("forbiddenBody")}
      >
        <EditorialCallout tone="danger" role="alert">
          {tAdmin("forbiddenBody")}
        </EditorialCallout>
      </AuthPageShell>
    );
  }

  const tStudio = await getTranslations("adminStudio");
  const container = createAdminContainer();
  if (!container.ok) {
    return (
      <AdminStudioShell
        locale={resolvedLocale}
        currentSection="pages"
        actorRole={auth.data.user.role}
        eyebrow={tStudio("overviewEyebrow")}
        title={tStudio("pages.title")}
        subtitle={tStudio("pages.subtitle")}
      >
        <ErrorRetryCallout />
      </AdminStudioShell>
    );
  }

  const listRes = await container.data.adminService.listInstitutionalPages(auth.data, {
    page: 1,
    pageSize: 10,
  });

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="pages"
      actorRole={auth.data.user.role}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("pages.title")}
      subtitle={tStudio("pages.subtitle")}
    >
      {listRes.ok ? (
        <PagesStudioClient initialData={listRes.data} />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
