"use client";

import { Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  AdminActionLink,
  AdminListToolbar,
  AdminPagination,
  EmptyStateCard,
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
 * Aba "Mensagens" de `/admin/comercial`: inbox paginado das mensagens de contato com busca.
 * Os dados e controles de paginação vivem no orquestrador (`useAdminPagedList`).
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

  const filteredContacts = contactsList.data.items;
  const formatShortDate = (iso: string) => formatAdminShortDate(iso, locale);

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
                  <li key={msg.id} className="flex flex-col gap-3 p-5 sm:p-6">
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
                      <AdminActionLink
                        href={`mailto:${encodeURIComponent(msg.email)}?subject=${encodeURIComponent(`Re: ${msg.subject}`)}`}
                        icon={<Mail className="h-3.5 w-3.5" />}
                        label={t("adminStudio.replyByEmailCta")}
                        tooltip={`${t("adminStudio.replyByEmailCta")}: ${msg.email}`}
                      />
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
