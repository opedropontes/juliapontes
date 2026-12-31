"use client";

import { User, UserCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";
import { AdminActionButton, ConfirmInlineAction, SideDrawer } from "@/components/admin/ui";
import type { SupportedLocale } from "@/domain/identity/types";
import type { LeadDetailRecord, LeadStageRecord } from "@/domain/leads/types";

export interface LeadDrawerProps {
  readonly open: boolean;
  readonly loading: boolean;
  readonly detail: LeadDetailRecord | null;
  readonly stages: readonly LeadStageRecord[];
  readonly savingNote: boolean;
  readonly converting: boolean;
  readonly deleting: boolean;
  readonly onClose: () => void;
  readonly onAddNote: (body: string) => void | Promise<void>;
  readonly onConvert: (cpf: string) => void | Promise<void>;
  readonly onDelete: () => void | Promise<void>;
}

/**
 * Formata uma data ISO no locale do Estúdio (fallback para a string crua em data inválida).
 *
 * @param iso Data em ISO 8601.
 * @param locale Locale de exibição (`pt` | `it`).
 * @returns Data/hora abreviada no fuso do navegador.
 * @throws Nunca lança.
 * @example
 * formatDateTime("2026-12-29T01:00:00.000Z", "pt");
 */
function formatDateTime(iso: string, locale: SupportedLocale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === "it" ? "it-IT" : "pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

interface LeadDrawerDetailsProps {
  readonly detail: LeadDetailRecord;
  readonly stages: readonly LeadStageRecord[];
  readonly savingNote: boolean;
  readonly converting: boolean;
  readonly deleting: boolean;
  readonly onAddNote: (body: string) => void | Promise<void>;
  readonly onConvert: (cpf: string) => void | Promise<void>;
  readonly onDelete: () => void | Promise<void>;
}

/**
 * Conteúdo do drawer de detalhe (montado por lead — o estado dos formulários reseta ao trocar).
 *
 * @param props Lead detalhado, etapas e handlers do cliente pai.
 * @returns Seções de dados pessoais, origem, status, histórico, conversão e exclusão.
 * @throws Nunca lança — erros de API são tratados pelo cliente pai.
 * @example
 * <LeadDrawerDetails detail={detail} stages={stages} onAddNote={…} onConvert={…} onDelete={…} />
 */
function LeadDrawerDetails({
  detail,
  stages,
  savingNote,
  converting,
  deleting,
  onAddNote,
  onConvert,
  onDelete,
}: LeadDrawerDetailsProps) {
  const t = useTranslations();
  const uid = useId();
  const [noteBody, setNoteBody] = useState("");
  const [cpf, setCpf] = useState("");
  const [convertError, setConvertError] = useState<string | null>(null);

  async function handleNoteSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmed = noteBody.trim();
    if (trimmed.length === 0) return;
    await onAddNote(trimmed);
    setNoteBody("");
  }

  async function handleConvertSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmed = cpf.trim();
    if (trimmed.replace(/\D/gu, "").length < 11) {
      setConvertError(t("auth.errors.cpfInvalid"));
      return;
    }
    setConvertError(null);
    await onConvert(trimmed);
  }

  const stage = stages.find((item) => item.id === detail.stageId) ?? null;

  return (
    <div className="space-y-6">
      <section aria-label={t("adminStudio.leads.drawerPersonalTitle")} className="space-y-2">
        <h3 className="text-meta font-semibold uppercase tracking-wide text-[var(--admin-text-muted)]">
          {t("adminStudio.leads.drawerPersonalTitle")}
        </h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-meta">
          <dt className="text-[var(--admin-text-muted)]">{t("adminStudio.clients.nameLabel")}</dt>
          <dd className="text-[var(--admin-text)]">{detail.name}</dd>
          <dt className="text-[var(--admin-text-muted)]">{t("adminStudio.clients.emailLabel")}</dt>
          <dd className="text-[var(--admin-text)]">{detail.email ?? "—"}</dd>
          <dt className="text-[var(--admin-text-muted)]">
            {t("adminStudio.clients.phoneDetailLabel")}
          </dt>
          <dd className="text-[var(--admin-text)]">{detail.phone ?? "—"}</dd>
          <dt className="text-[var(--admin-text-muted)]">{t("adminStudio.clients.localeLabel")}</dt>
          <dd className="text-[var(--admin-text)]">
            {detail.locale === "it"
              ? t("adminStudio.clients.localeIt")
              : t("adminStudio.clients.localePt")}
          </dd>
        </dl>
      </section>

      <section aria-label={t("adminStudio.leads.drawerSourceTitle")} className="space-y-2">
        <h3 className="text-meta font-semibold uppercase tracking-wide text-[var(--admin-text-muted)]">
          {t("adminStudio.leads.drawerSourceTitle")}
        </h3>
        <p className="text-meta text-[var(--admin-text)]">{detail.source ?? "—"}</p>
      </section>

      <section aria-label={t("adminStudio.leads.drawerStatusTitle")} className="space-y-2">
        <h3 className="text-meta font-semibold uppercase tracking-wide text-[var(--admin-text-muted)]">
          {t("adminStudio.leads.drawerStatusTitle")}
        </h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-meta">
          <dt className="text-[var(--admin-text-muted)]">{t("adminStudio.leads.leadStageLabel")}</dt>
          <dd className="text-[var(--admin-text)]">{stage?.name ?? "—"}</dd>
          <dt className="text-[var(--admin-text-muted)]">
            {t("adminStudio.leads.leadStatusNoteLabel")}
          </dt>
          <dd className="text-[var(--admin-text)]">{detail.statusNote ?? "—"}</dd>
          {detail.convertedAt ? (
            <>
              <dt className="text-[var(--admin-text-muted)]">
                {t("adminStudio.leads.convertedAtLabel")}
              </dt>
              <dd className="text-[var(--admin-text)]">
                {formatDateTime(detail.convertedAt, detail.locale)}
              </dd>
            </>
          ) : null}
        </dl>
      </section>

      <section aria-label={t("adminStudio.leads.drawerHistoryTitle")} className="space-y-3">
        <h3 className="text-meta font-semibold uppercase tracking-wide text-[var(--admin-text-muted)]">
          {t("adminStudio.leads.drawerHistoryTitle")}
        </h3>
        {detail.notes.length === 0 ? (
          <p className="text-meta text-[var(--admin-text-muted)]">
            {t("adminStudio.leads.noNotes")}
          </p>
        ) : (
          <ol className="space-y-3">
            {detail.notes.map((note) => (
              <li
                key={note.id}
                className="rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/40 p-3"
              >
                <p className="text-meta text-[var(--admin-text)]">{note.body}</p>
                <p className="mt-1 text-meta text-[var(--admin-text-muted)]">
                  {note.authorName ?? "—"} · {formatDateTime(note.createdAt, detail.locale)}
                </p>
              </li>
            ))}
          </ol>
        )}
        <form
          onSubmit={(event) => {
            void handleNoteSubmit(event);
          }}
          className="space-y-2"
        >
          <label htmlFor={`${uid}-note`} className="block text-meta font-medium text-[var(--admin-text)]">
            {t("adminStudio.leads.noteLabel")}
          </label>
          <textarea
            id={`${uid}-note`}
            rows={3}
            value={noteBody}
            onChange={(event) => setNoteBody(event.target.value)}
            placeholder={t("adminStudio.leads.notePlaceholder")}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
          />
          <AdminActionButton
            type="submit"
            variant="primary"
            icon={<span aria-hidden="true">+</span>}
            label={savingNote ? t("adminStudio.savingCta") : t("adminStudio.leads.noteSubmit")}
            tooltip={t("adminStudio.leads.noteSubmit")}
            disabled={savingNote || noteBody.trim().length === 0}
          />
        </form>
      </section>

      <section aria-label={t("adminStudio.leads.convertTitle")} className="space-y-2">
        <h3 className="text-meta font-semibold uppercase tracking-wide text-[var(--admin-text-muted)]">
          {t("adminStudio.leads.convertTitle")}
        </h3>
        {detail.convertedUserId ? (
          <p className="inline-flex items-center gap-2 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/40 p-3 text-meta text-[var(--admin-text)]">
            <UserCheck className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            <span>{t("adminStudio.leads.convertedBadge")}</span>
          </p>
        ) : (
          <form
            onSubmit={(event) => {
              void handleConvertSubmit(event);
            }}
            className="space-y-2"
          >
            <p className="text-meta text-[var(--admin-text-muted)]">
              {t("adminStudio.leads.convertIntro")}
            </p>
            <label htmlFor={`${uid}-cpf`} className="block text-meta font-medium text-[var(--admin-text)]">
              {t("adminStudio.leads.convertCpfLabel")}
            </label>
            <input
              id={`${uid}-cpf`}
              value={cpf}
              onChange={(event) => setCpf(event.target.value)}
              inputMode="numeric"
              aria-invalid={convertError ? "true" : "false"}
              aria-describedby={convertError ? `${uid}-cpf-error` : undefined}
              className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
            />
            {convertError ? (
              <p id={`${uid}-cpf-error`} role="alert" className="text-meta text-[var(--admin-alert)]">
                {convertError}
              </p>
            ) : null}
            <AdminActionButton
              type="submit"
              variant="primary"
              icon={<UserCheck className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />}
              label={converting ? t("adminStudio.savingCta") : t("adminStudio.leads.convertCta")}
              tooltip={t("adminStudio.leads.convertCta")}
              disabled={converting}
            />
          </form>
        )}
      </section>

      <div className="border-t border-[var(--admin-border)] pt-4">
        <ConfirmInlineAction
          triggerLabel={t("adminStudio.leads.deleteLeadCta")}
          triggerTooltip={t("adminStudio.leads.deleteLeadCta")}
          confirmMessage={t("adminStudio.leads.deleteLeadConfirm")}
          confirmLabel={t("adminStudio.confirmDeleteCta")}
          cancelLabel={t("adminStudio.cancelCta")}
          loading={deleting}
          onConfirm={() => {
            void onDelete();
          }}
        />
      </div>
    </div>
  );
}

