import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createIdentityContainer } from "@/application/identity/container";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export default async function RegisterPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  if (actor) {
    redirect(`/${resolvedLocale}/conta`);
  }

  const t = await getTranslations("auth.register");
  const containerResult = createIdentityContainer();
  const googleOAuthEnabled = containerResult.ok
    ? containerResult.data.googleOAuth.isConfigured()
    : false;
  const turnstileSiteKey = containerResult.ok
    ? (containerResult.data.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? null)
    : null;

  return (
    <AuthPageShell
      locale={resolvedLocale}
      currentPath="/cadastro"
      eyebrow={t("eyebrow")}
      title={t("title")}
      subtitle={t("subtitle")}
    >
      <RegisterForm
        locale={resolvedLocale}
        googleOAuthEnabled={googleOAuthEnabled}
        turnstileSiteKey={turnstileSiteKey}
      />
    </AuthPageShell>
  );
}
