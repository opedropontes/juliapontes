"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { Link } from "@/i18n/navigation";
import { useTranslateKey } from "@/i18n/translate-key";

export interface NewsletterConfirmClientProps {
  /** Token assinado recebido em `?token=` (link do e-mail de confirmação). */
  readonly token: string | null;
}

type Phase = "loading" | "error" | "success" | "unsubscribing" | "unsubscribed";

interface ApiErrorPayload {
  readonly error?: { readonly messageKey?: string };
}

function extractMessageKey(payload: unknown, fallback: string): string {
  const candidate = (payload as ApiErrorPayload | null)?.error?.messageKey;
  return typeof candidate === "string" && candidate.length > 0 ? candidate : fallback;
}

/**
 * Cliente da página `/newsletter/confirmar`: chama `GET /api/newsletter/confirm?token=…` ao
 * montar, mostra o resultado (confirmado / inválido / expirado / descadastrado) e, no
 * sucesso, oferece o descadastro via `POST /api/newsletter/unsubscribe` com o token de
 * descadastro devolvido pela confirmação.
 *
 * @param props Token da query string (ou `null` quando ausente).
 * @returns Chamado de carregamento, sucesso (com botão de descadastro), erro ou descadastrado.
 * @throws Nunca lança — falhas de rede/API viram chamado de erro traduzido.
 * @example
 * <NewsletterConfirmClient token={searchParams.token ?? null} />
 */
export function NewsletterConfirmClient({ token }: NewsletterConfirmClientProps) {
  const t = useTranslations();
  const translateKey = useTranslateKey();
  const [phase, setPhase] = useState<Phase>(token ? "loading" : "error");
  const [errorKey, setErrorKey] = useState<string | null>(
    token ? null : "newsletter.errors.invalidToken",
  );
  const [unsubscribeToken, setUnsubscribeToken] = useState<string>("");

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    fetch(`/api/newsletter/confirm?token=${encodeURIComponent(token)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        const payload = (await res.json().catch(() => null)) as {
          readonly unsubscribeToken?: string;
        } | null;
        if (controller.signal.aborted) return;
        if (!res.ok) {
          setErrorKey(extractMessageKey(payload, "errors.generic"));
          setPhase("error");
          return;
        }
        setUnsubscribeToken(
          typeof payload?.unsubscribeToken === "string" ? payload.unsubscribeToken : "",
        );
        setPhase("success");
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setErrorKey("errors.generic");
        setPhase("error");
      });
    return () => controller.abort();
  }, [token]);

  async function handleUnsubscribe() {
    if (!unsubscribeToken) return;
    setPhase("unsubscribing");
    try {
      const res = await fetch("/api/newsletter/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: unsubscribeToken }),
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as unknown;
        setErrorKey(extractMessageKey(payload, "errors.generic"));
        setPhase("error");
        return;
      }
      setPhase("unsubscribed");
    } catch {
      setErrorKey("errors.generic");
      setPhase("error");
    }
  }

  if (phase === "loading") {
    return (
      <EditorialCallout tone="info" role="status">
        {t("newsletter.confirmLoading")}
      </EditorialCallout>
    );
  }

  if (phase === "error") {
    return (
      <EditorialCallout
        tone="danger"
        role="alert"
        title={t("newsletter.confirmErrorTitle")}
      >
        <p>{translateKey(errorKey ?? "errors.generic")}</p>
        <p className="mt-3">
          <Link
            href="/newsletter"
            className="font-medium text-[var(--color-primary)] underline underline-offset-2 hover:text-[var(--color-brand-primary)]"
          >
            {t("newsletter.formTitle")}
          </Link>
        </p>
      </EditorialCallout>
    );
  }

  if (phase === "unsubscribed") {
    return (
      <EditorialCallout
        tone="success"
        role="status"
        title={t("newsletter.unsubscribedTitle")}
      >
        {t("newsletter.unsubscribedBody")}
      </EditorialCallout>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <EditorialCallout
        tone="success"
        role="status"
        title={t("newsletter.confirmSuccessTitle")}
      >
        {t("newsletter.confirmSuccessBody")}
      </EditorialCallout>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          loading={phase === "unsubscribing"}
          loadingText={t("newsletter.unsubscribing")}
          onClick={() => void handleUnsubscribe()}
          disabled={!unsubscribeToken}
        >
          {t("newsletter.unsubscribeCta")}
        </Button>
        <Link
          href="/"
          className="text-meta font-medium text-[var(--color-primary)] underline underline-offset-2 hover:text-[var(--color-brand-primary)]"
        >
          {t("newsletter.backHomeCta")}
        </Link>
      </div>
    </div>
  );
}
