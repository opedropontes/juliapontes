import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

function sanitizeNextPath(raw: string | undefined): string | undefined {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return undefined;
  }
  return raw;
}

export default async function RegisterPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string }>;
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
        nextPath={safeNext}
      />
    </AuthPageShell>
  );
}
