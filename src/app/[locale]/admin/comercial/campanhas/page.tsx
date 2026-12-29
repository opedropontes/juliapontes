import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { CommercialCampaignsClient } from "@/components/admin/commercial/CommercialCampaignsClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/** `/admin/comercial/campanhas` — campanhas de oferta (aba "campaigns" de `/admin/comercial`). */
export default async function AdminCommercialCampaignsPage({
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
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fcomercial%2Fcampanhas`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/comercial/campanhas"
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

  const [rulesRes, campaignsRes, productsRes] = await Promise.all([
    container.ok
      ? container.data.adminService.listCommercialRules(auth.data)
      : Promise.resolve({ ok: false as const }),
    container.ok
      ? container.data.adminService.listOfferCampaigns(auth.data)
      : Promise.resolve({ ok: false as const }),
    container.ok
      ? container.data.adminService.listProductsAndCourses(auth.data, false)
      : Promise.resolve({ ok: false as const }),
  ]);

  // Falha de qualquer listagem ≠ lista vazia: callout único com retry (issue #42).
  const campaignsData =
    rulesRes.ok && campaignsRes.ok && productsRes.ok
      ? { rules: rulesRes.data, campaigns: campaignsRes.data, products: productsRes.data }
      : null;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="campaigns"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navCampaigns")}
    >
      {campaignsData ? (
        <CommercialCampaignsClient
          locale={resolvedLocale}
          initialRules={campaignsData.rules}
          initialCampaigns={campaignsData.campaigns}
          products={campaignsData.products}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
