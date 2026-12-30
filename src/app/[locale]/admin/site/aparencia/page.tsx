import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AppearanceTabsClient } from "@/components/admin/appearance/AppearanceTabsClient";
import { resolveAppearanceTab } from "@/components/admin/appearance/appearance-tabs";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { DEFAULT_UI_THEME } from "@/domain/content/theme";
import { assertPermission } from "@/domain/identity/rbac";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

const DEFAULT_NAMESPACE = "nav";

/**
 * `/admin/site/aparencia` — Aparência em abas (Fase F — #126): lê `?tab=`
 * (`preview` padrão | `cores` | `fontes` | `marca` | `menu` | `textos`) e entrega tema,
 * itens de menu e textos da UI ao `AppearanceTabsClient`. As rotas antigas
 * (`.../menus`, `.../textos`) redirecionam para `?tab=menu`/`?tab=textos`. Exige
 * `content:manage_site_ui` (ADMIN com 2FA).
 *
 * @param props `params` com o locale da rota e `searchParams` com a aba (`tab`).
 * @returns Layout do Estúdio com o seletor de abas da Aparência.
 * @throws Redirect (UNAUTHORIZED → login; TWO_FACTOR_REQUIRED → 2FA) e `NEXT_REDIRECT` do Next.js.
 * @example
 * // GET /pt/admin/site/aparencia?tab=menu → aba Menu ativa (lista única de itens)
 */
export default async function AdminSiteAppearancePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { locale } = await params;
  const { tab: rawTab } = await searchParams;
  const initialTab = resolveAppearanceTab(rawTab);
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "content:manage_site_ui");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") {
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fsite%2Faparencia`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") {
      redirect(`/${resolvedLocale}/2fa?next=admin`);
    }
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/site/aparencia"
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
  if (!container.ok) {
    return (
      <AdminStudioShell
        locale={resolvedLocale}
        currentSection="appearance"
        actorRole={auth.data.user.role}
        eyebrow={tStudio("overviewEyebrow")}
        title={tStudio("appearance.title")}
        subtitle={tStudio("appearance.subtitle")}
      >
        <ErrorRetryCallout />
      </AdminStudioShell>
    );
  }

  const [themeRes, navRes, textsRes] = await Promise.all([
    container.data.adminService.getUiThemeSettings(auth.data),
    container.data.adminService.listNavigationItems(auth.data),
    container.data.adminService.listSiteTexts(auth.data, { namespace: DEFAULT_NAMESPACE }),
  ]);

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="appearance"
      actorRole={auth.data.user.role}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("appearance.title")}
      subtitle={tStudio("appearance.subtitle")}
    >
      {themeRes.ok && navRes.ok && textsRes.ok ? (
        <AppearanceTabsClient
          initialTab={initialTab}
          initialTheme={themeRes.data}
          defaultTheme={DEFAULT_UI_THEME}
          initialNavItems={navRes.data}
          initialTexts={textsRes.data}
          initialNamespace={DEFAULT_NAMESPACE}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}