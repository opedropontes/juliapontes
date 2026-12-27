import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/application/admin/container";
import { createAiTutorContainer } from "@/application/ai-tutor/container";
import { createBookingContainer } from "@/application/booking/container";
import { integrationHubQuerySchema } from "@/application/contracts/admin.contracts";
import { parseEnv } from "@/application/env";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { IntegrationsClient } from "@/components/admin/IntegrationsClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { Link } from "@/i18n/navigation";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * Hub Modular de Integrações do Estúdio Administrativo (`/admin/integracoes`).
 * Exige `ADMIN` com verificação em duas etapas ativa na sessão.
 */
export default async function AdminIntegrationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ modulo?: string }>;
}) {
  const { locale } = await params;
  const resolvedSearch = await searchParams;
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
        actorName={auth.data.user.name}
        actorEmail={auth.data.user.email}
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

  const adminContainer = createAdminContainer();
  const bookingContainer = createBookingContainer();
  const envRes = parseEnv(process.env);

  const [overviewRes, docsRes, mediaProvidersRes, settingsRes, bookingRes] =
    await Promise.all([
      aiContainer.data.aiTutorService.getAdminIntegrationsOverview(auth.data),
      aiContainer.data.aiTutorService.listAdminKnowledgeDocuments(auth.data, resolvedLocale),
      adminContainer.ok
        ? adminContainer.data.adminService.listMediaProviderStatuses(auth.data)
        : Promise.resolve(null),
      adminContainer.ok
        ? adminContainer.data.adminService.getSiteSettings(auth.data)
        : Promise.resolve(null),
      bookingContainer.ok
        ? bookingContainer.data.bookingService.getAdminScheduleOverview(auth.data)
        : Promise.resolve(null),
    ]);

  if (!overviewRes.ok) {
    return (
      <AdminStudioShell
        locale={resolvedLocale}
        currentSection="integrations"
        actorRole={auth.data.user.role}
        actorName={auth.data.user.name}
        actorEmail={auth.data.user.email}
        title={tInt("title")}
      >
        <ErrorRetryCallout />
      </AdminStudioShell>
    );
  }

  const parsedQuery = integrationHubQuerySchema.safeParse({
    modulo: resolvedSearch.modulo || undefined,
  });
  const initialModule = parsedQuery.success ? (parsedQuery.data.modulo ?? null) : null;

  // Falha de qualquer chamada ≠ lista/status vazio: callout único com retry (issue #42).
  const integrationsData =
    docsRes.ok && mediaProvidersRes?.ok && settingsRes?.ok && bookingRes?.ok
      ? {
          documents: docsRes.data.documents,
          products: docsRes.data.products,
          mediaProviders: mediaProvidersRes.data,
          settings: settingsRes.data,
          booking: bookingRes.data,
        }
      : null;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="integrations"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      title={tInt("title")}
      subtitle={tInt("subtitle")}
    >
      {integrationsData ? (
        <IntegrationsClient
          locale={resolvedLocale}
          initialOverview={overviewRes.data}
          initialDocuments={integrationsData.documents}
          products={integrationsData.products}
          initialMediaProviders={integrationsData.mediaProviders}
          initialBookingPolicy={integrationsData.booking.policy}
          googleCalendarConfigured={integrationsData.booking.googleCalendarConfigured}
          zoomConfigured={integrationsData.booking.zoomConfigured}
          asaasConfigured={Boolean(envRes.ok && envRes.data.ASAAS_API_KEY)}
          asaasSandbox={Boolean(
            !envRes.ok || envRes.data.ASAAS_API_BASE_URL.includes("sandbox"),
          )}
          resendConfigured={Boolean(
            integrationsData.settings.resendConfigured ||
              (envRes.ok && envRes.data.RESEND_API_KEY),
          )}
          contactEmail={integrationsData.settings.contactEmail}
          initialModule={initialModule}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
