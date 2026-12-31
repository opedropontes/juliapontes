import { Video } from "lucide-react";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { EmptyStateCard } from "@/components/admin/ui";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/** `/admin/ensino/aulas-ao-vivo` — stub "Em construção" da fase 1 (entidade `live_classes` entra na fase 7). */
export default async function AdminLiveClassesPage({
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
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fensino%2Faulas-ao-vivo`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell locale={resolvedLocale} currentPath="/admin/ensino/aulas-ao-vivo" eyebrow={tAdmin("eyebrow")} title={tAdmin("forbiddenTitle")} subtitle={tAdmin("forbiddenBody")}>
        <EditorialCallout tone="danger" role="alert">{tAdmin("forbiddenBody")}</EditorialCallout>
      </AuthPageShell>
    );
  }
  const tStudio = await getTranslations("adminStudio");
  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="liveClasses"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      title={tStudio("navLiveClasses")}
    >
      <EmptyStateCard
        icon={<Video className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
        title={tStudio("comingSoon.title")}
        description={tStudio("comingSoon.body")}
      />
    </AdminStudioShell>
  );
}
