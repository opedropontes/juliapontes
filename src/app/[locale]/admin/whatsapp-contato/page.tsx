import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { AdminSettingsClient } from "@/components/admin/AdminSettingsClient";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * `/admin/whatsapp-contato` — botão de WhatsApp e e-mail de contato do site público
 * (seção `channels` de `AdminSettingsClient`, grupo Configurações do Estúdio v3).
 * Exige `settings:manage_site` (ADMIN com 2FA).
 *
 * @param props `params` com o locale da rota.
 * @returns Página do Estúdio com o formulário de canais públicos (ou callout/redirect).
 * @throws Nunca lança — sem sessão/2FA redireciona; falha de dados vira callout com retry.
 * @example
 * // src/app/[locale]/admin/whatsapp-contato/page.tsx
 * export default AdminWhatsappContactPage;
 */
export default async function AdminWhatsappContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "settings:manage_site");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") {
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fwhatsapp-contato`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/whatsapp-contato"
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
        currentSection="whatsappContact"
        actorRole={auth.data.user.role}
        eyebrow={tStudio("overviewEyebrow")}
        title={tStudio("navWhatsappContact")}
        subtitle={tStudio("whatsappContactSubtitle")}
      >
        <ErrorRetryCallout />
      </AdminStudioShell>
    );
  }

  const settingsRes = await container.data.adminService.getSiteSettings(auth.data);

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="whatsappContact"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navWhatsappContact")}
      subtitle={tStudio("whatsappContactSubtitle")}
    >
      {settingsRes.ok ? (
        <AdminSettingsClient
          locale={resolvedLocale}
          initialSection="channels"
          sections={["channels"]}
          initialSettings={settingsRes.data}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
