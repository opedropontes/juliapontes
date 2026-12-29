import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { createTaxonomyContainer } from "@/infrastructure/bootstrap/taxonomy.container";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { ContentMaterialsClient } from "@/components/admin/content/ContentMaterialsClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * `/admin/site/area-gratuita` — recursos da área gratuita: materiais de apoio marcados
 * `isFreeArea` e recursos legados (`free_resources`), movidos da aba "free" de `/admin/conteudo`.
 * Exige `content:manage_free_area` (ADMIN com 2FA ou EDITOR).
 */
export default async function AdminSiteFreeAreaPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "content:manage_free_area");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fsite%2Farea-gratuita`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/site/area-gratuita"
        eyebrow={tAdmin("eyebrow")}
        title={tAdmin("forbiddenTitle")}
        subtitle={tAdmin("forbiddenBody")}
      >
        <EditorialCallout tone="danger" role="alert">{tAdmin("forbiddenBody")}</EditorialCallout>
      </AuthPageShell>
    );
  }

  const tStudio = await getTranslations("adminStudio");
  const container = createAdminContainer();
  if (!container.ok) {
    return (
      <AdminStudioShell
        locale={resolvedLocale}
        currentSection="freeArea"
        actorRole={auth.data.user.role}
        eyebrow={tStudio("overviewEyebrow")}
        title={tStudio("navFreeArea")}
      >
        <ErrorRetryCallout />
      </AdminStudioShell>
    );
  }

  const taxContainer = createTaxonomyContainer();
  const [resourcesRes, taxRes, mediaRes, materialsRes] = await Promise.all([
    container.data.adminService.listFreeResources(auth.data),
    taxContainer.ok
      ? taxContainer.data.taxonomyService.getSnapshot(auth.data)
      : Promise.resolve({ ok: false as const }),
    container.data.adminService.listMediaAssets(auth.data),
    taxContainer.ok
      ? taxContainer.data.taxonomyService.listSupportMaterials(auth.data)
      : Promise.resolve({ ok: false as const }),
  ]);

  // Falha de qualquer listagem ≠ lista vazia: callout único com retry (issue #42).
  const freeAreaData =
    resourcesRes.ok && taxRes.ok && mediaRes.ok && materialsRes.ok
      ? {
          resources: resourcesRes.data,
          taxonomy: taxRes.data,
          media: mediaRes.data,
          materials: materialsRes.data.filter((material) => material.isFreeArea),
        }
      : null;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="freeArea"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navFreeArea")}
    >
      {freeAreaData ? (
        <ContentMaterialsClient
          initialMaterials={freeAreaData.materials}
          initialResources={freeAreaData.resources}
          initialTaxonomy={freeAreaData.taxonomy}
          initialMedia={freeAreaData.media}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
