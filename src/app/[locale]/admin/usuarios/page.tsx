import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminTeamClient } from "@/components/admin/team/AdminTeamClient";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * `/admin/usuarios` — gestão dos usuários internos do Estúdio (ADMIN/EDITOR): listar, convidar,
 * alterar papel e desativar/reativar (item 5 do PO). Exige `users:manage_team` (ADMIN com 2FA).
 */
export default async function AdminTeamPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "users:manage_team");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fusuarios`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/usuarios"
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
        currentSection="adminUsers"
        actorRole={auth.data.user.role}
        eyebrow={tStudio("overviewEyebrow")}
        title={tStudio("team.title")}
      >
        <ErrorRetryCallout />
      </AdminStudioShell>
    );
  }

  const listRes = await container.data.adminService.listAdminUsers(auth.data, {
    page: 1,
    pageSize: 20,
  });

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="adminUsers"
      actorRole={auth.data.user.role}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("team.title")}
    >
      {listRes.ok ? (
        <AdminTeamClient
          initialData={listRes.data}
          actorUserId={auth.data.user.id}
          locale={resolvedLocale}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
