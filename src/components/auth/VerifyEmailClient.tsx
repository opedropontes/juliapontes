"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { Link } from "@/i18n/navigation";

export interface VerifyEmailClientProps {
  readonly token: string | null;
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

    const run = async () => {
      try {
        const res = await fetch("/api/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
        if (!active) return;

        if (!res.ok) {
          setStatus("error");
          setErrorKey(data.error?.messageKey ?? "auth.errors.invalidOrExpiredToken");
          return;
        }
        setStatus("success");
      } catch {
        if (!active) return;
        setStatus("error");
        setErrorKey("errors.generic");
      }
    };

    void run();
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
