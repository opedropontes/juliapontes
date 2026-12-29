import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AdminAppearanceClient } from "@/components/admin/appearance/AdminAppearanceClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { DEFAULT_UI_THEME } from "@/domain/content/theme";
import { assertPermission } from "@/domain/identity/rbac";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * `/admin/site/aparencia` — aparência configurável do site e do admin (movido de `/admin/aparencia`,
 * item 4 do PO — ADR-0011 §4): paletas (claro/sépia/escuro/admin), fontes, logo e favicon.
 * Exige `content:manage_site_ui` (ADMIN com 2FA); carrega o tema salvo (`site_settings.ui_theme`)
 * e o padrão para o botão "Restaurar padrões".
 */
export default async function AdminSiteAppearancePage({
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
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fsite%2Faparencia`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") {
      redirect(`/${resolvedLocale}/2fa?next=admin`);
    }
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/site/aparencia"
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
        currentSection="appearance"
        actorRole={auth.data.user.role}
        eyebrow={tStudio("overviewEyebrow")}
        title={tStudio("appearance.title")}
        subtitle={tStudio("appearance.subtitle")}
      >
        <ErrorRetryCallout />
      </AdminStudioShell>
    );
  }

  const themeRes = await container.data.adminService.getUiThemeSettings(auth.data);

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="appearance"
      actorRole={auth.data.user.role}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("appearance.title")}
      subtitle={tStudio("appearance.subtitle")}
    >
      {themeRes.ok ? (
        <AdminAppearanceClient initialTheme={themeRes.data} defaultTheme={DEFAULT_UI_THEME} />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
