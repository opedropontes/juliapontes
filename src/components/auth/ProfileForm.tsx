"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";

export interface ProfileFormProps {
  readonly initial: {
    readonly name: string;
    readonly email: string;
    readonly contactEmail: string | null;
    readonly phone: string | null;
    readonly hasCpf?: boolean;
  };
}

/**
 * Formulário de perfil de contato da tela `/conta` (alunos e usuários gratuitos):
 * nome, e-mail de contato e telefone. Envia `PATCH /api/account/profile`.
 */
export function ProfileForm({ initial }: ProfileFormProps) {
  const t = useTranslations();
  const [name, setName] = useState(initial.name);
  const [contactEmail, setContactEmail] = useState(initial.contactEmail ?? "");
  const [phone, setPhone] = useState(initial.phone ?? "");
  const [cpf, setCpf] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setSaved(false);
    setErrorKey(null);
    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          contactEmail: contactEmail.trim() === "" ? null : contactEmail.trim(),
          phone: phone.trim() === "" ? null : phone.trim(),
          ...(cpf.trim() !== "" ? { cpf: cpf.trim() } : {}),
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          readonly error?: { readonly messageKey?: string };
        } | null;
        setErrorKey(data?.error?.messageKey ?? "errors.generic");
        return;
      }
      setSaved(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="profile-form-title"
      className="flex flex-col gap-4 border-b border-[var(--color-hairline)] pb-6"
    >
      <div className="space-y-1">
        <h2 id="profile-form-title" className="text-block font-semibold text-[var(--color-primary)]">
          {t("auth.account.profile.title")}
        </h2>
        <p className="text-body text-[var(--color-secondary)]">
          {t("auth.account.profile.subtitle")}
        </p>
      </div>

      <form
        noValidate
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="profile-name"
            className="text-body font-medium text-[var(--color-primary)]"
          >
            {t("auth.account.profile.nameLabel")}
          </label>
          <span id="profile-name-hint" className="text-meta text-[var(--color-secondary)]">
            {t("auth.account.profile.nameHint")}
          </span>
          <input
            id="profile-name"
            name="name"
            type="text"
            autoComplete="name"
            minLength={2}
            maxLength={120}
            required
            aria-describedby="profile-name-hint"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="jp-input"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-body font-medium text-[var(--color-primary)]">
            {t("auth.account.profile.loginEmailLabel")}
          </span>
          <p className="text-body text-[var(--color-secondary)]">{initial.email}</p>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="profile-contact-email"
            className="text-body font-medium text-[var(--color-primary)]"
          >
            {t("auth.account.profile.contactEmailLabel")}
          </label>
          <span id="profile-contact-email-hint" className="text-meta text-[var(--color-secondary)]">
            {t("auth.account.profile.contactEmailHint")}
          </span>
          <input
            id="profile-contact-email"
            name="contactEmail"
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={180}
            aria-describedby="profile-contact-email-hint"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            className="jp-input"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="profile-phone"
            className="text-body font-medium text-[var(--color-primary)]"
          >
            {t("auth.account.profile.phoneLabel")}
          </label>
          <span id="profile-phone-hint" className="text-meta text-[var(--color-secondary)]">
            {t("auth.account.profile.phoneHint")}
          </span>
          <input
            id="profile-phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={20}
            aria-describedby="profile-phone-hint"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="jp-input"
          />
        </div>

        {initial.hasCpf ? (
          <p className="text-meta text-[var(--color-secondary)]">
            {t("auth.account.profile.cpfSavedNotice")}
          </p>
        ) : (
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="profile-cpf"
              className="text-body font-medium text-[var(--color-primary)]"
            >
              {t("auth.account.profile.cpfLabel")}
            </label>
            <span id="profile-cpf-hint" className="text-meta text-[var(--color-secondary)]">
              {t("auth.account.profile.cpfHint")}
            </span>
            <input
              id="profile-cpf"
              name="cpf"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              minLength={11}
              maxLength={14}
              required
              aria-describedby="profile-cpf-hint"
              value={cpf}
              onChange={(e) => setCpf(e.target.value)}
              className="jp-input tabular-nums"
            />
          </div>
        )}

        {errorKey ? (
          <p role="alert" className="text-meta text-[var(--color-danger-text)]">
            {t(errorKey)}
          </p>
        ) : null}
        {saved ? (
          <p role="status" className="text-meta text-[var(--color-success-text)]">
            {t("auth.account.profile.savedSuccess")}
          </p>
        ) : null}

        <div>
          <Button type="submit" loading={saving} loadingText={t("auth.account.profile.savingCta")}>
            {t("auth.account.profile.saveCta")}
          </Button>
        </div>
      </form>
    </section>
  );
}
