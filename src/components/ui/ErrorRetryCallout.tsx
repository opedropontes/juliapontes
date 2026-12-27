"use client";

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { useRouter } from "@/i18n/navigation";

export interface ErrorRetryCalloutProps {
  readonly title?: string;
  readonly message?: string;
  /** Ação de retry customizada (ex.: refetch de um modal); padrão: `router.refresh()`. */
  readonly onRetry?: () => void;
  readonly className?: string;
}

/**
 * Callout de falha de dados com ação "Tentar novamente" (issue #42).
 * Diferencia erro de busca de lista vazia: só aparece quando a chamada falhou.
 *
 * @param props Título/mensagem opcionais, handler de retry alternativo e `className`.
 * @returns `EditorialCallout` em tom `danger` com `role="alert"` e botão de retry.
 * @throws Nunca lança — o retry padrão dispara `router.refresh()` em transição.
 *
 * @example
 * // Em uma página que detectou falha de fetch:
 * {loadFailed ? <ErrorRetryCallout /> : <Lista items={items} />}
 */
export function ErrorRetryCallout({
  title,
  message,
  onRetry,
  className,
}: ErrorRetryCalloutProps) {
  const t = useTranslations("errors");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  /**
   * Executa o retry customizado ou atualiza os dados do servidor (`router.refresh`).
   *
   * @returns Nada.
   * @throws Nunca lança — propaga apenas erros do handler customizado.
   *
   * @example
   * <Button onClick={handleRetry}>Tentar novamente</Button>
   */
  function handleRetry(): void {
    if (onRetry) {
      onRetry();
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <EditorialCallout
      tone="danger"
      role="alert"
      title={title ?? t("loadFailedTitle")}
      className={className}
    >
      <p>{message ?? t("loadFailedBody")}</p>
      <div className="mt-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={isPending}
          loadingText={t("retrying")}
          onClick={handleRetry}
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("retry")}</span>
        </Button>
      </div>
    </EditorialCallout>
  );
}
