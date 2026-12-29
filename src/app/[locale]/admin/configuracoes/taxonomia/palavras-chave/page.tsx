import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createTaxonomyContainer } from "@/infrastructure/bootstrap/taxonomy.container";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { TaxonomyClient } from "@/components/admin/content/TaxonomyClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/** `/admin/configuracoes/taxonomia/palavras-chave` — palavras-chave (tags) da taxonomia compartilhada. */
export default async function AdminTaxonomyKeywordsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "content:manage_taxonomy");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fconfiguracoes%2Ftaxonomia%2Fpalavras-chave`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/configuracoes/taxonomia/palavras-chave"
        eyebrow={tAdmin("eyebrow")}
        title={tAdmin("forbiddenTitle")}
        subtitle={tAdmin("forbiddenBody")}
      >
        <EditorialCallout tone="danger" role="alert">{tAdmin("forbiddenBody")}</EditorialCallout>
      </AuthPageShell>
    );
  }

  const tStudio = await getTranslations("adminStudio");
  const taxContainer = createTaxonomyContainer();
  const snapshotRes = taxContainer.ok
    ? await taxContainer.data.taxonomyService.getSnapshot(auth.data)
    : null;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="keywords"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navKeywords")}
      subtitle={tStudio("taxonomy.tagsSubtitle")}
    >
      {snapshotRes && snapshotRes.ok ? (
        <TaxonomyClient initialTaxonomy={snapshotRes.data} section="keywords" />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
