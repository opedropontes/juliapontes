import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createCatalogBillingContainer } from "@/infrastructure/bootstrap/billing.container";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { AccountPanelClient } from "@/components/auth/AccountPanelClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import type { UserBillingSummary } from "@/domain/catalog/types";
import type { UserContactProfile } from "@/domain/ports/identity-repository.port";
import { toPublicUserProfile } from "@/domain/identity/types";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export default async function AccountPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  if (!actor) {
    redirect(`/${resolvedLocale}/entrar`);
  }

  const t = await getTranslations("auth.account");
  const profile = toPublicUserProfile(actor.user, actor.twoFactorEnabled);

  let contactProfile: UserContactProfile | null = null;
  const identityContainer = createIdentityContainer();
  if (identityContainer.ok) {
    const contactRes = await identityContainer.data.identityService.getContactProfile(actor);
    if (contactRes.ok) contactProfile = contactRes.data;
  }

  let billingSummary: UserBillingSummary = {
    entitlements: [],
    recentOrders: [],
    availableLessonCredits: 0,
  };
  const billingContainer = createCatalogBillingContainer();
  if (billingContainer.ok) {
    try {
      billingSummary = await billingContainer.data.catalogBillingService.getUserAccountBilling(
        actor,
        resolvedLocale,
      );
    } catch {
      // Mantém página da conta funcional
    }
  }

  return (
    <AuthPageShell
      locale={resolvedLocale}
      currentPath="/conta"
      eyebrow={t("eyebrow")}
      title={t("title")}
      subtitle={t("subtitle")}
      maxWidthClass="max-w-[780px]"
    >
      <AccountPanelClient
        locale={resolvedLocale}
        user={profile}
        twoFactorVerified={actor.twoFactorVerifiedAt !== null}
        billingSummary={billingSummary}
        contactProfile={contactProfile}
      />
    </AuthPageShell>
  );
}
