import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { AdminCommercialClient } from "@/components/admin/AdminCommercialClient";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export default async function AdminCommercialPage({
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
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fcomercial`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/comercial"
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
  const overviewRes = container.ok
    ? await container.data.adminService.getCommercialOverview(auth.data, resolvedLocale)
    : null;
  const subscriptionsRes = container.ok
    ? await container.data.adminService.listSubscriptions(auth.data, { page: 1, pageSize: 20 })
    : null;
  const initialSubscriptionsPage =
    subscriptionsRes && subscriptionsRes.ok
      ? subscriptionsRes.data
      : { items: [], total: 0, page: 1, pageSize: 20 };

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="commercialRules"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("commercialTitle")}
      subtitle={tStudio("commercialSubtitle")}
    >
      {overviewRes && overviewRes.ok ? (
        <AdminCommercialClient
          locale={resolvedLocale}
          initialCommercialRules={overviewRes.data.commercialRules}
          initialCampaigns={overviewRes.data.offerCampaigns}
          initialCoupons={overviewRes.data.coupons}
          initialStudentsPage={overviewRes.data.students}
          initialOrdersPage={overviewRes.data.orders}
          initialContactsPage={overviewRes.data.contacts}
          initialSubscriptionsPage={initialSubscriptionsPage}
          products={overviewRes.data.products}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
