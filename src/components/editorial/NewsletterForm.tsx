"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { FieldError } from "@/components/ui/FieldError";
import { STRICT_EMAIL_HTML_PATTERN } from "@/components/ui/form-validation";
import { useFieldValidation } from "@/components/ui/use-field-validation";
import { useTranslateKey } from "@/i18n/translate-key";

export interface NewsletterFormProps {
  /** Idioma do visitante (enviado no payload e usado pelo e-mail de confirmação). */
  readonly locale: "pt" | "it";
  /** Origem do formulário (`footer` ou `page`) — gravada em `newsletter_subscribers.source`. */
  readonly source: string;
  /** Variante compacta (rodapé): sem o texto de privacidade e com botão ao lado do campo. */
  readonly compact?: boolean;
}

/**
 * Formulário público de inscrição na newsletter (double opt-in — `POST /api/newsletter/subscribe`).
 * Usado no rodapé (`SiteFooter`) e na página `/newsletter`; mostra estados de sucesso
 * (e-mail de confirmação enviado) e de erro (mensagem da API traduzida por `messageKey`),
 * com validação acessível nativa (`useFieldValidation` + `FieldError`).
 *
 * @param props Idioma, origem, variante compacta.
 * @returns Formulário de e-mail ou o chamado de sucesso após o envio.
 * @throws Nunca lança — falhas de rede/API viram chamado de erro.
 * @example
 * <NewsletterForm locale="pt" source="footer" compact />
 */
export function NewsletterForm({ locale, source, compact = false }: NewsletterFormProps) {
  const t = useTranslations();
  const translateKey = useTranslateKey();
  const validation = useFieldValidation();

  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validation.validateSubmit(event.currentTarget)) {
      return;
    }
    setSubmitting(true);
    setErrorKey(null);
    try {
      const res = await fetch("/api/newsletter/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, locale, source }),
      });
      const data = (await res.json().catch(() => null)) as {
        readonly error?: { readonly messageKey?: string };
      } | null;
      if (!res.ok) {
        setErrorKey(data?.error?.messageKey ?? "errors.generic");
        return;
      }
      setSent(true);
      setEmail("");
      validation.reset();
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <EditorialCallout tone="success" role="status" title={t("newsletter.successTitle")}>
        {t("newsletter.successBody")}
      </EditorialCallout>
    );
  }

  return (
    <form
      {...validation.formProps}
      noValidate
      aria-label={t("newsletter.formAriaLabel")}
      onSubmit={(event) => void handleSubmit(event)}
      className="flex flex-col gap-3"
    >
      {errorKey ? (
        <EditorialCallout tone="danger" role="alert">
          {translateKey(errorKey)}
        </EditorialCallout>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="newsletter-email"
          className="text-meta font-medium text-[var(--color-primary)]"
        >
          {t("newsletter.emailLabel")}
        </label>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <input
            id="newsletter-email"
            name="email"
            type="email"
            pattern={STRICT_EMAIL_HTML_PATTERN}
            autoComplete="email"
            spellCheck={false}
            required
            placeholder={t("newsletter.emailPlaceholder")}
            aria-invalid={validation.ariaInvalid("newsletter-email")}
            aria-describedby={validation.describedBy("newsletter-email", "newsletter-email-error")}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="jp-input sm:flex-1"
          />
          <Button
            type="submit"
            size="md"
            loading={submitting}
            loadingText={t("newsletter.submitting")}
            className="shrink-0"
          >
            {t("newsletter.submit")}
          </Button>
        </div>
        <FieldError id="newsletter-email-error" message={t("forms.validation.emailInvalid")} />
      </div>

      {!compact ? (
        <p className="text-meta leading-5 text-[var(--color-secondary)]">
          {t("newsletter.privacyNote")}
        </p>
      ) : null}
    </form>
  );
}
