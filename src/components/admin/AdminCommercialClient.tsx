"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { SegmentedControl } from "@/components/admin/ui";
import type {
  AdminCommercialRuleRecord,
  AdminContactMessageRecord,
  AdminCouponRecord,
  AdminOfferCampaignRecord,
  AdminOrderSummary,
  AdminPagedResult,
  AdminProductCourseSummary,
  AdminStudentRecord,
  AdminSubscriptionRecord,
} from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { CommercialCampaignsPanel } from "./commercial/CommercialCampaignsPanel";
import { CommercialContactsPanel } from "./commercial/CommercialContactsPanel";
import { CommercialCouponsPanel } from "./commercial/CommercialCouponsPanel";
import { CommercialOrdersPanel } from "./commercial/CommercialOrdersPanel";
import { CommercialReportsPanel } from "./commercial/CommercialReportsPanel";
import { CommercialRulesPanel } from "./commercial/CommercialRulesPanel";
import { CommercialStudentsPanel } from "./commercial/CommercialStudentsPanel";
import { CommercialSubscriptionsPanel } from "./commercial/CommercialSubscriptionsPanel";
import { useCommercialPagedLists } from "./commercial/useCommercialPagedLists";

export interface AdminCommercialClientProps {
  readonly locale: SupportedLocale;
  readonly initialCommercialRules?: readonly AdminCommercialRuleRecord[];
  readonly initialCampaigns?: readonly AdminOfferCampaignRecord[];
  readonly initialCoupons: readonly AdminCouponRecord[];
  readonly initialStudentsPage: AdminPagedResult<AdminStudentRecord>;
  readonly initialOrdersPage: AdminPagedResult<AdminOrderSummary>;
  readonly initialContactsPage: AdminPagedResult<AdminContactMessageRecord>;
  readonly initialSubscriptionsPage: AdminPagedResult<AdminSubscriptionRecord>;
  readonly products: readonly AdminProductCourseSummary[];
}

type CommercialTab =
  | "rules"
  | "campaigns"
  | "coupons"
  | "students"
  | "orders"
  | "contacts"
  | "reports"
  | "subscriptions";

/**
 * Painel Comercial (`/admin/comercial`): orquestrador das abas Condições Comerciais,
 * Campanhas, Cupons, Alunos, Pedidos, Mensagens, Relatórios e Assinaturas (DT-07).
 *
 * Mantém no nível superior as listas que alimentam os badges das abas e que precisam
 * persistir ao alternar entre elas; o estado das listagens paginadas vive em
 * `useCommercialPagedLists` e cada aba é renderizada pelo seu painel em
 * `src/components/admin/commercial/`.
 *
 * @param props Dados iniciais carregados pelo Server Component.
 * @returns Seletor de abas + painel da aba ativa.
 * @throws Nunca lança.
 * @example
 * <AdminCommercialClient locale={locale} initialCommercialRules={rules} initialCampaigns={c}
 *   initialCoupons={coupons} initialStudentsPage={s} initialOrdersPage={o} initialContactsPage={m}
 *   initialSubscriptionsPage={subs} products={p} />
 */
export function AdminCommercialClient({
  locale,
  initialCommercialRules = [],
  initialCampaigns = [],
  initialCoupons,
  initialStudentsPage,
  initialOrdersPage,
  initialContactsPage,
  initialSubscriptionsPage,
  products,
}: AdminCommercialClientProps) {
  const t = useTranslations();

  const [tab, setTab] = useState<CommercialTab>("rules");
  const [rules, setRules] = useState<readonly AdminCommercialRuleRecord[]>(initialCommercialRules);
  const [campaigns, setCampaigns] = useState<readonly AdminOfferCampaignRecord[]>(initialCampaigns);
  const [coupons, setCoupons] = useState<readonly AdminCouponRecord[]>(initialCoupons);
  const [showTrashCoupons, setShowTrashCoupons] = useState(false);

  const {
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
  } = useCommercialPagedLists({
    locale,
    initialStudentsPage,
    initialOrdersPage,
    initialContactsPage,
  });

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
            { value: "reports", label: t("adminStudio.navReports") },
            {
              value: "subscriptions",
              label: t("adminStudio.navSubscriptions"),
              badge: initialSubscriptionsPage.total,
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

      {/* RELATÓRIOS */}
      {tab === "reports" ? <CommercialReportsPanel locale={locale} /> : null}

      {/* ASSINATURAS */}
      {tab === "subscriptions" ? (
        <CommercialSubscriptionsPanel locale={locale} initialPage={initialSubscriptionsPage} />
      ) : null}
    </div>
  );
}