/**
 * Drawer lateral de detalhe do lead: dados pessoais, "como conheceu" (`source`), status,
 * histórico de anotações (`lead_notes`), conversão em cliente/aluno (CPF obrigatório pelo
 * fluxo de Clientes) e exclusão lógica do card.
 *
 * @param props Lead carregado, etapas, estados de salvamento e handlers do cliente pai.
 * @returns `SideDrawer` com as seções do lead.
 * @throws Nunca lança — erros de API são tratados pelo cliente pai.
 * @example
 * <LeadDrawer open loading={false} detail={detail} stages={stages} onClose={…} onAddNote={…} onConvert={…} onDelete={…} />
 */
export function LeadDrawer({
  open,
  loading,
  detail,
  stages,
  savingNote,
  converting,
  deleting,
  onClose,
  onAddNote,
  onConvert,
  onDelete,
}: LeadDrawerProps) {
  const t = useTranslations();

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      title={detail?.name ?? t("adminStudio.leads.drawerTitle")}
      subtitle={detail?.email ?? undefined}
      icon={<User className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />}
      badge={
        detail?.convertedUserId ? (
          <span className="rounded-pill bg-[var(--admin-accent-soft)] px-2 py-0.5 text-meta text-[var(--admin-accent)]">
            {t("adminStudio.leads.convertedBadge")}
          </span>
        ) : undefined
      }
      closeLabel={t("adminStudio.leads.closeDrawer")}
    >
      {loading || !detail ? (
        <p className="text-meta text-[var(--admin-text-muted)]">
          {t("adminStudio.leads.drawerLoading")}
        </p>
      ) : (
        <LeadDrawerDetails
          key={detail.id}
          detail={detail}
          stages={stages}
          savingNote={savingNote}
          converting={converting}
          deleting={deleting}
          onAddNote={onAddNote}
          onConvert={onConvert}
          onDelete={onDelete}
        />
      )}
    </SideDrawer>
  );
}
