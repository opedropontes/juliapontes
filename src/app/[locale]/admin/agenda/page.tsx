import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAgendaContainer } from "@/infrastructure/bootstrap/agenda.container";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AgendaClient } from "@/components/admin/agenda/AgendaClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { resolveAgendaQuery } from "@/domain/admin/agenda-calendar";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/** Parâmetros de busca aceitos por `/admin/agenda` (visão e data âncora `YYYY-MM-DD`). */
export interface AdminAgendaSearchParams {
  readonly view?: string | string[];
  readonly date?: string | string[];
}

/**
 * `/admin/agenda` — Agenda do Estúdio (Estúdio IA v3 — Fase D, `juliapontes#124`) em visão
 * **semana** ou **mês**: resolve `searchParams` (`view`, `date`) em um intervalo UTC calculado
 * em `America/Sao_Paulo` (semana = segunda 00:00 → domingo 23:59:59.999; mês = 1º dia 00:00 →
 * último dia 23:59:59.999), busca `agendaService.getAgendaEvents(actor, { fromIso, toIso })`
 * (Aulas 101, Aulas Ao Vivo, prazos de correção e Google Agenda, respeitando o RBAC do ator)
 * e entrega `events`, `view` e `anchorIso` ao `AgendaClient`.
 *
 * Exige `admin:access_studio` (ADMIN com 2FA ou EDITOR); entradas inválidas de URL caem nos
 * defaults seguros (`week`, hoje em São Paulo).
 *
 * @param props `params` com o locale da rota e `searchParams` (`view`/`date`).
 * @returns Página do Estúdio com a grade semanal/mensal (ou callout/redirect).
 * @throws Nunca lança — sem sessão/2FA redireciona; falha de dados vira callout com retry.
 * @example
 * // GET /pt/admin/agenda?view=month&date=2026-12-15
 * // → AdminAgendaPage({ params, searchParams }); renderiza o mês de dezembro/2026.
 */
export default async function AdminAgendaPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<AdminAgendaSearchParams>;
}) {
  const { locale } = await params;
  const rawSearch = await searchParams;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "admin:access_studio");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") {
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fagenda`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/agenda"
        eyebrow={tAdmin("eyebrow")}
        title={tAdmin("forbiddenTitle")}
        subtitle={tAdmin("forbiddenBody")}
      >
        <EditorialCallout tone="danger" role="alert">{tAdmin("forbiddenBody")}</EditorialCallout>
      </AuthPageShell>
    );
  }

  const tStudio = await getTranslations("adminStudio");
  const query = resolveAgendaQuery(rawSearch);
  const container = createAgendaContainer();

  if (!container.ok) {
    return (
      <AdminStudioShell
        locale={resolvedLocale}
        currentSection="agenda"
        actorRole={auth.data.user.role}
        actorName={auth.data.user.name}
        actorEmail={auth.data.user.email}
        eyebrow={tStudio("overviewEyebrow")}
        title={tStudio("agenda.title")}
        subtitle={tStudio("agenda.subtitle")}
      >
        <ErrorRetryCallout />
      </AdminStudioShell>
    );
  }

  const eventsRes = await container.data.agendaService.getAgendaEvents(auth.data, {
    fromIso: query.fromIso,
    toIso: query.toIso,
  });

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="agenda"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("agenda.title")}
      subtitle={tStudio("agenda.subtitle")}
    >
      {eventsRes.ok ? (
        <AgendaClient
          events={eventsRes.data}
          view={query.view}
          anchorIso={query.anchorIso}
        />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
