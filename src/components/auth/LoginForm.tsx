"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { FieldError } from "@/components/ui/FieldError";
import { STRICT_EMAIL_HTML_PATTERN } from "@/components/ui/form-validation";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { TurnstileField } from "@/components/ui/TurnstileField";
import { useFieldValidation } from "@/components/ui/use-field-validation";
import { Link, useRouter } from "@/i18n/navigation";

export interface LoginFormProps {
  readonly locale: "pt" | "it";
  readonly googleOAuthEnabled: boolean;
  readonly turnstileSiteKey: string | null;
  readonly initialErrorCode?: string;
  readonly nextPath?: string;
}

function mapQueryErrorKey(code: string | undefined): string | null {
  switch (code) {
    case "google_indisponivel":
      return "auth.errors.googleUnavailable";
    case "google_estado_invalido":
    case "google_falha":
      return "auth.errors.googleFailed";
    default:
      return null;
  }
}

export function LoginForm({
  locale,
  googleOAuthEnabled,
  turnstileSiteKey,
  initialErrorCode,
  nextPath,
}: LoginFormProps) {
  const t = useTranslations();
  const router = useRouter();
  const validation = useFieldValidation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(mapQueryErrorKey(initialErrorCode));

  const translateKey = (key: string): string => {
    try {
      return t(key as never);
    } catch {
      return t("errors.generic");
    }
  };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validation.validateSubmit(event.currentTarget)) {
      return;
    }
    setSubmitting(true);
    setErrorKey(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      });

      const data = (await response.json()) as {
        readonly requiresTwoFactor?: boolean;
        readonly error?: { readonly messageKey?: string };
      };

      if (!response.ok) {
        setErrorKey(data.error?.messageKey ?? "errors.generic");
        return;
      }

      if (data.requiresTwoFactor) {
        router.push("/2fa");
      } else {
        router.push(nextPath ?? "/conta");
      }
      router.refresh();
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {errorKey ? (
        <EditorialCallout tone="danger" role="alert">
          <span className="font-semibold">{t("auth.common.errorPrefix")}: </span>
          {translateKey(errorKey)}
        </EditorialCallout>
      ) : null}

      {googleOAuthEnabled ? (
        <>
          <a
            href={`/api/auth/google/start?locale=${locale}`}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-2.5 text-sm font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none">
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" />
              <path d="M12 12h7.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span>{t("auth.login.googleCta")}</span>
          </a>

          <div className="relative flex items-center justify-center">
            <span className="w-full border-t border-[var(--color-hairline)]" />
            <span className="bg-[var(--color-surface)] px-3 text-xs text-[var(--color-secondary)]">
              {t("auth.login.divider")}
            </span>
            <span className="w-full border-t border-[var(--color-hairline)]" />
          </div>
        </>
      ) : null}

      <form
        {...validation.formProps}
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        className="flex flex-col gap-5"
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor="login-email" className="text-sm font-medium text-[var(--color-primary)]">
            {t("auth.login.emailLabel")}
          </label>
          <span id="login-email-hint" className="text-xs text-[var(--color-secondary)]">
            {t("auth.login.emailHint")}
          </span>
          <input
            id="login-email"
            name="email"
            type="email"
            pattern={STRICT_EMAIL_HTML_PATTERN}
            autoComplete="username"
            spellCheck={false}
            enterKeyHint="next"
            required
            aria-invalid={validation.ariaInvalid("login-email")}
            aria-describedby={validation.describedBy(
              "login-email",
              "login-email-error",
              "login-email-hint",
            )}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="jp-input"
          />
          <FieldError id="login-email-error" message={t("forms.validation.emailInvalid")} />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="login-password"
              className="text-sm font-medium text-[var(--color-primary)]"
            >
              {t("auth.login.passwordLabel")}
            </label>
            <Link
              href="/redefinir-senha"
              className="text-xs font-medium text-[var(--color-brand-accent)] underline underline-offset-4 hover:text-[var(--color-brand-primary)]"
            >
              {t("auth.login.forgotPassword")}
            </Link>
          </div>
          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
            enterKeyHint="done"
            required
            aria-invalid={validation.ariaInvalid("login-password")}
            aria-describedby={validation.describedBy("login-password", "login-password-error")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            showLabel={t("auth.common.showPassword")}
            hideLabel={t("auth.common.hidePassword")}
            showAriaLabel={t("auth.common.showPasswordAria")}
            hideAriaLabel={t("auth.common.hidePasswordAria")}
          />
          <FieldError id="login-password-error" message={t("forms.validation.passwordRequired")} />
        </div>

        <TurnstileField siteKey={turnstileSiteKey} onTokenChange={setTurnstileToken} />

        <Button
          type="submit"
          size="lg"
          loading={submitting}
          loadingText={t("auth.login.submitting")}
          className="w-full"
        >
          {t("auth.login.submit")}
        </Button>
      </form>

      <p className="border-t border-[var(--color-hairline)] pt-4 text-center text-sm text-[var(--color-secondary)]">
        {t("auth.login.noAccount")}{" "}
        <Link
          href={nextPath ? `/cadastro?next=${encodeURIComponent(nextPath)}` : "/cadastro"}
          className="font-medium text-[var(--color-brand-primary)] underline underline-offset-4"
        >
          {t("auth.login.createAccountLink")}
        </Link>
      </p>
    </div>
  );
}
