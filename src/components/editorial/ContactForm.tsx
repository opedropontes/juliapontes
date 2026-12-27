"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { FieldError } from "@/components/ui/FieldError";
import { STRICT_EMAIL_HTML_PATTERN } from "@/components/ui/form-validation";
import { TurnstileField } from "@/components/ui/TurnstileField";
import { useFieldValidation } from "@/components/ui/use-field-validation";

export interface ContactFormProps {
  readonly locale: "pt" | "it";
  readonly turnstileSiteKey: string | null;
}

export function ContactForm({ locale, turnstileSiteKey }: ContactFormProps) {
  const t = useTranslations();
  const validation = useFieldValidation();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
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
    if (!validation.validateSubmit(event.currentTarget)) {
      return;
    }
    setSubmitting(true);
    setErrorKey(null);

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          locale,
          subject,
          message,
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      });
      const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
      if (!res.ok) {
        setErrorKey(data.error?.messageKey ?? "errors.generic");
        return;
      }

      setSent(true);
      setName("");
      setEmail("");
      setSubject("");
      setMessage("");
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <EditorialCallout tone="success" role="status" title={t("contact.successTitle")}>
        {t("contact.successBody")}
      </EditorialCallout>
    );
  }

  return (
    <form
      {...validation.formProps}
      noValidate
      onSubmit={(e) => void handleSubmit(e)}
      className="flex flex-col gap-5"
    >
      {errorKey ? (
        <EditorialCallout tone="danger" role="alert">
          {translateKey(errorKey)}
        </EditorialCallout>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="contact-name" className="text-sm font-medium text-[var(--color-primary)]">
          {t("contact.nameLabel")}
        </label>
        <input
          id="contact-name"
          name="name"
          type="text"
          autoComplete="name"
          minLength={2}
          maxLength={120}
          required
          aria-invalid={validation.ariaInvalid("contact-name")}
          aria-describedby={validation.describedBy("contact-name", "contact-name-error")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="jp-input"
        />
        <FieldError id="contact-name-error" message={t("forms.validation.nameInvalid")} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="contact-email" className="text-sm font-medium text-[var(--color-primary)]">
          {t("contact.emailLabel")}
        </label>
        <input
          id="contact-email"
          name="email"
          type="email"
          pattern={STRICT_EMAIL_HTML_PATTERN}
          autoComplete="email"
          spellCheck={false}
          required
          aria-invalid={validation.ariaInvalid("contact-email")}
          aria-describedby={validation.describedBy("contact-email", "contact-email-error")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="jp-input"
        />
        <FieldError id="contact-email-error" message={t("forms.validation.emailInvalid")} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="contact-subject"
          className="text-sm font-medium text-[var(--color-primary)]"
        >
          {t("contact.subjectLabel")}
        </label>
        <input
          id="contact-subject"
          name="subject"
          type="text"
          minLength={3}
          maxLength={140}
          required
          placeholder={t("contact.subjectPlaceholder")}
          aria-invalid={validation.ariaInvalid("contact-subject")}
          aria-describedby={validation.describedBy("contact-subject", "contact-subject-error")}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="jp-input"
        />
        <FieldError id="contact-subject-error" message={t("forms.validation.subjectInvalid")} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="contact-message"
          className="text-sm font-medium text-[var(--color-primary)]"
        >
          {t("contact.messageLabel")}
        </label>
        <span id="contact-message-hint" className="text-xs text-[var(--color-secondary)]">
          {t("contact.messageHint")}
        </span>
        <textarea
          id="contact-message"
          name="message"
          rows={5}
          minLength={10}
          maxLength={2000}
          required
          aria-invalid={validation.ariaInvalid("contact-message")}
          aria-describedby={validation.describedBy(
            "contact-message",
            "contact-message-error",
            "contact-message-hint",
          )}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="jp-input"
        />
        <FieldError id="contact-message-error" message={t("forms.validation.messageInvalid")} />
      </div>

      <TurnstileField siteKey={turnstileSiteKey} onTokenChange={setTurnstileToken} />

      <Button
        type="submit"
        size="lg"
        loading={submitting}
        loadingText={t("contact.submitting")}
        className="w-full sm:w-fit"
      >
        {t("contact.submit")}
      </Button>
    </form>
  );
}
