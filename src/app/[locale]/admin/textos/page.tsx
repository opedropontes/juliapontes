import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { TextsStudioClient } from "@/components/admin/texts/TextsStudioClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

const DEFAULT_NAMESPACE = "nav";

/**
 * `/admin/textos` — textos da UI e menus configuráveis (item 3 do PO — ADR-0011 §2/§3):
 * overrides por chave i18n (PT/IT) e itens do cabeçalho/rodapé. Exige
 * `content:manage_site_ui` (ADMIN com 2FA).
 */
export default async function AdminTextsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "content:manage_site_ui");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") {
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Ftextos`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") {
      redirect(`/${resolvedLocale}/2fa?next=admin`);
    }
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/textos"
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
        currentSection="uiTexts"
        actorRole={auth.data.user.role}
        eyebrow={tStudio("overviewEyebrow")}
        title={tStudio("texts.title")}
        subtitle={tStudio("texts.subtitle")}
      >
        <ErrorRetryCallout />
      </AdminStudioShell>
    );
  }

  const [textsRes, navRes] = await Promise.all([
    container.data.adminService.listSiteTexts(auth.data, { namespace: DEFAULT_NAMESPACE }),
    container.data.adminService.listNavigationItems(auth.data),
  ]);

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="uiTexts"
      actorRole={auth.data.user.role}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("texts.title")}
      subtitle={tStudio("texts.subtitle")}
    >
      {textsRes.ok && navRes.ok ? (
        <TextsStudioClient
          initialTexts={textsRes.data}
          initialNavItems={navRes.data}
          initialNamespace={DEFAULT_NAMESPACE}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
