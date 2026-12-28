"use client";

import { Home, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Link } from "@/i18n/navigation";
import { logger } from "@/infrastructure/logging/logger";

export interface LocaleErrorProps {
  /** Valor lançado pelo segmento; pode não ser `Error` (erros de Client Component). */
  readonly error: unknown;
  /** Refaz o fetch e re-renderiza o segmento (Next.js 16 — substitui `reset`). */
  readonly retry: () => void;
}

/**
 * Fronteira de erro das rotas de página em `[locale]` (issue #42).
 * Substitui o erro padrão do Next.js por copy editorial bilíngue (PT-BR/IT) com
 * "Tentar novamente" (`retry()`) e atalho para a página inicial.
 *
 * @param props `error` capturado e função `retry` fornecida pelo Next.js.
 * @returns Fallback acessível (`role="alert"`) dentro do layout de locale.
 * @throws Nunca lança em render — o erro original é registrado via `logger.error` (`ui.error_boundary`).
 *
 * @example
 * // Next.js monta automaticamente ao lançar exceção em /pt/blog:
 * // <LocaleError error={err} retry={() => retry()} />
 */
export default function LocaleError({ error, retry }: LocaleErrorProps) {
  const t = useTranslations("errorPage");
  const tErrors = useTranslations("errors");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    logger.error("ui.error_boundary", { scope: "locale", error });
  }, [error]);

  const digest =
    error instanceof Error &&
    "digest" in error &&
    typeof (error as { readonly digest?: unknown }).digest === "string"
      ? (error as { readonly digest: string }).digest
      : null;

  /**
   * Solicita o retry ao boundary do Next.js dentro de uma transição React.
   *
   * @returns Nada.
   * @throws Nunca lança — a exceção eventual é capturada pelo próprio boundary.
   *
   * @example
   * <Button onClick={handleRetry}>Tentar novamente</Button>
   */
  function handleRetry(): void {
    startTransition(() => retry());
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <main className="mx-auto flex w-full max-w-[720px] flex-1 flex-col justify-center gap-8 px-6 py-16">
        <div role="alert" className="flex flex-col gap-4">
          <p className="text-meta font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
            {t("eyebrow")}
          </p>
          <h1 className="font-serif text-display font-medium leading-tight text-[var(--color-primary)]">
            {t("title")}
          </h1>
          <p className="max-w-[60ch] text-body leading-6 text-[var(--color-secondary)]">
            {t("body")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            loading={isPending}
            loadingText={tErrors("retrying")}
            onClick={handleRetry}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{tErrors("retry")}</span>
          </Button>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-sm border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-2.5 text-body font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>{t("homeCta")}</span>
          </Link>
        </div>

        {digest ? (
          <p className="text-meta tabular-nums text-[var(--color-secondary)]">
            {t("digestLabel", { code: digest })}
          </p>
        ) : null}
      </main>
    </div>
  );
}
