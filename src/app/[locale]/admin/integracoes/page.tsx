import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/application/admin/container";
import { createAiTutorContainer } from "@/application/ai-tutor/container";
import { createBookingContainer } from "@/application/booking/container";
import { parseEnv } from "@/application/env";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import {
  IntegrationsClient,
  type IntegrationModuleId,
} from "@/components/admin/IntegrationsClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { Link } from "@/i18n/navigation";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

const ALLOWED_MODULES = new Set<IntegrationModuleId>([
  "tutor",
  "media",
  "zoom",
  "calendar",
  "asaas",
  "email",
]);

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
        <EditorialCallout tone="danger" role="alert">
          {resolvedLocale === "it"
            ? "Impossibile caricare le integrazioni in questo momento."
            : "Não foi possível carregar as integrações neste momento."}
        </EditorialCallout>
      </AdminStudioShell>
    );
  }

  const requestedModule = resolvedSearch.modulo as IntegrationModuleId | undefined;
  const initialModule =
    requestedModule && ALLOWED_MODULES.has(requestedModule) ? requestedModule : null;

  const asaasConfigured = Boolean(envRes.ok && envRes.data.ASAAS_API_KEY);
  const asaasSandbox = Boolean(
    !envRes.ok || envRes.data.ASAAS_API_BASE_URL.includes("sandbox"),
  );
  const resendConfigured = Boolean(
    (settingsRes && settingsRes.ok && settingsRes.data.resendConfigured) ||
      (envRes.ok && envRes.data.RESEND_API_KEY),
  );
  const contactEmail =
    settingsRes && settingsRes.ok
      ? settingsRes.data.contactEmail
      : "contato@juliapontes.com.br";

  const initialBookingPolicy = bookingRes?.ok
    ? bookingRes.data.policy
    : {
        defaultMeetingProvider: "ZOOM" as const,
        rescheduleMinHours: 24,
        minLeadHours: 6,
        fallbackMeetingUrl: null,
      };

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
      <IntegrationsClient
        locale={resolvedLocale}
        initialOverview={overviewRes.data}
        initialDocuments={docsRes.ok ? docsRes.data.documents : []}
        products={docsRes.ok ? docsRes.data.products : []}
        initialMediaProviders={mediaProvidersRes?.ok ? mediaProvidersRes.data : []}
        initialBookingPolicy={initialBookingPolicy}
        googleCalendarConfigured={Boolean(bookingRes?.ok && bookingRes.data.googleCalendarConfigured)}
        zoomConfigured={Boolean(bookingRes?.ok && bookingRes.data.zoomConfigured)}
        asaasConfigured={asaasConfigured}
        asaasSandbox={asaasSandbox}
        resendConfigured={resendConfigured}
        contactEmail={contactEmail}
        initialModule={initialModule}
      />
    </AdminStudioShell>
  );
}
