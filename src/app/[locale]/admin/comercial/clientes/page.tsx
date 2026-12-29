import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { ClientsStudioClient } from "@/components/admin/clients/ClientsStudioClient";
import type { AdminClientProductOption } from "@/components/admin/clients/types";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * `/admin/comercial/clientes` — menu Clientes (movido de `/admin/clientes`): alunos com acesso
 * ativo e usuários gratuitos, criação manual com convite por e-mail e drawer de detalhe para
 * liberar/revogar a Área do Aluno (item 6 do PO). Exige `clients:manage`.
 */
export default async function AdminCommercialClientsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "clients:manage");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fcomercial%2Fclientes`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/comercial/clientes"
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
        currentSection="clients"
        actorRole={auth.data.user.role}
        eyebrow={tStudio("overviewEyebrow")}
        title={tStudio("clients.title")}
      >
        <ErrorRetryCallout />
      </AdminStudioShell>
    );
  }

  const [listRes, productsRes] = await Promise.all([
    container.data.adminService.listClients(auth.data, { page: 1, pageSize: 20 }),
    container.data.adminService.listProductsAndCourses(auth.data, false),
  ]);

  const products: AdminClientProductOption[] = productsRes.ok
    ? productsRes.data.map((product) => ({
        id: product.id,
        title: resolvedLocale === "it" ? product.titleIt : product.titlePt,
        cohorts: product.cohorts.map((cohort) => ({ id: cohort.id, name: cohort.name })),
      }))
    : [];

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="clients"
      actorRole={auth.data.user.role}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("clients.title")}
    >
      {listRes.ok ? (
        <ClientsStudioClient
          initialData={listRes.data}
          locale={resolvedLocale}
          products={products}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
