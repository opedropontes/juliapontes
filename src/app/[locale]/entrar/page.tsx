import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

function sanitizeNextPath(raw: string | undefined): string | undefined {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return undefined;
  }
  return raw;
}

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ erro?: string; next?: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const query = await searchParams;
  const safeNext = sanitizeNextPath(query.next);

  const { actor } = await getServerSessionActor();
  if (actor) {
    redirect(safeNext ? `/${resolvedLocale}${safeNext}` : `/${resolvedLocale}/conta`);
  }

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
        nextPath={safeNext}
      />
    </AuthPageShell>
  );
}
