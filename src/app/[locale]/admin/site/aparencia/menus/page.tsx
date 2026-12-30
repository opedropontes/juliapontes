import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { SiteMenusClient } from "@/components/admin/site/SiteMenusClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * `/admin/site/aparencia/menus` — itens de menu do cabeçalho e do rodapé (`navigation_items`),
 * separados de `/admin/textos`. Exige `content:manage_site_ui` (ADMIN com 2FA).
 *
 * TODO Fase F: redirecionar para `/admin/site/aparencia?tab=menus` quando a Aparência tiver abas.
 */
export default async function AdminSiteMenusPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "content:manage_site_ui");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") {
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fsite%2Faparencia%2Fmenus`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") {
      redirect(`/${resolvedLocale}/2fa?next=admin`);
    }
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/site/aparencia/menus"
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
        currentSection="menus"
        actorRole={auth.data.user.role}
        eyebrow={tStudio("overviewEyebrow")}
        title={tStudio("navMenus")}
        subtitle={tStudio("texts.subtitle")}
      >
        <ErrorRetryCallout />
      </AdminStudioShell>
    );
  }

  const navRes = await container.data.adminService.listNavigationItems(auth.data);

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="menus"
      actorRole={auth.data.user.role}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navMenus")}
      subtitle={tStudio("texts.subtitle")}
    >
      {navRes.ok ? (
        <SiteMenusClient initialNavItems={navRes.data} />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
