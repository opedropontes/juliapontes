import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/application/admin/container";
import { AdminCommercialClient } from "@/components/admin/AdminCommercialClient";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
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

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="commercial"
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
          initialStudents={overviewRes.data.students}
          initialOrders={overviewRes.data.orders}
          initialContacts={overviewRes.data.contacts}
          products={overviewRes.data.products}
        />
      ) : (
        <EditorialCallout tone="danger" role="alert">
          Erro ao carregar painel comercial.
        </EditorialCallout>
      )}
    </AdminStudioShell>
  );
}
