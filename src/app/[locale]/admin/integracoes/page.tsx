import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAiTutorContainer } from "@/application/ai-tutor/container";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { IntegrationsClient } from "@/components/admin/IntegrationsClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { Link } from "@/i18n/navigation";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * Menu "Integrações" do Estúdio Administrativo (`/admin/integracoes`).
 * Exige `ADMIN` com verificação em duas etapas ativa na sessão (`integrations:manage_secrets`).
 */
export default async function AdminIntegrationsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "integrations:manage_secrets");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") {
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fintegracoes`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") {
      redirect(`/${resolvedLocale}/2fa?next=admin`);
    }

    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/integracoes"
        eyebrow={tAdmin("eyebrow")}
        title={tAdmin("forbiddenTitle")}
        subtitle={tAdmin("forbiddenBody")}
      >
        <div className="flex flex-col gap-4">
          <EditorialCallout tone="danger" role="alert">
            {tAdmin("forbiddenBody")}
          </EditorialCallout>
          <Link
            href="/conta"
            className="inline-flex w-fit rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-primary)]"
          >
            {resolvedLocale === "it" ? "Torna al mio account" : "Voltar para minha conta"}
          </Link>
        </div>
      </AuthPageShell>
    );
  }

  const tInt = await getTranslations("integrations");
  const aiContainer = createAiTutorContainer();
  if (!aiContainer.ok) {
    return (
      <AdminStudioShell
        locale={resolvedLocale}
        currentSection="integrations"
        actorRole={auth.data.user.role}
        eyebrow={tInt("eyebrow")}
        title={tInt("title")}
      >
        <EditorialCallout tone="danger" role="alert">
          {resolvedLocale === "it"
            ? "Servizio temporaneamente non disponibile."
            : "Serviço temporariamente indisponível."}
        </EditorialCallout>
      </AdminStudioShell>
    );
  }

  const [overviewRes, docsRes] = await Promise.all([
    aiContainer.data.aiTutorService.getAdminIntegrationsOverview(auth.data),
    aiContainer.data.aiTutorService.listAdminKnowledgeDocuments(auth.data, resolvedLocale),
  ]);

  if (!overviewRes.ok) {
    return (
      <AdminStudioShell
        locale={resolvedLocale}
        currentSection="integrations"
        actorRole={auth.data.user.role}
        eyebrow={tInt("eyebrow")}
        title={tInt("title")}
      >
        <EditorialCallout tone="danger" role="alert">
          {resolvedLocale === "it"
            ? "Impossibile caricare le integrazioni in questo momento."
            : "Não foi possível carregar as integrações neste momento."}
        </EditorialCallout>
      </AdminStudioShell>
    );
  }

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="integrations"
      actorRole={auth.data.user.role}
      eyebrow={tInt("eyebrow")}
      title={tInt("title")}
      subtitle={tInt("subtitle")}
    >
      <IntegrationsClient
        locale={resolvedLocale}
        initialOverview={overviewRes.data}
        initialDocuments={docsRes.ok ? docsRes.data.documents : []}
        products={docsRes.ok ? docsRes.data.products : []}
      />
    </AdminStudioShell>
  );
}
