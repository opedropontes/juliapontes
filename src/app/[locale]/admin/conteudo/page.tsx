import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { createTaxonomyContainer } from "@/infrastructure/bootstrap/taxonomy.container";
import { AdminContentClient } from "@/components/admin/AdminContentClient";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export default async function AdminContentPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "content:manage_blog");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fconteudo`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/conteudo"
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
        currentSection="articles"
        actorRole={auth.data.user.role}
        eyebrow={tStudio("overviewEyebrow")}
        title={tStudio("contentTitle")}
      >
        <ErrorRetryCallout />
      </AdminStudioShell>
    );
  }

  const taxContainer = createTaxonomyContainer();
  const [postsRes, resRes, mediaRes, taxRes, materialsRes] = await Promise.all([
    container.data.adminService.listBlogPosts(auth.data),
    container.data.adminService.listFreeResources(auth.data),
    container.data.adminService.listMediaAssets(auth.data),
    taxContainer.ok
      ? taxContainer.data.taxonomyService.getSnapshot(auth.data)
      : Promise.resolve({ ok: false as const }),
    taxContainer.ok
      ? taxContainer.data.taxonomyService.listSupportMaterials(auth.data)
      : Promise.resolve({ ok: false as const }),
  ]);

  // Falha de qualquer listagem ≠ lista vazia: callout único com retry (issue #42).
  const contentData =
    postsRes.ok && resRes.ok && mediaRes.ok && taxRes.ok && materialsRes.ok
      ? {
          posts: postsRes.data,
          resources: resRes.data,
          media: mediaRes.data,
          taxonomy: taxRes.data,
          materials: materialsRes.data,
        }
      : null;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="articles"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("contentTitle")}
      subtitle={tStudio("contentSubtitle")}
    >
      {contentData ? (
        <AdminContentClient
          initialPosts={contentData.posts}
          initialResources={contentData.resources}
          initialMedia={contentData.media}
          initialTaxonomy={contentData.taxonomy}
          initialMaterials={contentData.materials}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
