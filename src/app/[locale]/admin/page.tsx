import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { Link } from "@/i18n/navigation";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/**
 * Entrada protegida do Estúdio Administrativo.
 * Autorização executada diretamente na camada de aplicação (nunca depende só de middleware):
 * - Sem sessão → redireciona para `/entrar`;
 * - `ADMIN` sem verificação em duas etapas ativa na sessão → redireciona para `/2fa?next=admin`;
 * - `STUDENT` → exibe bloqueio explícito de acesso restrito.
 */
export default async function AdminPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { container, actor } = await getServerSessionActor();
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

  const tAdmin = await getTranslations("auth.admin");
  const tInt = await getTranslations("integrations");
  const tBook = await getTranslations("booking");
  const canReadAudit = container
    ? await container.identityService.listAuditLogsForAdmin(studioAuth.data, 15)
    : null;

  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="overview"
      actorRole={studioAuth.data.user.role}
      eyebrow={tAdmin("eyebrow")}
      title={tAdmin("title")}
      subtitle={tAdmin("subtitle")}
    >
      <div className="flex flex-col gap-6">
        {studioAuth.data.user.role === "EDITOR" ? (
          <EditorialCallout tone="info">{tAdmin("editorNotice")}</EditorialCallout>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <section className="flex flex-col justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5">
              <div>
                <h2 className="font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
                  {tBook("adminTitle")}
                </h2>
                <p className="mt-1 text-sm text-[var(--color-secondary)]">
                  {tBook("adminSubtitle")}
                </p>
              </div>
              <Link
                href="/admin/agenda"
                className="w-fit rounded-[var(--radius-sm)] bg-[var(--color-brand-secondary)] px-4 py-2.5 text-sm font-medium text-[var(--color-onbrand)]"
              >
                {tBook("navSchedule")} →
              </Link>
            </section>
            <section className="flex flex-col justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5">
              <div>
                <h2 className="font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
                  {tInt("title")}
                </h2>
                <p className="mt-1 text-sm text-[var(--color-secondary)]">{tInt("subtitle")}</p>
              </div>
              <Link
                href="/admin/integracoes"
                className="w-fit rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
              >
                {tInt("navIntegrations")} →
              </Link>
            </section>
          </div>
        )}

        {canReadAudit?.ok ? (
          <section className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5">
            <h2 className="text-base font-semibold text-[var(--color-primary)]">
              {tAdmin("activityTitle")}
            </h2>
            {canReadAudit.data.length === 0 ? (
              <p className="text-sm text-[var(--color-secondary)]">{tAdmin("activityEmpty")}</p>
            ) : (
              <div className="overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--color-hairline)]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--color-hairline)] bg-[var(--color-subtle)] text-[var(--color-secondary)]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">{tAdmin("colEvent")}</th>
                      <th className="px-3 py-2 font-semibold">{tAdmin("colResource")}</th>
                      <th className="px-3 py-2 font-semibold">{tAdmin("colDate")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-hairline)]">
                    {canReadAudit.data.map((entry) => (
                      <tr key={entry.id}>
                        <td className="px-3 py-2 font-medium text-[var(--color-primary)]">
                          {entry.action}
                        </td>
                        <td className="px-3 py-2 text-[var(--color-secondary)]">
                          {entry.resourceType}
                        </td>
                        <td className="px-3 py-2 text-[var(--color-secondary)] tabular-nums">
                          {entry.createdAt.toISOString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : null}
      </div>
    </AdminStudioShell>
  );
}
