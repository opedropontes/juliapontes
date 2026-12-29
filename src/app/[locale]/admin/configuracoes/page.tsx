import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { AdminSettingsClient } from "@/components/admin/AdminSettingsClient";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage({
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
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fconfiguracoes`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/configuracoes"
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
        currentSection="settingsGeneral"
        actorRole={auth.data.user.role}
        eyebrow={tStudio("overviewEyebrow")}
        title={tStudio("settingsTitle")}
      >
        <ErrorRetryCallout />
      </AdminStudioShell>
    );
  }

  const [settingsRes, logsRes, mediaKeysRes] = await Promise.all([
    container.data.adminService.getSiteSettings(auth.data),
    container.data.adminService.listAuditLogs(auth.data, { page: 1, pageSize: 15 }),
    container.data.adminService.listMediaProviderStatuses(auth.data),
  ]);

  // Falha de qualquer chamada ≠ estado vazio: callout único com retry (issue #42).
  const settingsData =
    settingsRes.ok && logsRes.ok && mediaKeysRes.ok
      ? {
          settings: settingsRes.data,
          auditLogs: logsRes.data,
          mediaProviders: mediaKeysRes.data,
        }
      : null;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="settingsGeneral"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("settingsTitle")}
      subtitle={tStudio("settingsSubtitle")}
    >
      {settingsData ? (
        <AdminSettingsClient
          locale={resolvedLocale}
          initialSettings={settingsData.settings}
          initialAuditLogsPage={settingsData.auditLogs}
          initialMediaProviders={settingsData.mediaProviders}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
