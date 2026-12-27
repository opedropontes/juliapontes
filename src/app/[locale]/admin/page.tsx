import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAdminContainer } from "@/application/admin/container";
import { createAiTutorContainer } from "@/application/ai-tutor/container";
import { parseEnv } from "@/application/env";
import {
  AdminDashboardClient,
  type DashboardModuleSummary,
} from "@/components/admin/AdminDashboardClient";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { Link } from "@/i18n/navigation";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export default async function AdminPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const studioAuth = assertPermission(actor, "admin:access_studio");

  if (!studioAuth.ok) {
    if (studioAuth.error.code === "UNAUTHORIZED") {
      redirect(`/${resolvedLocale}/entrar`);
    }
    if (studioAuth.error.code === "TWO_FACTOR_REQUIRED") {
      redirect(`/${resolvedLocale}/2fa?next=admin`);
    }

    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin"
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
            {locale === "it" ? "Torna al mio account" : "Voltar para minha conta"}
          </Link>
        </div>
      </AuthPageShell>
    );
  }

  const tStudio = await getTranslations("adminStudio");
  const isAdmin = studioAuth.data.user.role === "ADMIN";
  const container = createAdminContainer();
  const snapshotRes = container.ok
    ? await container.data.adminService.getDashboard(studioAuth.data)
    : null;

  let moduleSummaries: readonly DashboardModuleSummary[] = [];
  if (isAdmin) {
    const envRes = parseEnv(process.env);
    const aiContainer = createAiTutorContainer();
    const [aiOverviewRes, mediaStatusesRes] = await Promise.all([
      aiContainer.ok
        ? aiContainer.data.aiTutorService.getAdminIntegrationsOverview(studioAuth.data)
        : Promise.resolve(null),
      container.ok
        ? container.data.adminService.listMediaProviderStatuses(studioAuth.data)
        : Promise.resolve(null),
    ]);

    const tutorActive = Boolean(
      aiOverviewRes?.ok &&
        aiOverviewRes.data.settings.enabled &&
        aiOverviewRes.data.providers.some((p) => p.configured),
    );
    const videoAgendaActive = Boolean(
      envRes.ok &&
        ((envRes.data.ZOOM_ACCOUNT_ID &&
          envRes.data.ZOOM_CLIENT_ID &&
          envRes.data.ZOOM_CLIENT_SECRET) ||
          (envRes.data.GOOGLE_CALENDAR_ID && envRes.data.GOOGLE_CALENDAR_REFRESH_TOKEN)),
    );
    const asaasActive = Boolean(envRes.ok && envRes.data.ASAAS_API_KEY);
    const mediaActive = Boolean(
      mediaStatusesRes?.ok && mediaStatusesRes.data.some((m) => m.configured),
    );

    moduleSummaries = [
      {
        id: "tutor",
        category: "ai",
        title: tStudio("hub.moduleTutorTitle"),
        description: tStudio("hub.moduleTutorDesc"),
        active: tutorActive,
      },
      {
        id: "zoom",
        category: "video",
        title: `${tStudio("hub.moduleZoomTitle")} · ${tStudio("hub.moduleCalendarTitle")}`,
        description: tStudio("hub.moduleZoomDesc"),
        active: videoAgendaActive,
      },
      {
        id: "asaas",
        category: "payments",
        title: tStudio("hub.moduleAsaasTitle"),
        description: tStudio("hub.moduleAsaasDesc"),
        active: asaasActive,
      },
      {
        id: "media",
        category: "images",
        title: tStudio("hub.moduleMediaTitle"),
        description: tStudio("hub.moduleMediaDesc"),
        active: mediaActive,
      },
    ];
  }

  const pendingCoursesCount =
    snapshotRes && snapshotRes.ok
      ? snapshotRes.data.pendingSubmissionsCount + snapshotRes.data.flaggedCommentsCount
      : 0;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="overview"
      actorRole={studioAuth.data.user.role}
      actorName={studioAuth.data.user.name}
      actorEmail={studioAuth.data.user.email}
      pendingCoursesCount={pendingCoursesCount}
      title={tStudio("overviewTitle")}
      subtitle={tStudio("overviewSubtitle")}
    >
      {snapshotRes && snapshotRes.ok ? (
        <AdminDashboardClient
          locale={resolvedLocale}
          role={studioAuth.data.user.role}
          snapshot={snapshotRes.data}
          modules={moduleSummaries}
        />
      ) : (
        <EditorialCallout tone="danger" role="alert">
          {resolvedLocale === "it"
            ? "Impossibile caricare il pannello in questo momento."
            : "Não foi possível carregar o painel agora."}
        </EditorialCallout>
      )}
    </AdminStudioShell>
  );
}
