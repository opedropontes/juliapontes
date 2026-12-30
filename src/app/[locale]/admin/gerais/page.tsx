import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * `/admin/gerais` — configurações gerais do Estúdio (grupo Configurações do Estúdio v3).
 * Página mínima da Fase B3: só título/subtítulo + shell; o campo "Prazo de correção"
 * (dias após a submissão) entra na Fase D (D1).
 *
 * @param props `params` com o locale da rota.
 * @returns Página do Estúdio com o placeholder de "Gerais" (ou redirect de sessão).
 * @throws Nunca lança — sem sessão/2FA redireciona.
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
  const auth = assertPermission(actor, "admin:access_studio");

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

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="generalSettings"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navGeneralSettings")}
      subtitle={tStudio("generalSettingsSubtitle")}
    >
      {/* TODO Fase D: painel "Gerais" com o campo "Prazo de correção" (dias após a submissão). */}
      <section
        aria-label={tStudio("navGeneralSettings")}
        className="jp-bento-card p-5 sm:p-7"
      >
        <p className="text-body text-[var(--admin-text-muted)]">{tStudio("comingSoon.body")}</p>
      </section>
    </AdminStudioShell>
  );
}
