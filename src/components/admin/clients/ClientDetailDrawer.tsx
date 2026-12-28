"use client";

import { KeyRound, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { formatAdminShortDate } from "@/components/admin/commercial/format";
import {
  AdminActionButton,
  ConfirmInlineAction,
  handleIntegerKeyDown,
  sanitizeIntegerInput,
  SideDrawer,
  useAdminToast,
} from "@/components/admin/ui";
import type { AdminClientDetailRecord } from "@/domain/admin/types";
import { formatBrlCents } from "@/domain/billing/pricing";
import type { SupportedLocale } from "@/domain/identity/types";
import { useTranslateKey } from "@/i18n/translate-key";
import type { AdminClientProductOption } from "./types";

async function fetchClientDetail(id: string, locale: SupportedLocale): Promise<AdminClientDetailRecord> {
  const res = await fetch(`/api/admin/clients/${id}?locale=${locale}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as AdminClientDetailRecord;
}

export interface ClientDetailDrawerProps {
  readonly clientId: string;
  readonly locale: SupportedLocale;
  readonly products: readonly AdminClientProductOption[];
  readonly onClose: () => void;
  /** Chamado após conceder/revogar acesso para a listagem refletir o novo tipo (Aluno/Gratuito). */
  readonly onChanged: () => void;
}

/**
 * Drawer de detalhe do cliente (`/admin/clientes`): dados em `<dl>`, lista de entitlements
 * (produto, status, origem, turma e data) com revogação inline, formulário "Liberar acesso à
 * Área do Aluno" (matrícula manual via `POST /api/admin/enrollments/manual`) e pedidos recentes.
 *
 * @param props Cliente selecionado (`key={clientId}` no pai remonta a cada seleção), locale,
 *   produtos elegíveis e handlers de fechar/atualizar.
 * @returns `SideDrawer` com o detalhe do cliente.
 * @throws Nunca lança — falhas de API viram toasts/alerta no drawer.
 * @example
 * <ClientDetailDrawer key={selectedId} clientId={selectedId} locale="pt" products={products}
 *   onClose={() => setSelectedId(null)} onChanged={list.reload} />
 */
export function ClientDetailDrawer({
  clientId,
  locale,
  products,
  onClose,
  onChanged,
}: ClientDetailDrawerProps) {
  const t = useTranslations("adminStudio.clients");
  const tStudio = useTranslations("adminStudio");
  const tStatus = useTranslations("adminStudio.enums.entitlementStatus");
  const tOrderStatus = useTranslations("adminStudio.enums.orderStatus");
  const tSource = useTranslations("adminStudio.clients.entitlementSource");
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [detail, setDetail] = useState<AdminClientDetailRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [grantProductId, setGrantProductId] = useState(products[0]?.id ?? "");
  const [grantCohortId, setGrantCohortId] = useState("");
  const [grantCredits, setGrantCredits] = useState("0");
  const [granting, setGranting] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  function applyDetail(payload: AdminClientDetailRecord) {
    setDetail(payload);
    setError(false);
    setGrantProductId((current) =>
      current && products.some((p) => p.id === current) ? current : (products[0]?.id ?? ""),
    );
  }

  async function refreshDetail() {
    try {
      applyDetail(await fetchClientDetail(clientId, locale));
    } catch {
      setError(true);
    }
  }

  useEffect(() => {
    let active = true;
    fetchClientDetail(clientId, locale)
      .then((payload) => {
        if (!active) return;
        applyDetail(payload);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
    // `products` só define o produto padrão do formulário de liberação; refazer a busca ao mudar a lista não é necessário.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, locale]);

  const selectedProduct = products.find((p) => p.id === grantProductId);
  const cohorts = selectedProduct?.cohorts ?? [];

  async function handleGrant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!grantProductId) return;
    setGranting(true);
    try {
      const res = await fetch("/api/admin/enrollments/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: clientId,
          productId: grantProductId,
          cohortId: cohorts.some((c) => c.id === grantCohortId) ? grantCohortId : null,
          grantCredits: Number(grantCredits) || 0,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        readonly error?: { readonly messageKey?: string };
      };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "adminStudio.clients.errors.grantFailed"),
        });
        return;
      }
      setGrantCredits("0");
      await refreshDetail();
      onChanged();
      pushToast({ tone: "success", title: t("grantSuccess") });
    } finally {
      setGranting(false);
    }
  }

  async function revokeEntitlement(entitlementId: string) {
    setRevokingId(entitlementId);
    try {
      const res = await fetch(`/api/admin/enrollments/${entitlementId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "REVOKED" }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        readonly error?: { readonly messageKey?: string };
      };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "adminStudio.clients.errors.revokeFailed"),
        });
        return;
      }
      await refreshDetail();
      onChanged();
      pushToast({ tone: "success", title: t("revokeSuccess") });
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <SideDrawer
      open
      onClose={onClose}
      title={detail?.name ?? t("title")}
      subtitle={detail?.email}
      icon={<UserRound className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
      badge={
        detail ? (
          <span
            className={`inline-flex items-center whitespace-nowrap rounded-pill border px-2 py-0.5 text-meta font-medium ${
              detail.kind === "STUDENT"
                ? "border-[var(--admin-positive)]/40 bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                : "border-[var(--admin-border)] bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]"
            }`}
          >
            {detail.kind === "STUDENT" ? t("kindStudent") : t("kindFree")}
          </span>
        ) : undefined
      }
      closeLabel={t("detailCloseLabel")}
    >
      {loading && !detail ? (
        <p role="status" className="text-meta text-[var(--admin-text-muted)]">
          {t("detailLoading")}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
          {t("detailLoadFailed")}
        </p>
      ) : null}

      {detail ? (
        <div className="flex flex-col gap-6">
          <section aria-labelledby="client-detail-profile" className="space-y-3">
            <h3
              id="client-detail-profile"
              className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-text-muted)]"
            >
              {t("detailProfileTitle")}
            </h3>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-meta text-[var(--admin-text-muted)]">{t("phoneDetailLabel")}</dt>
                <dd className="text-meta font-medium text-[var(--admin-text)]">
                  {detail.phone ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-meta text-[var(--admin-text-muted)]">{t("contactEmailLabel")}</dt>
                <dd className="text-meta font-medium text-[var(--admin-text)]">
                  {detail.contactEmail ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-meta text-[var(--admin-text-muted)]">
                  {t("creditBalanceLabel")}
                </dt>
                <dd className="text-meta font-medium tabular-nums text-[var(--admin-text)]">
                  {detail.creditBalance}
                </dd>
              </div>
              <div>
                <dt className="text-meta text-[var(--admin-text-muted)]">{t("createdAtLabel")}</dt>
                <dd className="text-meta font-medium text-[var(--admin-text)]">
                  {formatAdminShortDate(detail.createdAt, locale)}
                </dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="client-detail-access" className="space-y-3">
            <h3
              id="client-detail-access"
              className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-text-muted)]"
            >
              {t("entitlementsTitle")}
            </h3>
            {detail.entitlements.length === 0 ? (
              <p className="text-meta text-[var(--admin-text-muted)]">{t("noEntitlements")}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {detail.entitlements.map((entitlement) => (
                  <li
                    key={entitlement.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] px-3 py-2.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-meta font-medium text-[var(--admin-text)]">
                        {entitlement.productTitle}
                      </p>
                      <p className="text-meta text-[var(--admin-text-muted)]">
                        {tStatus(entitlement.status)}
                        {" · "}
                        {tSource(entitlement.sourceType)}
                        {" · "}
                        {t("entitlementGrantedAt")}{" "}
                        {formatAdminShortDate(entitlement.grantedAt, locale)}
                        {entitlement.cohortName
                          ? ` · ${t("entitlementCohort")}: ${entitlement.cohortName}`
                          : null}
                      </p>
                    </div>
                    {entitlement.status === "ACTIVE" ? (
                      <ConfirmInlineAction
                        triggerLabel={t("revokeCta")}
                        triggerSrSuffix={`${detail.name} — ${entitlement.productTitle}`}
                        confirmMessage={t("confirmRevoke")}
                        confirmLabel={t("confirmRevokeLabel")}
                        cancelLabel={tStudio("cancelCta")}
                        loading={revokingId === entitlement.id}
                        onConfirm={() => revokeEntitlement(entitlement.id)}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            aria-labelledby="client-detail-grant"
            className="space-y-3 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/50 p-4"
          >
            <div className="space-y-1">
              <h3 id="client-detail-grant" className="text-meta font-semibold text-[var(--admin-text)]">
                {t("grantTitle")}
              </h3>
              <p className="text-meta text-[var(--admin-text-muted)]">{t("grantSubtitle")}</p>
            </div>
            <form onSubmit={(event) => void handleGrant(event)} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="client-grant-product" className="text-meta font-medium">
                  {t("productLabel")}
                </label>
                <select
                  id="client-grant-product"
                  value={grantProductId}
                  disabled={products.length === 0 || granting}
                  onChange={(event) => {
                    setGrantProductId(event.target.value);
                    setGrantCohortId("");
                  }}
                  className="jp-input"
                >
                  {products.length === 0 ? (
                    <option value="">{t("productEmpty")}</option>
                  ) : (
                    products.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.title}
                      </option>
                    ))
                  )}
                </select>
              </div>
              {cohorts.length > 0 ? (
                <div className="flex flex-col gap-1">
                  <label htmlFor="client-grant-cohort" className="text-meta font-medium">
                    {t("cohortLabel")}
                  </label>
                  <select
                    id="client-grant-cohort"
                    value={grantCohortId}
                    disabled={granting}
                    onChange={(event) => setGrantCohortId(event.target.value)}
                    className="jp-input"
                  >
                    <option value="">{t("cohortNone")}</option>
                    {cohorts.map((cohort) => (
                      <option key={cohort.id} value={cohort.id}>
                        {cohort.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              <div className="flex flex-col gap-1">
                <label htmlFor="client-grant-credits" className="text-meta font-medium">
                  {t("creditsLabel")}
                </label>
                <input
                  id="client-grant-credits"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={grantCredits}
                  disabled={granting}
                  onKeyDown={handleIntegerKeyDown}
                  onChange={(event) => setGrantCredits(sanitizeIntegerInput(event.target.value))}
                  className="jp-input tabular-nums"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <AdminActionButton
                  type="submit"
                  icon={<KeyRound className="h-3.5 w-3.5" aria-hidden="true" />}
                  label={t("grantSubmit")}
                  tooltip={t("grantTitle")}
                  variant="primary"
                  disabled={granting || products.length === 0}
                />
              </div>
            </form>
          </section>

          <section aria-labelledby="client-detail-orders" className="space-y-3">
            <h3
              id="client-detail-orders"
              className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-text-muted)]"
            >
              {t("ordersTitle")}
            </h3>
            {detail.orders.length === 0 ? (
              <p className="text-meta text-[var(--admin-text-muted)]">{t("noOrders")}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {detail.orders.map((order) => (
                  <li
                    key={order.id}
                    className="rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] px-3 py-2.5"
                  >
                    <p className="text-meta font-medium text-[var(--admin-text)]">
                      {order.productTitles || "—"}
                    </p>
                    <p className="text-meta text-[var(--admin-text-muted)]">
                      {tOrderStatus(order.status)}
                      {" · "}
                      {formatBrlCents(order.totalCents, locale)}
                      {" · "}
                      {formatAdminShortDate(order.createdAt, locale)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </SideDrawer>
  );
}
