import { getTranslations } from "next-intl/server";

/**
 * Estado de carregamento instantâneo das rotas de página em `[locale]` (issue #42).
 * Renderiza um esqueleto editorial (shimmer respeita `prefers-reduced-motion`) e
 * anuncia "carregando" a leitores de tela em PT-BR/IT.
 *
 * @returns Skeleton com `role="status"`, `aria-busy` e rótulo traduzido.
 * @throws Nunca lança em fluxo normal (erros de tradução seguem o layout).
 *
 * @example
 * // Next.js renderiza automaticamente durante a navegação para /pt/cursos:
 * // <LocaleLoading />
 */
export default async function LocaleLoading() {
  const t = await getTranslations("loading");

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="flex min-h-screen flex-col bg-[var(--color-canvas)]"
    >
      <span className="sr-only">{t("label")}</span>

      <div aria-hidden="true" className="flex flex-1 flex-col">
        <div className="border-b border-[var(--color-hairline)] bg-[var(--color-canvas)]">
          <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-6 py-4">
            <div className="space-y-1.5">
              <div className="jp-skeleton h-5 w-36 rounded-[var(--radius-sm)]" />
              <div className="jp-skeleton h-3 w-28 rounded-[var(--radius-sm)]" />
            </div>
            <div className="hidden items-center gap-2.5 sm:flex">
              <div className="jp-skeleton h-8 w-24 rounded-full" />
              <div className="jp-skeleton h-8 w-16 rounded-full" />
            </div>
          </div>
        </div>

        <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-10 px-6 py-12">
          <div className="max-w-[66ch] space-y-3">
            <div className="jp-skeleton h-3 w-24 rounded-[var(--radius-sm)]" />
            <div className="jp-skeleton h-10 w-full max-w-[420px] rounded-[var(--radius-sm)]" />
            <div className="jp-skeleton h-4 w-full max-w-[560px] rounded-[var(--radius-sm)]" />
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {[0, 1, 2].map((slot) => (
              <div
                key={slot}
                className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)]"
              >
                <div className="jp-skeleton aspect-[16/10] w-full" />
                <div className="space-y-2.5 p-5">
                  <div className="jp-skeleton h-4 w-3/4 rounded-[var(--radius-sm)]" />
                  <div className="jp-skeleton h-3 w-full rounded-[var(--radius-sm)]" />
                  <div className="jp-skeleton h-3 w-2/3 rounded-[var(--radius-sm)]" />
                </div>
              </div>
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}
