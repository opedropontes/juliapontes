"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { FieldError } from "@/components/ui/FieldError";
import {
  STRICT_EMAIL_HTML_PATTERN,
  validateFormOnSubmit,
} from "@/components/ui/form-validation";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { TurnstileField } from "@/components/ui/TurnstileField";
import { Link, useRouter } from "@/i18n/navigation";

export interface RegisterFormProps {
  readonly locale: "pt" | "it";
  readonly googleOAuthEnabled: boolean;
  readonly turnstileSiteKey: string | null;
  readonly nextPath?: string;
}

export function RegisterForm({
  locale,
  googleOAuthEnabled,
  turnstileSiteKey,
  nextPath,
}: RegisterFormProps) {
  const t = useTranslations();
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const translateKey = (key: string): string => {
    try {
      return t(key as never);
    } catch {
      return t("errors.generic");
    }
  };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateFormOnSubmit(event.currentTarget)) {
      return;
    }
    setSubmitting(true);
    setErrorKey(null);

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password,
          preferredLocale: locale,
          acceptedTerms,
          marketingOptIn,
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      });

      const data = (await response.json()) as {
        readonly error?: { readonly messageKey?: string };
      };

      if (!response.ok) {
        setErrorKey(data.error?.messageKey ?? "errors.generic");
        return;
      }

      router.push(nextPath ?? "/conta");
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

      <form noValidate onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="register-name" className="text-sm font-medium text-[var(--color-primary)]">
            {t("auth.register.nameLabel")}
          </label>
          <span id="register-name-hint" className="text-xs text-[var(--color-secondary)]">
            {t("auth.register.nameHint")}
          </span>
          <input
            id="register-name"
            name="name"
            type="text"
            autoComplete="name"
            enterKeyHint="next"
            minLength={2}
            maxLength={120}
            required
            aria-describedby="register-name-hint"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="jp-input"
          />
          <FieldError id="register-name-error" message={t("forms.validation.nameInvalid")} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="register-email"
            className="text-sm font-medium text-[var(--color-primary)]"
          >
            {t("auth.register.emailLabel")}
          </label>
          <span id="register-email-hint" className="text-xs text-[var(--color-secondary)]">
            {t("auth.register.emailHint")}
          </span>
          <input
            id="register-email"
            name="email"
            type="email"
            pattern={STRICT_EMAIL_HTML_PATTERN}
            autoComplete="username"
            spellCheck={false}
            enterKeyHint="next"
            required
            aria-describedby="register-email-hint"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="jp-input"
          />
          <FieldError id="register-email-error" message={t("forms.validation.emailInvalid")} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="register-password"
            className="text-sm font-medium text-[var(--color-primary)]"
          >
            {t("auth.register.passwordLabel")}
          </label>
          <div id="register-password-rules" className="text-xs text-[var(--color-secondary)]">
            <p className="font-medium">{t("auth.register.passwordRulesTitle")}</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              <li>{t("auth.register.passwordRuleLength")}</li>
              <li>{t("auth.register.passwordRuleCase")}</li>
              <li>{t("auth.register.passwordRuleNumber")}</li>
            </ul>
          </div>
          <PasswordInput
            id="register-password"
            name="new-password"
            autoComplete="new-password"
            enterKeyHint="done"
            minLength={12}
            maxLength={128}
            pattern="(?=.*\d)(?=.*[a-z])(?=.*[A-Z]).{12,}"
            required
            aria-describedby="register-password-rules"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            showLabel={t("auth.common.showPassword")}
            hideLabel={t("auth.common.hidePassword")}
            showAriaLabel={t("auth.common.showPasswordAria")}
            hideAriaLabel={t("auth.common.hidePasswordAria")}
          />
          <FieldError id="register-password-error" message={t("forms.validation.passwordPolicy")} />
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <div className="jp-checkbox-field flex flex-col gap-2">
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-[var(--color-primary)]">
              <input
                type="checkbox"
                name="acceptedTerms"
                required
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0"
              />
              <span>{t("auth.register.termsLabel")}</span>
            </label>
            <FieldError id="register-terms-error" message={t("forms.validation.termsRequired")} />
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 px-0.5 text-sm text-[var(--color-secondary)]">
            <input
              type="checkbox"
              name="marketingOptIn"
              checked={marketingOptIn}
              onChange={(e) => setMarketingOptIn(e.target.checked)}
              className="mt-1 h-4 w-4 shrink-0"
            />
            <span>{t("auth.register.marketingLabel")}</span>
          </label>
        </div>

        <TurnstileField siteKey={turnstileSiteKey} onTokenChange={setTurnstileToken} />

        <Button
          type="submit"
          size="lg"
          loading={submitting}
          loadingText={t("auth.register.submitting")}
          className="w-full"
        >
          {t("auth.register.submit")}
        </Button>
      </form>

      <p className="border-t border-[var(--color-hairline)] pt-4 text-center text-sm text-[var(--color-secondary)]">
        {t("auth.register.hasAccount")}{" "}
        <Link
          href={nextPath ? `/entrar?next=${encodeURIComponent(nextPath)}` : "/entrar"}
          className="font-medium text-[var(--color-brand-primary)] underline underline-offset-4"
        >
          {t("auth.register.signInLink")}
        </Link>
      </p>
    </div>
  );
}
