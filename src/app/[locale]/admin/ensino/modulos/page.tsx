import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { ModulesPanel } from "@/components/admin/teaching/ModulesPanel";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { createTeachingContainer } from "@/infrastructure/bootstrap/teaching.container";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * `/admin/ensino/modulos` — painel real de Módulos (Estúdio IA v2, Fase 6b — `juliapontes#117`):
 * carrega no servidor os módulos reutilizáveis (`ModulesService.list`) e os catálogos de aulas e
 * cursos (`listSellableOptions`) e entrega ao `ModulesPanel`. Exige `lms:manage_curriculum`
 * (ADMIN com 2FA).
 *
 * @param props `params` com o locale da rota (`pt` | `it`).
 * @returns Shell do Estúdio com o painel (ou `ErrorRetryCallout` quando a listagem falha).
 * @throws Nunca lança — RBAC vira redirect/tela de proibido; falha de listagem vira callout.
 * @example
 * // GET /pt/admin/ensino/modulos
 */
export default async function AdminModulesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "lms:manage_curriculum");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") {
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fensino%2Fmodulos`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") {
      redirect(`/${resolvedLocale}/2fa?next=admin`);
    }
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/ensino/modulos"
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
  const teachingContainer = createTeachingContainer();
  const adminContainer = createAdminContainer();

  const [modulesRes, optionsRes] =
    teachingContainer.ok && adminContainer.ok
      ? await Promise.all([
          teachingContainer.data.modulesService.list(auth.data),
          adminContainer.data.adminService.listSellableOptions(auth.data),
        ])
      : [null, null];

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="modules"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navModules")}
      subtitle={tStudio("modules.subtitle")}
    >
      {modulesRes?.ok && optionsRes?.ok ? (
        <ModulesPanel
          initialModules={modulesRes.data}
          lessons={optionsRes.data.lessons}
          courses={optionsRes.data.courses}
          locale={resolvedLocale}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
