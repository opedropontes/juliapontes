import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createIdentityContainer } from "@/application/identity/container";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ erro?: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  if (actor) {
    redirect(`/${resolvedLocale}/conta`);
  }

  const query = await searchParams;
  const t = await getTranslations("auth.login");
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
      currentPath="/entrar"
      eyebrow={t("eyebrow")}
      title={t("title")}
      subtitle={t("subtitle")}
    >
      <LoginForm
        locale={resolvedLocale}
        googleOAuthEnabled={googleOAuthEnabled}
        turnstileSiteKey={turnstileSiteKey}
        initialErrorCode={query.erro}
      />
    </AuthPageShell>
  );
}
