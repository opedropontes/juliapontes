"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { buildPagedListUrl, SegmentedControl, useAdminPagedList, useDebouncedValue } from "@/components/admin/ui";
import type {
  AdminContactMessageRecord,
  AdminCouponRecord,
  AdminOfferCampaignRecord,
  AdminOrderSummary,
  AdminPagedResult,
  AdminProductCourseSummary,
  AdminStudentRecord,
  AdminCommercialRuleRecord,
} from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { CommercialCampaignsPanel } from "./commercial/CommercialCampaignsPanel";
import { CommercialContactsPanel } from "./commercial/CommercialContactsPanel";
import { CommercialCouponsPanel } from "./commercial/CommercialCouponsPanel";
import { CommercialOrdersPanel } from "./commercial/CommercialOrdersPanel";
import { CommercialRulesPanel } from "./commercial/CommercialRulesPanel";
import { CommercialStudentsPanel } from "./commercial/CommercialStudentsPanel";

export interface AdminCommercialClientProps {
  readonly locale: SupportedLocale;
  readonly initialCommercialRules?: readonly AdminCommercialRuleRecord[];
  readonly initialCampaigns?: readonly AdminOfferCampaignRecord[];
  readonly initialCoupons: readonly AdminCouponRecord[];
  readonly initialStudentsPage: AdminPagedResult<AdminStudentRecord>;
  readonly initialOrdersPage: AdminPagedResult<AdminOrderSummary>;
  readonly initialContactsPage: AdminPagedResult<AdminContactMessageRecord>;
  readonly products: readonly AdminProductCourseSummary[];
}

type CommercialTab = "rules" | "campaigns" | "coupons" | "students" | "orders" | "contacts";

/**
 * Painel Comercial (`/admin/comercial`): orquestrador das abas Condições Comerciais,
 * Campanhas, Cupons, Alunos, Pedidos e Mensagens (DT-07).
 *
 * Mantém no nível superior as listas que alimentam os badges das abas e que precisam
 * persistir ao alternar entre elas (regras, campanhas, cupons e as três listagens paginadas
 * da API); cada aba é renderizada pelo seu painel em `src/components/admin/commercial/`.
 *
 * @param props Dados iniciais carregados pelo Server Component.
 * @returns Seletor de abas + painel da aba ativa.
 * @throws Nunca lança.
 * @example
 * <AdminCommercialClient locale={locale} initialCommercialRules={rules} initialCampaigns={c}
 *   initialCoupons={coupons} initialStudentsPage={s} initialOrdersPage={o} initialContactsPage={m} products={p} />
 */
export function AdminCommercialClient({
  locale,
  initialCommercialRules = [],
  initialCampaigns = [],
  initialCoupons,
  initialStudentsPage,
  initialOrdersPage,
  initialContactsPage,
  products,
}: AdminCommercialClientProps) {
  const t = useTranslations();

  const [tab, setTab] = useState<CommercialTab>("rules");
  const [rules, setRules] = useState<readonly AdminCommercialRuleRecord[]>(initialCommercialRules);
  const [campaigns, setCampaigns] = useState<readonly AdminOfferCampaignRecord[]>(initialCampaigns);
  const [coupons, setCoupons] = useState<readonly AdminCouponRecord[]>(initialCoupons);
  const [showTrashCoupons, setShowTrashCoupons] = useState(false);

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

  async function refreshCommercial(includeDeletedCoupons = showTrashCoupons) {
    const res = await fetch(
      `/api/admin/coupons?includeDeleted=${includeDeletedCoupons ? "1" : "0"}`,
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { readonly coupons?: readonly AdminCouponRecord[] };
      setCoupons(data.coupons ?? []);
    }
    studentsList.reload();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl<CommercialTab>
          label={t("adminStudio.commercialTitle")}
          value={tab}
          onChange={setTab}
          options={[
            {
              value: "rules",
              label: t("adminStudio.commercialRules.tabLabel"),
              badge: rules.filter((r) => !r.deletedAt).length,
            },
            {
              value: "campaigns",
              label: t("adminStudio.campaigns.tabLabel"),
              badge: campaigns.filter((c) => !c.deletedAt).length,
            },
            {
              value: "coupons",
              label: t("adminStudio.tabCoupons"),
              badge: coupons.filter((c) => !c.deletedAt).length,
            },
            {
              value: "students",
              label: t("adminStudio.tabStudents"),
              badge: studentsList.data.total,
            },
            { value: "orders", label: t("adminStudio.tabOrders"), badge: ordersList.data.total },
            {
              value: "contacts",
              label: t("adminStudio.tabContacts"),
              badge: contactsList.data.total,
            },
          ]}
        />
      </div>
      {/* CONDIÇÕES COMERCIAIS */}
      {tab === "rules" ? (
        <CommercialRulesPanel rules={rules} setRules={setRules} locale={locale} />
      ) : null}

      {/* CAMPANHAS DE OFERTA */}
      {tab === "campaigns" ? (
        <CommercialCampaignsPanel
          rules={rules}
          campaigns={campaigns}
          setCampaigns={setCampaigns}
          products={products}
          locale={locale}
        />
      ) : null}

      {/* CUPONS */}
      {tab === "coupons" ? (
        <CommercialCouponsPanel
          coupons={coupons}
          showTrashCoupons={showTrashCoupons}
          setShowTrashCoupons={setShowTrashCoupons}
          locale={locale}
          refreshCommercial={refreshCommercial}
        />
      ) : null}

      {/* ALUNOS E MATRÍCULAS */}
      {tab === "students" ? (
        <CommercialStudentsPanel
          locale={locale}
          studentsList={studentsList}
          products={products}
          refreshCommercial={refreshCommercial}
          searchStudents={searchStudents}
          setSearchStudents={setSearchStudents}
          studentPage={studentPage}
          setStudentPage={setStudentPage}
          studentPageSize={studentPageSize}
          setStudentPageSize={setStudentPageSize}
        />
      ) : null}

      {/* PEDIDOS */}
      {tab === "orders" ? (
        <CommercialOrdersPanel
          ordersList={ordersList}
          orderSearch={orderSearch}
          setOrderSearch={setOrderSearch}
          orderStatusFilter={orderStatusFilter}
          setOrderStatusFilter={setOrderStatusFilter}
          orderPage={orderPage}
          setOrderPage={setOrderPage}
          orderPageSize={orderPageSize}
          setOrderPageSize={setOrderPageSize}
          locale={locale}
        />
      ) : null}

      {/* MENSAGENS (Inbox style) */}
      {tab === "contacts" ? (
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
      ) : null}
    </div>
  );
}
