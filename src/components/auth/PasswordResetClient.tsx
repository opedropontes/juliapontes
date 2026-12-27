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
import { Link } from "@/i18n/navigation";

export interface PasswordResetClientProps {
  readonly locale: "pt" | "it";
  readonly token: string | null;
  readonly turnstileSiteKey: string | null;
}

export function PasswordResetClient({
  locale,
  token,
  turnstileSiteKey,
}: PasswordResetClientProps) {
  const t = useTranslations();
  const validation = useFieldValidation();
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const translateKey = (key: string): string => {
    try {
      return t(key as never);
    } catch {
      return t("errors.generic");
    }
  };

  async function handleRequestReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validation.validateSubmit(event.currentTarget)) {
      return;
    }
    setSubmitting(true);
    setErrorKey(null);
    try {
      const res = await fetch("/api/auth/password-reset/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          locale,
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      });
      const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
      if (!res.ok) {
        setErrorKey(data.error?.messageKey ?? "errors.generic");
        return;
      }
      setDone(true);
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validation.validateSubmit(event.currentTarget)) {
      return;
    }
    if (!token) return;
    setSubmitting(true);
    setErrorKey(null);
    try {
      const res = await fetch("/api/auth/password-reset/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword }),
      });
      const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
      if (!res.ok) {
        setErrorKey(data.error?.messageKey ?? "errors.generic");
        return;
      }
      setDone(true);
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setSubmitting(false);
    }
  }

  if (token) {
    return (
      <div className="flex flex-col gap-5">
        {errorKey ? (
          <EditorialCallout tone="danger" role="alert">
            {translateKey(errorKey)}
          </EditorialCallout>
        ) : null}

        {done ? (
          <div className="flex flex-col gap-4">
            <EditorialCallout tone="success" role="status">
              {t("auth.passwordReset.confirmSuccess")}
            </EditorialCallout>
            <Link
              href="/entrar"
              className="inline-flex w-fit rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-onbrand)]"
            >
              {t("auth.passwordReset.backToLogin")}
            </Link>
          </div>
        ) : (
          <form
            {...validation.formProps}
            noValidate
            onSubmit={(e) => void handleConfirmReset(e)}
            className="flex flex-col gap-5"
          >
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="reset-new-password"
                className="text-sm font-medium text-[var(--color-primary)]"
              >
                {t("auth.passwordReset.newPasswordLabel")}
              </label>
              <ul
                id="reset-password-rules"
                className="list-disc space-y-0.5 pl-4 text-xs text-[var(--color-secondary)]"
              >
                <li>{t("auth.register.passwordRuleLength")}</li>
                <li>{t("auth.register.passwordRuleCase")}</li>
                <li>{t("auth.register.passwordRuleNumber")}</li>
              </ul>
              <PasswordInput
                id="reset-new-password"
                name="new-password"
                autoComplete="new-password"
                enterKeyHint="done"
                minLength={12}
                maxLength={128}
                pattern="(?=.*\d)(?=.*[a-z])(?=.*[A-Z]).{12,}"
                required
                aria-invalid={validation.ariaInvalid("reset-new-password")}
                aria-describedby={validation.describedBy(
                  "reset-new-password",
                  "reset-password-error",
                  "reset-password-rules",
                )}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                showLabel={t("auth.common.showPassword")}
                hideLabel={t("auth.common.hidePassword")}
                showAriaLabel={t("auth.common.showPasswordAria")}
                hideAriaLabel={t("auth.common.hidePasswordAria")}
              />
              <FieldError
                id="reset-password-error"
                message={t("forms.validation.passwordPolicy")}
              />
            </div>

            <Button
              type="submit"
              size="lg"
              loading={submitting}
              loadingText={t("auth.passwordReset.confirmSubmitting")}
              className="w-full"
            >
              {t("auth.passwordReset.confirmSubmit")}
            </Button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {errorKey ? (
        <EditorialCallout tone="danger" role="alert">
          {translateKey(errorKey)}
        </EditorialCallout>
      ) : null}

      {done ? (
        <div className="flex flex-col gap-4">
          <EditorialCallout
            tone="success"
            role="status"
            title={t("auth.passwordReset.requestSentTitle")}
          >
            {t("auth.passwordReset.requestSentBody")}
          </EditorialCallout>
          <Link
            href="/entrar"
            className="text-sm font-medium text-[var(--color-brand-accent)] underline underline-offset-4"
          >
            {t("auth.passwordReset.backToLogin")}
          </Link>
        </div>
      ) : (
        <form
          {...validation.formProps}
          noValidate
          onSubmit={(e) => void handleRequestReset(e)}
          className="flex flex-col gap-5"
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor="reset-email" className="text-sm font-medium text-[var(--color-primary)]">
              {t("auth.login.emailLabel")}
            </label>
            <input
              id="reset-email"
              name="email"
              type="email"
              pattern={STRICT_EMAIL_HTML_PATTERN}
              autoComplete="username"
              spellCheck={false}
              enterKeyHint="done"
              required
              aria-invalid={validation.ariaInvalid("reset-email")}
              aria-describedby={validation.describedBy("reset-email", "reset-email-error")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="jp-input"
            />
            <FieldError id="reset-email-error" message={t("forms.validation.emailInvalid")} />
          </div>

          <TurnstileField siteKey={turnstileSiteKey} onTokenChange={setTurnstileToken} />

          <Button
            type="submit"
            size="lg"
            loading={submitting}
            loadingText={t("auth.passwordReset.requestSubmitting")}
            className="w-full"
          >
            {t("auth.passwordReset.requestSubmit")}
          </Button>
        </form>
      )}
    </div>
  );
}
