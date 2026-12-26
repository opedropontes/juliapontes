import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";
import { Link } from "@/i18n/navigation";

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
  const canReadAudit = container
    ? await container.identityService.listAuditLogsForAdmin(studioAuth.data, 15)
    : null;

  return (
    <AuthPageShell
      locale={resolvedLocale}
      currentPath="/admin"
      eyebrow={tAdmin("eyebrow")}
      title={tAdmin("title")}
      subtitle={tAdmin("subtitle")}
      maxWidthClass="max-w-[820px]"
    >
      <div className="flex flex-col gap-6">
        {studioAuth.data.user.role === "EDITOR" ? (
          <EditorialCallout tone="info">{tAdmin("editorNotice")}</EditorialCallout>
        ) : null}

        {canReadAudit?.ok ? (
          <section className="flex flex-col gap-3">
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
                        <td className="px-3 py-2 text-[var(--color-secondary)]">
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
    </AuthPageShell>
  );
}
