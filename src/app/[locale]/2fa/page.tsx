import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { TwoFactorClient } from "@/components/auth/TwoFactorClient";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export default async function TwoFactorPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  if (!actor) {
    redirect(`/${resolvedLocale}/entrar`);
  }

  const query = await searchParams;
  const t = await getTranslations("auth.twoFactor");
  const nextDestination =
    query.next === "admin" || actor.user.role === "ADMIN" ? "admin" : "conta";

  return (
    <AuthPageShell
      locale={resolvedLocale}
      currentPath="/2fa"
      eyebrow={t("eyebrow")}
      title={t("title")}
      subtitle={t("subtitle")}
    >
      <TwoFactorClient
        isAdmin={actor.user.role === "ADMIN"}
        twoFactorEnabled={actor.twoFactorEnabled}
        twoFactorVerified={actor.twoFactorVerifiedAt !== null}
        nextDestination={nextDestination}
      />
    </AuthPageShell>
  );
}
