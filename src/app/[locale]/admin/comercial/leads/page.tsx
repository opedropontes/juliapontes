import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { LeadsKanbanClient } from "@/components/admin/commercial/leads/LeadsKanbanClient";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { createLeadsContainer } from "@/infrastructure/bootstrap/leads.container";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * `/admin/comercial/leads` — kanban do funil de leads (Estúdio IA v2, Fase 4 — `juliapontes#111`):
 * colunas configuráveis (`lead_stages`), cards com mover/reordenar, drawer com histórico e
 * conversão em cliente/aluno. Exige `commercial:manage_leads` (ADMIN + 2FA).
 *
 * @param params Locale da rota (`pt` | `it`).
 * @returns Página do Estúdio com o quadro de leads pré-carregado no servidor.
 * @throws Nunca lança — falhas de permissão redirecionam ou rendem a tela de acesso negado.
 * @example
 * // Rota: /pt/admin/comercial/leads
 */
export default async function AdminLeadsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);
  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "commercial:manage_leads");
  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") {
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fcomercial%2Fleads`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") redirect(`/${resolvedLocale}/2fa?next=admin`);
    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/comercial/leads"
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
  const container = createLeadsContainer();
  const board = container.ok ? await container.data.leadsService.getBoard(auth.data) : null;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="leads"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tStudio("overviewEyebrow")}
      title={tStudio("navLeads")}
      subtitle={tStudio("leads.subtitle")}
    >
      {board?.ok ? (
        <LeadsKanbanClient initialStages={board.data.stages} initialLeads={board.data.leads} />
      ) : (
        <ErrorRetryCallout />
      )}
    </AdminStudioShell>
  );
}
