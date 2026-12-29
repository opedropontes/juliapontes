"use client";

import { CommercialContactsPanel } from "./CommercialContactsPanel";
import {
  buildPagedListUrl,
  useAdminPagedList,
  useDebouncedValue,
} from "@/components/admin/ui";
import type { AdminContactMessageRecord, AdminPagedResult } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { useMemo, useState } from "react";

export interface CommercialContactsClientProps {
  readonly locale: SupportedLocale;
  readonly initialContactsPage: AdminPagedResult<AdminContactMessageRecord>;
}

/**
 * Cliente de `/admin/mensagens`: inbox paginado das mensagens de contato (`/api/admin/contacts`)
 * com busca debounced ao redor do `CommercialContactsPanel`.
 *
 * @param props Primeira página de mensagens pré-carregada no servidor e locale.
 * @returns `CommercialContactsPanel` com paginação no servidor.
 * @throws Nunca lança — falhas de rede viram `error: true` na lista.
 * @example
 * <CommercialContactsClient locale="pt" initialContactsPage={page} />
 */
export function CommercialContactsClient({
  locale,
  initialContactsPage,
}: CommercialContactsClientProps) {
  const [contactSearch, setContactSearch] = useState("");
  const [contactPage, setContactPage] = useState(1);
  const [contactPageSize, setContactPageSize] = useState(initialContactsPage.pageSize);
  const contactsQuery = useDebouncedValue(contactSearch.trim(), 250);
  const contactsUrl = useMemo(
    () =>
      buildPagedListUrl("/api/admin/contacts", {
        q: contactsQuery,
        page: contactPage,
        pageSize: contactPageSize,
      }),
    [contactsQuery, contactPage, contactPageSize],
  );
  const contactsList = useAdminPagedList(initialContactsPage, contactsUrl);

  return (
    <CommercialContactsPanel
      contactsList={contactsList}
      contactSearch={contactSearch}
      setContactSearch={setContactSearch}
      contactPage={contactPage}
      setContactPage={setContactPage}
      contactPageSize={contactPageSize}
      setContactPageSize={setContactPageSize}
      locale={locale}
    />
  );
}
