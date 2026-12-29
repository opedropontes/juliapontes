import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { ProductsClient } from "@/components/admin/commercial/products/ProductsClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * `/admin/comercial/produtos` — produtos como casca comercial de entidades vendáveis
 * (Estúdio IA v2, Fase 4 — `juliapontes#111`): lista com entidade vinculada, preço,
 * parcelas, créditos e status + formulário inline. Exige `lms:manage_courses` (ADMIN + 2FA).
 *
 * @param params Locale da rota (`pt` | `it`).
 * @returns Página do Estúdio com produtos, entidades vendáveis e regras pré-carregados.
 * @throws Nunca lança — falhas de permissão redirecionam ou rendem a tela de acesso negado.
 * @example
 * // Rota: /pt/admin/comercial/produtos
 */
export default async function AdminProductsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "lms:manage_courses");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") {
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fcomercial%2Fprodutos`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/comercial/produtos"
        eyebrow={tAdmin("eyebrow")}
        title={tAdmin("forbiddenTitle")}
        subtitle={tAdmin("forbiddenBody")}
      >
        <EditorialCallout tone="danger" role="alert">
          {tAdmin("forbiddenBody")}
        </EditorialCallout>
      </AuthPageShell>
    );
  }

  const tStudio = await getTranslations("adminStudio");
  const container = createAdminContainer();
  const [productsRes, optionsRes, rulesRes] = container.ok
    ? await Promise.all([
        container.data.adminService.listProductsAndCourses(auth.data),
        container.data.adminService.listSellableOptions(auth.data),
        container.data.adminService.listCommercialRules(auth.data),
      ])
    : [null, null, null];

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="products"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("products.title")}
      subtitle={tStudio("products.subtitle")}
    >
      {productsRes?.ok && optionsRes?.ok && rulesRes?.ok ? (
        <ProductsClient
          locale={resolvedLocale}
          initialProducts={productsRes.data}
          sellableOptions={optionsRes.data}
          commercialRules={rulesRes.data}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
