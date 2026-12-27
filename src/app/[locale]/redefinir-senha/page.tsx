import { getTranslations, setRequestLocale } from "next-intl/server";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { PasswordResetClient } from "@/components/auth/PasswordResetClient";

export const dynamic = "force-dynamic";

export default async function PasswordResetPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const query = await searchParams;
  const token = query.token ?? null;
  const t = await getTranslations("auth.passwordReset");
  const containerResult = createIdentityContainer();
  const turnstileSiteKey = containerResult.ok
    ? (containerResult.data.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? null)
    : null;

  return (
    <AuthPageShell
      locale={resolvedLocale}
      currentPath="/redefinir-senha"
      eyebrow={t("eyebrow")}
      title={token ? t("confirmTitle") : t("requestTitle")}
      subtitle={token ? t("confirmSubtitle") : t("requestSubtitle")}
    >
      <PasswordResetClient
        locale={resolvedLocale}
        token={token}
        turnstileSiteKey={turnstileSiteKey}
      />
    </AuthPageShell>
  );
}
