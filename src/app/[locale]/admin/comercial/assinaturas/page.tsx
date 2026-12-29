import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { CommercialSubscriptionsPanel } from "@/components/admin/commercial/CommercialSubscriptionsPanel";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/** `/admin/comercial/assinaturas` — assinaturas (aba "subscriptions" de `/admin/comercial`). */
export default async function AdminCommercialSubscriptionsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "billing:manage_finance_settings");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fcomercial%2Fassinaturas`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/comercial/assinaturas"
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
  const subscriptionsRes = container.ok
    ? await container.data.adminService.listSubscriptions(auth.data, { page: 1, pageSize: 20 })
    : null;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="subscriptions"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navSubscriptions")}
    >
      {subscriptionsRes && subscriptionsRes.ok ? (
        <CommercialSubscriptionsPanel locale={resolvedLocale} initialPage={subscriptionsRes.data} />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
