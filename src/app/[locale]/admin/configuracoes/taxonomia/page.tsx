import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createTaxonomyContainer } from "@/infrastructure/bootstrap/taxonomy.container";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { TaxonomyTabsClient } from "@/components/admin/content/TaxonomyTabsClient";
import { resolveTaxonomyTab } from "@/components/admin/content/taxonomy-tabs";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * `/admin/configuracoes/taxonomia` — taxonomia compartilhada em página única com abas
 * (Disciplinas | Categorias | Palavras-chave): lê `?tab=` (`disciplinas` padrão | `categorias` |
 * `palavras-chave`) e entrega o snapshot ao `TaxonomyTabsClient`. As subrotas antigas
 * (`.../{disciplinas,categorias,palavras-chave}`) redirecionam para `?tab=<slug>` (Fase B3).
 *
 * @param props `params` com o locale da rota e `searchParams` com a aba (`tab`).
 * @returns Layout do Estúdio com o seletor de abas da Taxonomia.
 * @throws Redirect (UNAUTHORIZED → login; TWO_FACTOR_REQUIRED → 2FA) e `NEXT_REDIRECT` do Next.js.
 * @example
 * // GET /pt/admin/configuracoes/taxonomia?tab=categorias → aba Categorias ativa
 */
export default async function AdminTaxonomyPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { locale } = await params;
  const { tab: rawTab } = await searchParams;
  const initialTab = resolveTaxonomyTab(rawTab);
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "content:manage_taxonomy");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fconfiguracoes%2Ftaxonomia`);
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/configuracoes/taxonomia"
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
      currentSection="taxonomy"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navTaxonomy")}
    >
      {snapshotRes && snapshotRes.ok ? (
        <TaxonomyTabsClient initialTaxonomy={snapshotRes.data} initialTab={initialTab} />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
