import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { NewsletterPanel } from "@/components/admin/site/NewsletterPanel";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { createNewsletterContainer } from "@/infrastructure/bootstrap/newsletter.container";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * `/admin/site/newsletter` — painel real da newsletter (Estúdio IA v2, Fase 5 — `#113`):
 * carrega a primeira página (`page=1&pageSize=20`) e os contadores por status no servidor e
 * entrega ao `NewsletterPanel`. Exige `content:manage_newsletter` (ADMIN com 2FA).
 *
 * @param props `params` com o locale da rota.
 * @returns Shell do Estúdio com o painel (ou `ErrorRetryCallout` quando a listagem falha).
 * @throws Nunca lança — RBAC vira redirect/tela de proibido; falha de listagem vira callout.
 * @example
 * // GET /pt/admin/site/newsletter
 */
export default async function AdminNewsletterPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "content:manage_newsletter");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") {
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fsite%2Fnewsletter`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") {
      redirect(`/${resolvedLocale}/2fa?next=admin`);
    }
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/site/newsletter"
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
  const container = createNewsletterContainer();
  const listRes = container.ok
    ? await container.data.newsletterService.listAdmin(auth.data, { page: 1, pageSize: 20 })
    : null;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="newsletter"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navNewsletter")}
      subtitle={tStudio("newsletter.subtitle")}
    >
      {listRes && listRes.ok ? (
        <NewsletterPanel initialData={listRes.data} locale={resolvedLocale} />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
