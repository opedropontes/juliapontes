import { getTranslations, setRequestLocale } from "next-intl/server";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { VerifyEmailClient } from "@/components/auth/VerifyEmailClient";

export const dynamic = "force-dynamic";

export default async function VerifyEmailPage({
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
  const t = await getTranslations("auth.verifyEmail");

  return (
    <AuthPageShell
      locale={resolvedLocale}
      currentPath="/verificar-email"
      eyebrow={t("eyebrow")}
      title={t("title")}
      subtitle={t("verifying")}
    >
      <VerifyEmailClient token={query.token ?? null} />
    </AuthPageShell>
  );
}
