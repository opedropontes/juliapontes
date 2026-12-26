"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { Link } from "@/i18n/navigation";

export interface VerifyEmailClientProps {
  readonly token: string | null;
}

type VerifyOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly errorKey: string };

/**
 * Deduplica requisições de confirmação por token descartável na mesma aba, evitando que a
 * dupla montagem do React 19 StrictMode consuma o token na 1ª chamada e exiba falso erro na 2ª.
 */
const inFlightVerifications = new Map<string, Promise<VerifyOutcome>>();

function verifyEmailOnce(token: string): Promise<VerifyOutcome> {
  const existing = inFlightVerifications.get(token);
  if (existing) {
    return existing;
  }

  const requestPromise: Promise<VerifyOutcome> = fetch("/api/auth/verify-email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  })
    .then(async (res): Promise<VerifyOutcome> => {
      const data = (await res.json()) as {
        readonly error?: { readonly messageKey?: string };
      };
      if (!res.ok) {
        return {
          ok: false,
          errorKey: data.error?.messageKey ?? "auth.errors.invalidOrExpiredToken",
        };
      }
      return { ok: true };
    })
    .catch((): VerifyOutcome => {
      inFlightVerifications.delete(token);
      return { ok: false, errorKey: "errors.generic" };
    });

  inFlightVerifications.set(token, requestPromise);
  return requestPromise;
}

export function VerifyEmailClient({ token }: VerifyEmailClientProps) {
  const t = useTranslations();
  const [status, setStatus] = useState<"loading" | "success" | "error">(
    token ? "loading" : "error",
  );
  const [errorKey, setErrorKey] = useState<string | null>(
    token ? null : "auth.verifyEmail.missingToken",
  );

  useEffect(() => {
    if (!token) return;
    let active = true;

    void verifyEmailOnce(token).then((outcome) => {
      if (!active) return;
      if (outcome.ok) {
        setStatus("success");
        setErrorKey(null);
      } else {
        setStatus("error");
        setErrorKey(outcome.errorKey);
      }
    });

    return () => {
      active = false;
    };
  }, [token]);

  if (status === "loading") {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <div className="jp-skeleton h-5 w-3/4 rounded-[var(--radius-sm)]" />
        <div className="jp-skeleton h-4 w-full rounded-[var(--radius-sm)]" />
        <p className="pt-1 text-sm text-[var(--color-secondary)]">
          {t("auth.verifyEmail.verifying")}
        </p>
      </div>
    );
  }

  if (status === "success") {
    return (
      <div className="flex flex-col gap-5">
        <EditorialCallout tone="success" role="status" title={t("auth.verifyEmail.successTitle")}>
          {t("auth.verifyEmail.successBody")}
        </EditorialCallout>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/conta"
            className="rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-onbrand)]"
          >
            {t("auth.verifyEmail.goToAccount")}
          </Link>
        </div>
      </div>
    );
  }

  let message = t("auth.errors.invalidOrExpiredToken");
  if (errorKey) {
    try {
      message = t(errorKey as never);
    } catch {
      message = t("errors.generic");
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <EditorialCallout tone="danger" role="alert">
        {message}
      </EditorialCallout>
      <Link
        href="/entrar"
        className="inline-flex w-fit rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-primary)]"
      >
        {t("auth.verifyEmail.goToLogin")}
      </Link>
    </div>
  );
}
