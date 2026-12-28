"use client";

import { useTranslations } from "next-intl";
import { useTranslateKey } from "@/i18n/translate-key";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { FieldError } from "@/components/ui/FieldError";
import { STRICT_EMAIL_HTML_PATTERN } from "@/components/ui/form-validation";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { TurnstileField } from "@/components/ui/TurnstileField";
import { useFieldValidation } from "@/components/ui/use-field-validation";
import { isValidCpfOrCnpj } from "@/domain/billing/cpf-cnpj";
import {
  ADULT_AGE_YEARS,
  MINIMUM_ACCOUNT_AGE_YEARS,
  calculateAgeYears,
} from "@/domain/identity/age-policy";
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
  const validation = useFieldValidation();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [cpf, setCpf] = useState("");
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [guardianName, setGuardianName] = useState("");
  const [guardianEmail, setGuardianEmail] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  // Gate de idade (LGPD art. 14): a autoridade é o servidor (`assessRegistrationAge`), mas a UI
  // oculta/exige o bloco de responsável conforme a data informada para orientar o preenchimento.
  const ageYears = birthDate ? calculateAgeYears(birthDate, new Date()) : null;
  const isBelowMinimumAge = ageYears !== null && ageYears < MINIMUM_ACCOUNT_AGE_YEARS;
  const requiresGuardianConsent =
    ageYears !== null && ageYears >= MINIMUM_ACCOUNT_AGE_YEARS && ageYears < ADULT_AGE_YEARS;

  const translateKey = useTranslateKey();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validation.validateSubmit(event.currentTarget)) {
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
          birthDate,
          cpf,
          ...(requiresGuardianConsent ? { guardianConsent, guardianName, guardianEmail } : {}),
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
            className="inline-flex w-full items-center justify-center gap-2 rounded-sm border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-2.5 text-body font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
          >
            <span>{t("auth.login.googleCta")}</span>
          </a>

          <div className="relative flex items-center justify-center">
            <span className="w-full border-t border-[var(--color-hairline)]" />
            <span className="bg-[var(--color-surface)] px-3 text-meta text-[var(--color-secondary)]">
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
          <label htmlFor="register-name" className="text-body font-medium text-[var(--color-primary)]">
            {t("auth.register.nameLabel")}
          </label>
          <span id="register-name-hint" className="text-meta text-[var(--color-secondary)]">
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
            aria-invalid={validation.ariaInvalid("register-name")}
            aria-describedby={validation.describedBy(
              "register-name",
              "register-name-error",
              "register-name-hint",
            )}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="jp-input"
          />
          <FieldError id="register-name-error" message={t("forms.validation.nameInvalid")} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="register-cpf" className="text-body font-medium text-[var(--color-primary)]">
            {t("auth.register.cpfLabel")}
          </label>
          <span id="register-cpf-hint" className="text-meta text-[var(--color-secondary)]">
            {t("auth.register.cpfHint")}
          </span>
          <input
            id="register-cpf"
            name="cpf"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            minLength={11}
            maxLength={14}
            required
            aria-invalid={validation.ariaInvalid("register-cpf")}
            aria-describedby={validation.describedBy("register-cpf", "register-cpf-error", "register-cpf-hint")}
            value={cpf}
            onInput={(e) => {
              const el = e.currentTarget;
              const trimmed = el.value.trim();
              el.setCustomValidity(trimmed.length > 0 && !isValidCpfOrCnpj(trimmed) ? "cpf-invalido" : "");
              validation.syncField(el);
            }}
            onChange={(e) => setCpf(e.target.value)}
            className="jp-input tabular-nums"
          />
          <FieldError id="register-cpf-error" message={t("forms.validation.cpfCnpjInvalid")} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="register-birth-date"
            className="text-body font-medium text-[var(--color-primary)]"
          >
            {t("auth.register.birthDateLabel")}
          </label>
          <span id="register-birth-date-hint" className="text-meta text-[var(--color-secondary)]">
            {t("auth.register.birthDateHint")}
          </span>
          <input
            id="register-birth-date"
            name="birthDate"
            type="date"
            autoComplete="bday"
            enterKeyHint="next"
            required
            aria-describedby={validation.describedBy(
              "register-birth-date",
              "register-birth-date-error",
              "register-birth-date-hint",
              isBelowMinimumAge ? "register-birth-date-min-age" : undefined,
            )}
            aria-invalid={
              validation.ariaInvalid("register-birth-date") ?? (isBelowMinimumAge || undefined)
            }
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
            className="jp-input"
          />
          <FieldError id="register-birth-date-error" message={t("forms.validation.birthDateInvalid")} />
          {isBelowMinimumAge ? (
            <p
              id="register-birth-date-min-age"
              className="text-meta text-[var(--color-danger-text)]"
              role="alert"
            >
              {t("auth.register.minimumAgeNotice")}
            </p>
          ) : null}
        </div>

        {requiresGuardianConsent ? (
          <fieldset className="flex flex-col gap-3 rounded-sm border border-[var(--color-hairline)] p-4">
            <legend className="px-1 text-body font-semibold text-[var(--color-primary)]">
              {t("auth.register.guardianLegend")}
            </legend>
            <p id="register-guardian-hint" className="text-meta text-[var(--color-secondary)]">
              {t("auth.register.guardianHint")}
            </p>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="register-guardian-name"
                className="text-body font-medium text-[var(--color-primary)]"
              >
                {t("auth.register.guardianNameLabel")}
              </label>
              <input
                id="register-guardian-name"
                name="guardianName"
                type="text"
                autoComplete="off"
                enterKeyHint="next"
                minLength={2}
                maxLength={120}
                required
                aria-invalid={validation.ariaInvalid("register-guardian-name")}
                aria-describedby={validation.describedBy(
                  "register-guardian-name",
                  "register-guardian-name-error",
                  "register-guardian-hint",
                )}
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
                className="jp-input"
              />
              <FieldError
                id="register-guardian-name-error"
                message={t("forms.validation.guardianNameInvalid")}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="register-guardian-email"
                className="text-body font-medium text-[var(--color-primary)]"
              >
                {t("auth.register.guardianEmailLabel")}
              </label>
              <input
                id="register-guardian-email"
                name="guardianEmail"
                type="email"
                pattern={STRICT_EMAIL_HTML_PATTERN}
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="next"
                required
                aria-invalid={validation.ariaInvalid("register-guardian-email")}
                aria-describedby={validation.describedBy(
                  "register-guardian-email",
                  "register-guardian-email-error",
                  "register-guardian-hint",
                )}
                value={guardianEmail}
                onChange={(e) => setGuardianEmail(e.target.value)}
                className="jp-input"
              />
              <FieldError
                id="register-guardian-email-error"
                message={t("forms.validation.guardianEmailInvalid")}
              />
            </div>

            <div className="jp-checkbox-field flex flex-col gap-2">
              <label className="flex cursor-pointer items-start gap-2.5 text-body text-[var(--color-primary)]">
                <input
                  id="register-guardian-consent"
                  type="checkbox"
                  name="guardianConsent"
                  required
                  aria-invalid={validation.ariaInvalid("register-guardian-consent")}
                  aria-describedby={validation.describedBy(
                    "register-guardian-consent",
                    "register-guardian-consent-error",
                  )}
                  checked={guardianConsent}
                  onChange={(e) => setGuardianConsent(e.target.checked)}
                  className="mt-1 h-4 w-4 shrink-0"
                />
                <span>{t("auth.register.guardianConsentLabel")}</span>
              </label>
              <FieldError
                id="register-guardian-consent-error"
                message={t("forms.validation.guardianConsentRequired")}
              />
            </div>
          </fieldset>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="register-email"
            className="text-body font-medium text-[var(--color-primary)]"
          >
            {t("auth.register.emailLabel")}
          </label>
          <span id="register-email-hint" className="text-meta text-[var(--color-secondary)]">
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
            aria-invalid={validation.ariaInvalid("register-email")}
            aria-describedby={validation.describedBy(
              "register-email",
              "register-email-error",
              "register-email-hint",
            )}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="jp-input"
          />
          <FieldError id="register-email-error" message={t("forms.validation.emailInvalid")} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="register-password"
            className="text-body font-medium text-[var(--color-primary)]"
          >
            {t("auth.register.passwordLabel")}
          </label>
          <div id="register-password-rules" className="text-meta text-[var(--color-secondary)]">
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
            aria-invalid={validation.ariaInvalid("register-password")}
            aria-describedby={validation.describedBy(
              "register-password",
              "register-password-error",
              "register-password-rules",
            )}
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
            <label className="flex cursor-pointer items-start gap-2.5 text-body text-[var(--color-primary)]">
              <input
                id="register-accepted-terms"
                type="checkbox"
                name="acceptedTerms"
                required
                aria-invalid={validation.ariaInvalid("register-accepted-terms")}
                aria-describedby={validation.describedBy(
                  "register-accepted-terms",
                  "register-terms-error",
                )}
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0"
              />
              <span>{t("auth.register.termsLabel")}</span>
            </label>
            <FieldError id="register-terms-error" message={t("forms.validation.termsRequired")} />
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 px-0.5 text-body text-[var(--color-secondary)]">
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
          disabled={isBelowMinimumAge}
          loadingText={t("auth.register.submitting")}
          className="w-full"
        >
          {t("auth.register.submit")}
        </Button>
      </form>

      <p className="border-t border-[var(--color-hairline)] pt-4 text-center text-body text-[var(--color-secondary)]">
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
