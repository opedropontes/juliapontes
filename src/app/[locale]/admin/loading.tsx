import { getTranslations } from "next-intl/server";

/**
 * Estado de carregamento das rotas do Estúdio Administrativo (issue #148 · UX-07):
 * espelha a forma do shell (rail + cabeçalho + linhas de tabela) com `jp-skeleton`,
 * anuncia `role="status"`/`aria-busy` a leitores de tela e mostra a barra ultrafina
 * de 2px no topo, que só aparece após 150ms (anti-flash).
 *
 * @returns Esqueleto acessível do Estúdio durante a navegação entre rotas de `/admin/**`.
 * @throws Nunca lança em fluxo normal (erros de tradução seguem o layout de `[locale]`).
 *
 * @example
 * // Next.js renderiza automaticamente enquanto `/pt/admin/ensino/cursos` resolve:
 * // <AdminLoading />
 */
export default async function AdminLoading() {
  const t = await getTranslations("loading");

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="jp-admin-studio min-h-screen bg-[var(--admin-bg)] text-[var(--admin-text)]"
    >
      <span className="sr-only">{t("adminLabel")}</span>

      <div
        aria-hidden="true"
        className="jp-route-progress fixed inset-x-0 top-0 z-50 h-0.5 bg-[var(--admin-accent)]"
      />

      <div aria-hidden="true" className="flex w-full min-w-0 gap-4 p-3 sm:p-4 lg:gap-5 lg:p-5">
        {/* Rail lateral: monograma + grupos de navegação */}
        <aside className="sticky top-5 hidden h-[calc(100dvh-2.5rem)] w-[240px] shrink-0 flex-col rounded-bento border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3 shadow-[var(--admin-shadow)] lg:flex">
          <div className="mb-4 flex items-center justify-between gap-2 border-b border-[var(--admin-border)]/70 pb-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="jp-skeleton h-9 w-9 shrink-0 rounded-pill" />
              <div className="space-y-1.5">
                <div className="jp-skeleton h-4 w-28 rounded-sm" />
                <div className="jp-skeleton h-3 w-20 rounded-sm" />
              </div>
            </div>
          </div>
          <div className="flex flex-1 flex-col gap-2">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((row) => (
              <div key={row} className="jp-skeleton h-10 w-full rounded-control" />
            ))}
          </div>
        </aside>

        {/* Coluna principal: breadcrumb, título e tabela */}
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <header className="flex flex-col gap-3 px-1 pt-0.5">
            <div className="flex items-center justify-between gap-3">
              <div className="jp-skeleton h-4 w-40 rounded-sm" />
              <div className="jp-skeleton hidden h-10 w-56 rounded-control md:block" />
            </div>
            <div className="space-y-2">
              <div className="jp-skeleton h-7 w-56 max-w-full rounded-sm" />
              <div className="jp-skeleton h-4 w-full max-w-[56ch] rounded-sm" />
            </div>
          </header>

          <main id="conteudo-principal" className="flex flex-1 flex-col gap-4 pb-6">
            <div className="jp-bento-card overflow-hidden">
              <div className="border-b border-[var(--admin-border)] p-4">
                <div className="jp-skeleton h-10 w-full max-w-[420px] rounded-control" />
              </div>
              <div className="space-y-3 p-4">
                {[0, 1, 2, 3, 4].map((row) => (
                  <div key={row} className="jp-skeleton h-11 w-full rounded-sm" />
                ))}
              </div>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
