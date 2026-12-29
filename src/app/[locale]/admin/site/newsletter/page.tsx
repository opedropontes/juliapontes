import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { EmptyStateCard } from "@/components/admin/ui";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/** `/admin/site/newsletter` — stub "Em construção" da fase 1 (newsletter entra na fase 5). */
export default async function AdminNewsletterPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);
  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "admin:access_studio");
  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fsite%2Fnewsletter`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell locale={resolvedLocale} currentPath="/admin/site/newsletter" eyebrow={tAdmin("eyebrow")} title={tAdmin("forbiddenTitle")} subtitle={tAdmin("forbiddenBody")}>
        <EditorialCallout tone="danger" role="alert">{tAdmin("forbiddenBody")}</EditorialCallout>
      </AuthPageShell>
    );
  }
  const tStudio = await getTranslations("adminStudio");
  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="newsletter"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      title={tStudio("comingSoon.title")}
      subtitle={tStudio("comingSoon.body")}
    >
      <EmptyStateCard icon={<span aria-hidden="true">✦</span>} title={tStudio("comingSoon.title")} description={tStudio("comingSoon.body")} />
    </AdminStudioShell>
  );
}
