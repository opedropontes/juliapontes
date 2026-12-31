"use client";

import { useId, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { AdminActionButton } from "@/components/admin/ui";
import type { LeadStageRecord } from "@/domain/leads/types";
import type { SupportedLocale } from "@/domain/identity/types";

/** Valores do formulário de criação de lead (strings vazias viram `null` no envio). */
export interface NewLeadInput {
  readonly name: string;
  readonly email: string | null;
  readonly phone: string | null;
  readonly source: string | null;
  readonly statusNote: string | null;
  readonly locale: SupportedLocale;
  readonly stageId: string;
}

export interface NewLeadFormProps {
  readonly stages: readonly LeadStageRecord[];
  readonly initialStageId: string;
  readonly saving: boolean;
  readonly onSubmit: (input: NewLeadInput) => void | Promise<void>;
  readonly onCancel: () => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const PHONE_PATTERN = /^\+?[0-9 ()-]{8,20}$/u;

/**
 * Formulário inline de novo lead do kanban (`/admin/comercial/leads`).
 * Valida nome/e-mail/telefone na própria tela e envia `null` para campos vazios.
 *
 * @param props Etapas disponíveis, etapa inicial, estado de salvamento e handlers.
 * @returns Formulário acessível com os campos pessoais, origem, status e etapa.
 * @throws Nunca lança — erros de API são tratados pelo cliente pai.
 * @example
 * <NewLeadForm stages={stages} initialStageId={stages[0].id} saving={saving} onSubmit={handleCreate} onCancel={close} />
 */
export function NewLeadForm({
  stages,
  initialStageId,
  saving,
  onSubmit,
  onCancel,
}: NewLeadFormProps) {
  const t = useTranslations();
  const uid = useId();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [source, setSource] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [locale, setLocale] = useState<SupportedLocale>("pt");
  const [stageId, setStageId] = useState(initialStageId);
  const [errors, setErrors] = useState<{
    readonly name?: string;
    readonly email?: string;
    readonly phone?: string;
  }>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const next: { name?: string; email?: string; phone?: string } = {};
    const nameTrim = name.trim();
    const emailTrim = email.trim();
    const phoneTrim = phone.trim();
    if (nameTrim.length < 2) next.name = t("adminStudio.leads.leadErrors.nameRequired");
    if (emailTrim.length > 0 && !EMAIL_PATTERN.test(emailTrim)) {
      next.email = t("adminStudio.leads.leadErrors.emailInvalid");
    }
    if (phoneTrim.length > 0 && !PHONE_PATTERN.test(phoneTrim)) {
      next.phone = t("adminStudio.leads.leadErrors.phoneInvalid");
    }
    setErrors(next);
    if (next.name || next.email || next.phone) return;
    await onSubmit({
      name: nameTrim,
      email: emailTrim.length > 0 ? emailTrim : null,
      phone: phoneTrim.length > 0 ? phoneTrim : null,
      source: source.trim().length > 0 ? source.trim() : null,
      statusNote: statusNote.trim().length > 0 ? statusNote.trim() : null,
      locale,
      stageId,
    });
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      className="space-y-4 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5"
    >
      <h2 className="text-block font-semibold text-[var(--admin-text)]">
        {t("adminStudio.leads.newLeadTitle")}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-name`} className="text-meta font-medium text-[var(--admin-text)]">
            {t("adminStudio.leads.leadNameLabel")}
          </label>
          <input
            id={`${uid}-name`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={errors.name ? "true" : "false"}
            aria-describedby={errors.name ? `${uid}-name-error` : undefined}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
          />
          {errors.name ? (
            <p id={`${uid}-name-error`} role="alert" className="text-meta text-[var(--admin-alert)]">
              {errors.name}
            </p>
          ) : null}
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-email`} className="text-meta font-medium text-[var(--admin-text)]">
            {t("adminStudio.leads.leadEmailLabel")}
          </label>
          <input
            id={`${uid}-email`}
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={errors.email ? "true" : "false"}
            aria-describedby={errors.email ? `${uid}-email-error` : undefined}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
          />
          {errors.email ? (
            <p id={`${uid}-email-error`} role="alert" className="text-meta text-[var(--admin-alert)]">
              {errors.email}
            </p>
          ) : null}
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-phone`} className="text-meta font-medium text-[var(--admin-text)]">
            {t("adminStudio.leads.leadPhoneLabel")}
          </label>
          <input
            id={`${uid}-phone`}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            aria-invalid={errors.phone ? "true" : "false"}
            aria-describedby={errors.phone ? `${uid}-phone-error` : undefined}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
          />
          {errors.phone ? (
            <p id={`${uid}-phone-error`} role="alert" className="text-meta text-[var(--admin-alert)]">
              {errors.phone}
            </p>
          ) : null}
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-source`} className="text-meta font-medium text-[var(--admin-text)]">
            {t("adminStudio.leads.leadSourceLabel")}
          </label>
          <input
            id={`${uid}-source`}
            value={source}
            onChange={(event) => setSource(event.target.value)}
            placeholder={t("adminStudio.leads.leadSourcePlaceholder")}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-stage`} className="text-meta font-medium text-[var(--admin-text)]">
            {t("adminStudio.leads.leadStageLabel")}
          </label>
          <select
            id={`${uid}-stage`}
            value={stageId}
            onChange={(event) => setStageId(event.target.value)}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
          >
            {stages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-locale`} className="text-meta font-medium text-[var(--admin-text)]">
            {t("adminStudio.leads.leadLocaleLabel")}
          </label>
          <select
            id={`${uid}-locale`}
            value={locale}
            onChange={(event) => setLocale(event.target.value === "it" ? "it" : "pt")}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
          >
            <option value="pt">{t("adminStudio.clients.localePt")}</option>
            <option value="it">{t("adminStudio.clients.localeIt")}</option>
          </select>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor={`${uid}-note`} className="text-meta font-medium text-[var(--admin-text)]">
            {t("adminStudio.leads.leadStatusNoteLabel")}
          </label>
          <textarea
            id={`${uid}-note`}
            rows={2}
            value={statusNote}
            onChange={(event) => setStatusNote(event.target.value)}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <AdminActionButton
          type="submit"
          variant="primary"
          icon={<span aria-hidden="true">+</span>}
          label={saving ? t("adminStudio.savingCta") : t("adminStudio.leads.leadSubmit")}
          tooltip={t("adminStudio.leads.leadSubmit")}
          disabled={saving}
        />
        <AdminActionButton
          type="button"
          variant="ghost"
          icon={<span aria-hidden="true">×</span>}
          label={t("adminStudio.cancelCta")}
          tooltip={t("adminStudio.cancelCta")}
          onClick={onCancel}
        />
      </div>
    </form>
  );
}
