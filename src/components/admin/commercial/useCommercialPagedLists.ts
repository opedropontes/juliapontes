"use client";

import { useMemo, useState } from "react";
import {
  buildPagedListUrl,
  useAdminPagedList,
  useDebouncedValue,
  type AdminPagedListHook,
} from "@/components/admin/ui";
import type {
  AdminContactMessageRecord,
  AdminOrderSummary,
  AdminPagedResult,
  AdminStudentRecord,
} from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";

export interface UseCommercialPagedListsInput {
  readonly locale: SupportedLocale;
  readonly initialStudentsPage: AdminPagedResult<AdminStudentRecord>;
  readonly initialOrdersPage: AdminPagedResult<AdminOrderSummary>;
  readonly initialContactsPage: AdminPagedResult<AdminContactMessageRecord>;
}

export interface CommercialPagedListsState {
  readonly studentsList: AdminPagedListHook<AdminStudentRecord>;
  readonly searchStudents: string;
  readonly setSearchStudents: (value: string) => void;
  readonly studentPage: number;
  readonly setStudentPage: (page: number) => void;
  readonly studentPageSize: number;
  readonly setStudentPageSize: (pageSize: number) => void;
  readonly ordersList: AdminPagedListHook<AdminOrderSummary>;
  readonly orderSearch: string;
  readonly setOrderSearch: (value: string) => void;
  readonly orderStatusFilter: string;
  readonly setOrderStatusFilter: (value: string) => void;
  readonly orderPage: number;
  readonly setOrderPage: (page: number) => void;
  readonly orderPageSize: number;
  readonly setOrderPageSize: (pageSize: number) => void;
  readonly contactsList: AdminPagedListHook<AdminContactMessageRecord>;
  readonly contactSearch: string;
  readonly setContactSearch: (value: string) => void;
  readonly contactPage: number;
  readonly setContactPage: (page: number) => void;
  readonly contactPageSize: number;
  readonly setContactPageSize: (pageSize: number) => void;
}

/**
 * Estado das três listagens paginadas do Comercial (alunos, pedidos e mensagens) com busca
 * debounced e paginação no servidor — extraído do orquestrador `AdminCommercialClient`
 * para mantê-lo dentro do orçamento de linhas (DT-07).
 *
 * @param input Locale e páginas iniciais carregadas pelo Server Component.
 * @returns Listas (`useAdminPagedList`) e controles de busca/filtro/página de cada aba.
 * @throws Nunca lança.
 * @example
 * const lists = useCommercialPagedLists({ locale, initialStudentsPage, initialOrdersPage, initialContactsPage });
 * lists.studentsList.reload();
 */
export function useCommercialPagedLists({
  locale,
  initialStudentsPage,
  initialOrdersPage,
  initialContactsPage,
}: UseCommercialPagedListsInput): CommercialPagedListsState {
  const [searchStudents, setSearchStudents] = useState("");
  const [studentPage, setStudentPage] = useState(1);
  const [studentPageSize, setStudentPageSize] = useState(initialStudentsPage.pageSize);
  const studentsQuery = useDebouncedValue(searchStudents.trim(), 250);
  const studentsUrl = useMemo(
    () =>
      buildPagedListUrl("/api/admin/students", {
        locale,
        q: studentsQuery,
        page: studentPage,
        pageSize: studentPageSize,
      }),
    [locale, studentsQuery, studentPage, studentPageSize],
  );
  const studentsList = useAdminPagedList(initialStudentsPage, studentsUrl);

  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("");
  const [orderPage, setOrderPage] = useState(1);
  const [orderPageSize, setOrderPageSize] = useState(initialOrdersPage.pageSize);
  const ordersQuery = useDebouncedValue(orderSearch.trim(), 250);
  const ordersUrl = useMemo(
    () =>
      buildPagedListUrl("/api/admin/orders", {
        q: ordersQuery,
        status: orderStatusFilter,
        page: orderPage,
        pageSize: orderPageSize,
      }),
    [ordersQuery, orderStatusFilter, orderPage, orderPageSize],
  );
  const ordersList = useAdminPagedList(initialOrdersPage, ordersUrl);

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

  return {
    studentsList,
    searchStudents,
    setSearchStudents,
    studentPage,
    setStudentPage,
    studentPageSize,
    setStudentPageSize,
    ordersList,
    orderSearch,
    setOrderSearch,
    orderStatusFilter,
    setOrderStatusFilter,
    orderPage,
    setOrderPage,
    orderPageSize,
    setOrderPageSize,
    contactsList,
    contactSearch,
    setContactSearch,
    contactPage,
    setContactPage,
    contactPageSize,
    setContactPageSize,
  };
}
