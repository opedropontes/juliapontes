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

/**
 * `/admin/registro-atividades` — histórico paginado de ações administrativas
 * (seção `audit` de `AdminSettingsClient`, grupo Configurações do Estúdio v3).
 * Exige `audit:read_logs` (ADMIN com 2FA).
 *
 * @param props `params` com o locale da rota.
 * @returns Página do Estúdio com a tabela de auditoria (ou callout/redirect).
 * @throws Nunca lança — sem sessão/2FA redireciona; falha de dados vira callout com retry.
 * @example
 * // src/app/[locale]/admin/registro-atividades/page.tsx
 * export default AdminActivityLogPage;
 */
export default async function AdminActivityLogPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "audit:read_logs");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") {
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fregistro-atividades`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/registro-atividades"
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
        currentSection="activityLog"
        actorRole={auth.data.user.role}
        eyebrow={tStudio("overviewEyebrow")}
        title={tStudio("navActivityLog")}
        subtitle={tStudio("activityLogSubtitle")}
      >
        <ErrorRetryCallout />
      </AdminStudioShell>
    );
  }

  const logsRes = await container.data.adminService.listAuditLogs(auth.data, {
    page: 1,
    pageSize: 15,
  });

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="activityLog"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navActivityLog")}
      subtitle={tStudio("activityLogSubtitle")}
    >
      {logsRes.ok ? (
        <AdminSettingsClient
          locale={resolvedLocale}
          initialSection="audit"
          sections={["audit"]}
          initialAuditLogsPage={logsRes.data}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
