"use client";

import { Check, Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  AdminActionButton,
  AdminActionLink,
  AdminListToolbar,
  AdminPagination,
  EmptyStateCard,
  adminApiFetch,
  useAdminToast,
} from "@/components/admin/ui";
import type { AdminContactMessageRecord } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { AdminPagedListHook } from "@/components/admin/ui";
import { formatAdminShortDate } from "./format";

export interface CommercialContactsPanelProps {
  readonly contactsList: AdminPagedListHook<AdminContactMessageRecord>;
  readonly contactSearch: string;
  readonly setContactSearch: (value: string) => void;
  readonly contactPage: number;
  readonly setContactPage: (page: number) => void;
  readonly contactPageSize: number;
  readonly setContactPageSize: (pageSize: number) => void;
  readonly locale: SupportedLocale;
}

/**
 * Inbox de `/admin/mensagens`: mensagens de contato paginadas no servidor com busca e
 * marcar-como-lida. Os dados e controles de paginação vivem no cliente da rota
 * (`CommercialContactsClient`, via `useAdminPagedList`).
 *
 * @param props Lista paginada + controles de busca/página + locale (formatação de data).
 * @returns Seção com toolbar, lista de mensagens e paginação.
 * @throws Nunca lança.
 * @example
 * <CommercialContactsPanel contactsList={contactsList} contactSearch={contactSearch} setContactSearch={setContactSearch}
 *   contactPage={contactPage} setContactPage={setContactPage} contactPageSize={contactPageSize}
 *   setContactPageSize={setContactPageSize} locale={locale} />
 */
export function CommercialContactsPanel({
  contactsList,
  contactSearch,
  setContactSearch,
  contactPage,
  setContactPage,
  contactPageSize,
  setContactPageSize,
  locale,
}: CommercialContactsPanelProps) {
  const t = useTranslations();
  const { pushToast } = useAdminToast();
  const [busyMessageId, setBusyMessageId] = useState<string | null>(null);

  const filteredContacts = contactsList.data.items;
  const formatShortDate = (iso: string) => formatAdminShortDate(iso, locale);

  async function toggleContactRead(msg: AdminContactMessageRecord) {
    setBusyMessageId(msg.id);
    const nextRead = msg.readAt === null;
    const res = await adminApiFetch(`/api/admin/contacts/${msg.id}`, {
      method: "PATCH",
      body: { read: nextRead },
    });
    setBusyMessageId(null);
    if (!res.ok) {
      pushToast({ tone: "error", title: t(res.messageKey ?? "errors.generic") });
      return;
    }
    pushToast({
      tone: "success",
      title: t(nextRead ? "adminStudio.contacts.markedRead" : "adminStudio.contacts.markedUnread"),
    });
    contactsList.reload();
  }

  return (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={contactSearch}
            onSearchChange={(val) => {
              setContactSearch(val);
              setContactPage(1);
            }}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={contactsList.data.total}
          />
          {contactsList.error ? (
            <p
              role="alert"
              className="border-b border-[var(--admin-border)] px-4 py-2 text-meta text-[var(--admin-alert)]"
            >
              {t("errors.generic")}
            </p>
          ) : null}
          {filteredContacts.length === 0 ? (
            <EmptyStateCard
              icon={<Mail className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("adminStudio.emptyContacts")}
              description={t("adminStudio.dashboard.attentionContactsZero")}
            />
          ) : (
            <>
              <ul
                className="divide-y divide-[var(--color-hairline)]"
                aria-busy={contactsList.loading}
              >
                {filteredContacts.map((msg) => (
                  <li
                    key={msg.id}
                    data-read={msg.readAt !== null ? "true" : "false"}
                    className={`flex flex-col gap-3 p-5 sm:p-6 ${
                      msg.readAt !== null ? "" : "bg-[var(--admin-alert-soft)]/25"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="text-meta font-semibold uppercase tracking-[0.07em] text-[var(--color-brand-secondary)]">
                          {msg.subject}
                        </p>
                        <h2 className="text-block font-semibold text-[var(--color-primary)]">
                          {msg.name}
                        </h2>
                        <p className="text-meta text-[var(--color-secondary)]">
                          {msg.email} · <span className="tabular-nums">{formatShortDate(msg.createdAt)}</span>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <span
                          className={`inline-flex items-center rounded-pill px-2 py-0.5 text-meta font-semibold ${
                            msg.readAt !== null
                              ? "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                              : "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]"
                          }`}
                        >
                          {msg.readAt !== null
                            ? t("adminStudio.contacts.readBadge")
                            : t("adminStudio.contacts.unreadBadge")}
                        </span>
                        <AdminActionButton
                          icon={<Check className="h-3.5 w-3.5" />}
                          label={
                            msg.readAt !== null
                              ? t("adminStudio.contacts.markUnread")
                              : t("adminStudio.contacts.markRead")
                          }
                          tooltip={
                            msg.readAt !== null
                              ? t("adminStudio.contacts.markUnread")
                              : t("adminStudio.contacts.markRead")
                          }
                          onClick={() => {
                            void toggleContactRead(msg);
                          }}
                          disabled={busyMessageId === msg.id}
                          ariaPressed={msg.readAt !== null}
                        />
                        <AdminActionLink
                          href={`mailto:${encodeURIComponent(msg.email)}?subject=${encodeURIComponent(`Re: ${msg.subject}`)}`}
                          icon={<Mail className="h-3.5 w-3.5" />}
                          label={t("adminStudio.replyByEmailCta")}
                          tooltip={`${t("adminStudio.replyByEmailCta")}: ${msg.email}`}
                        />
                      </div>
                    </div>

                    <blockquote className="max-w-[70ch] whitespace-pre-wrap border-l-2 border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 py-2 pl-4 pr-3 text-body leading-relaxed text-[var(--admin-text)]">
                      {msg.message}
                    </blockquote>
                  </li>
                ))}
              </ul>
              <AdminPagination
                totalItems={contactsList.data.total}
                page={contactPage}
                pageSize={contactPageSize}
                onPageChange={setContactPage}
                onPageSizeChange={setContactPageSize}
              />
            </>
          )}
        </section>
  );
}
