import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { GeneralSettingsPanel } from "@/components/admin/settings/GeneralSettingsPanel";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * `/admin/gerais` — configurações gerais do Estúdio (Configurações › Gerais): carrega o
 * setting "Gerais" (`getGeneralSettings`) no server component e renderiza
 * `GeneralSettingsPanel` com o prazo de correção (dias após a submissão).
 * Exige `settings:manage_site` (ADMIN com 2FA).
 *
 * @param props `params` com o locale da rota.
 * @returns Página do Estúdio com o painel "Gerais" (ou callout/redirect).
 * @throws Nunca lança — sem sessão/2FA redireciona; falha de dados vira callout com retry.
 * @example
 * // src/app/[locale]/admin/gerais/page.tsx
 * export default AdminGeneralSettingsPage;
 */
export default async function AdminGeneralSettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "settings:manage_site");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") {
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fgerais`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/gerais"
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
  if (!container.ok) {
    return (
      <AdminStudioShell
        locale={resolvedLocale}
        currentSection="generalSettings"
        actorRole={auth.data.user.role}
        actorName={auth.data.user.name}
        actorEmail={auth.data.user.email}
        eyebrow={tStudio("overviewEyebrow")}
        title={tStudio("settingsGeneral.title")}
        subtitle={tStudio("settingsGeneral.subtitle")}
      >
        <ErrorRetryCallout />
      </AdminStudioShell>
    );
  }

  const generalRes = await container.data.adminService.getGeneralSettings(auth.data);

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="generalSettings"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("settingsGeneral.title")}
      subtitle={tStudio("settingsGeneral.subtitle")}
    >
      {generalRes.ok ? (
        <GeneralSettingsPanel initialDays={generalRes.data.correctionDeadlineDays} />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
