"use client";

import { Pencil, Percent, Plus, Power } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import {
  AdminActionButton,
  AdminInlineFormPanel,
  AdminListToolbar,
  AdminRestoreButton,
  AdminTitleEditButton,
  AdminTrashToggle,
  ConfirmInlineAction,
  EmptyStateCard,
  handleBrlDecimalKeyDown,
  handleIntegerKeyDown,
  sanitizeBrlDecimalInput,
  sanitizeIntegerInput,
  useAdminToast,
} from "@/components/admin/ui";
import type {
  AdminCommercialRuleRecord,
  AdminOfferCampaignRecord,
  AdminProductCourseSummary,
} from "@/domain/admin/types";
import { formatBrlCents, formatCentsForBrlInput, parseBrlReaisToCents } from "@/domain/billing/pricing";
import type { CouponDiscountType } from "@/domain/catalog/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { useTranslateKey } from "@/i18n/translate-key";
import { formatAdminShortDate } from "./format";

function toDatetimeLocalValue(iso: string | Date): string {
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function defaultCampaignWindow(): { readonly startsAt: string; readonly endsAt: string } {
  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  return {
    startsAt: toDatetimeLocalValue(now),
    endsAt: toDatetimeLocalValue(in7Days),
  };
}

export interface CommercialCampaignsPanelProps {
  readonly rules: readonly AdminCommercialRuleRecord[];
  readonly campaigns: readonly AdminOfferCampaignRecord[];
  readonly setCampaigns: Dispatch<SetStateAction<readonly AdminOfferCampaignRecord[]>>;
  readonly products: readonly AdminProductCourseSummary[];
  readonly locale: SupportedLocale;
}

/**
 * Aba "Campanhas de Oferta" de `/admin/comercial`: CRUD de campanhas (badge PT/IT,
 * desconto percentual ou fixo, janela de vigência, escopo de produtos, regra comercial
 * substituta) com ativação, lixeira e restauração. Lê as regras ativas do orquestrador
 * e persiste `campaigns` nele.
 *
 * @param props Regras ativas, campanhas + setter, produtos e locale.
 * @returns Seção com toolbar, formulário inline e listagem de campanhas.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <CommercialCampaignsPanel rules={rules} campaigns={campaigns} setCampaigns={setCampaigns} products={products} locale={locale} />
 */
export function CommercialCampaignsPanel({
  rules,
  campaigns,
  setCampaigns,
  products,
  locale,
}: CommercialCampaignsPanelProps) {
  const t = useTranslations();
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [renderNowMs] = useState(() => Date.now());
  const formatShortDate = (iso: string) => formatAdminShortDate(iso, locale);

  const [campaignSearch, setCampaignSearch] = useState("");
  const [showTrashCampaigns, setShowTrashCampaigns] = useState(false);
  const [loadingTrashCampaigns, setLoadingTrashCampaigns] = useState(false);
  const [showCampaignForm, setShowCampaignForm] = useState(false);
  const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null);
  const [campName, setCampName] = useState("");
  const [campBadgePt, setCampBadgePt] = useState("");
  const [campBadgeIt, setCampBadgeIt] = useState("");
  const [campDiscountType, setCampDiscountType] = useState<CouponDiscountType>("PERCENTAGE");
  const [campDiscountValue, setCampDiscountValue] = useState("15");
  const [campStartsAt, setCampStartsAt] = useState(() => defaultCampaignWindow().startsAt);
  const [campEndsAt, setCampEndsAt] = useState(() => defaultCampaignWindow().endsAt);
  const [campScopeAll, setCampScopeAll] = useState(true);
  const [campProductIds, setCampProductIds] = useState<string[]>([]);
  const [campOverrideRuleId, setCampOverrideRuleId] = useState("");
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [busyCampaignId, setBusyCampaignId] = useState<string | null>(null);
  const [campErrors, setCampErrors] = useState<{
    readonly name?: string;
    readonly value?: string;
    readonly dates?: string;
    readonly products?: string;
  }>({});

  const activeRulesForSelect = useMemo(
    () => rules.filter((r) => !r.deletedAt && r.isActive),
    [rules],
  );

  async function refreshCampaigns(includeDeleted = showTrashCampaigns) {
    const res = await fetch(
      includeDeleted ? "/api/admin/campaigns?includeDeleted=1" : "/api/admin/campaigns",
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as {
        readonly campaigns?: readonly AdminOfferCampaignRecord[];
      };
      setCampaigns(data.campaigns ?? []);
    }
  }

  async function handleToggleCampaignsTrash() {
    const next = !showTrashCampaigns;
    setLoadingTrashCampaigns(true);
    try {
      if (next) setShowCampaignForm(false);
      await refreshCampaigns(next);
      setShowTrashCampaigns(next);
    } finally {
      setLoadingTrashCampaigns(false);
    }
  }

  function openNewCampaignForm() {
    const win = defaultCampaignWindow();
    setEditingCampaignId(null);
    setCampName("");
    setCampBadgePt("");
    setCampBadgeIt("");
    setCampDiscountType("PERCENTAGE");
    setCampDiscountValue("15");
    setCampStartsAt(win.startsAt);
    setCampEndsAt(win.endsAt);
    setCampScopeAll(true);
    setCampProductIds([]);
    setCampOverrideRuleId("");
    setCampErrors({});
    setShowCampaignForm(true);
  }

  function openEditCampaignForm(camp: AdminOfferCampaignRecord) {
    setEditingCampaignId(camp.id);
    setCampName(camp.name);
    setCampBadgePt(camp.badgePt ?? "");
    setCampBadgeIt(camp.badgeIt ?? "");
    setCampDiscountType(camp.discountType);
    setCampDiscountValue(
      camp.discountType === "PERCENTAGE"
        ? String(camp.discountValue)
        : formatCentsForBrlInput(camp.discountValue),
    );
    setCampStartsAt(toDatetimeLocalValue(camp.startsAt));
    setCampEndsAt(toDatetimeLocalValue(camp.endsAt));
    setCampScopeAll(!camp.applicableProductIds || camp.applicableProductIds.length === 0);
    setCampProductIds(camp.applicableProductIds ? [...camp.applicableProductIds] : []);
    setCampOverrideRuleId(camp.overrideCommercialRuleId ?? "");
    setCampErrors({});
    setShowCampaignForm(true);
  }

  function parseCampaignDiscountValue(): number | null {
    if (campDiscountType === "PERCENTAGE") {
      const trimmed = campDiscountValue.trim();
      if (!/^\d+$/u.test(trimmed)) return null;
      const pct = Number.parseInt(trimmed, 10);
      return pct >= 1 && pct <= 95 ? pct : null;
    }
    const cents = parseBrlReaisToCents(campDiscountValue);
    if (cents === null || cents < 100 || cents > 500_000) return null;
    return cents;
  }

  async function handleSaveCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = campName.trim();
    const parsedDiscount = parseCampaignDiscountValue();
    const startsDate = campStartsAt ? new Date(campStartsAt) : null;
    const endsDate = campEndsAt ? new Date(campEndsAt) : null;

    const nextErrors: { name?: string; value?: string; dates?: string; products?: string } = {};
    if (trimmedName.length < 2) nextErrors.name = t("adminStudio.campaigns.nameInvalid");
    if (parsedDiscount === null) {
      nextErrors.value =
        campDiscountType === "PERCENTAGE"
          ? t("adminStudio.campaigns.percentInvalid")
          : t("adminStudio.campaigns.fixedInvalid");
    }
    if (
      !startsDate ||
      !endsDate ||
      Number.isNaN(startsDate.getTime()) ||
      Number.isNaN(endsDate.getTime()) ||
      endsDate <= startsDate
    ) {
      nextErrors.dates = t("adminStudio.campaigns.datesInvalid");
    }
    if (!campScopeAll && campProductIds.length === 0) {
      nextErrors.products = t("adminStudio.campaigns.productsRequired");
    }

    if (nextErrors.name || nextErrors.value || nextErrors.dates || nextErrors.products) {
      setCampErrors(nextErrors);
      return;
    }

    setCampErrors({});
    setSavingCampaign(true);
    try {
      const url = editingCampaignId
        ? `/api/admin/campaigns/${editingCampaignId}`
        : "/api/admin/campaigns";
      const res = await fetch(url, {
        method: editingCampaignId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingCampaignId ? { id: editingCampaignId } : {}),
          name: trimmedName,
          badgePt: campBadgePt.trim() || null,
          badgeIt: campBadgeIt.trim() || null,
          discountType: campDiscountType,
          discountValue: parsedDiscount,
          overrideCommercialRuleId: campOverrideRuleId || null,
          applicableProductIds: campScopeAll ? null : campProductIds,
          startsAt: startsDate!.toISOString(),
          endsAt: endsDate!.toISOString(),
          isActive: true,
        }),
      });
      const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      await refreshCampaigns(showTrashCampaigns);
      setShowCampaignForm(false);
      setEditingCampaignId(null);
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
    } finally {
      setSavingCampaign(false);
    }
  }

  async function handleToggleCampaignActive(campaignId: string, isActive: boolean) {
    setBusyCampaignId(campaignId);
    try {
      const res = await fetch(`/api/admin/campaigns/${campaignId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      if (res.ok) {
        await refreshCampaigns(showTrashCampaigns);
        pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setBusyCampaignId(null);
    }
  }

  async function handleDeleteCampaign(campaignId: string) {
    setBusyCampaignId(campaignId);
    try {
      const res = await fetch(`/api/admin/campaigns/${campaignId}`, { method: "DELETE" });
      if (res.ok) {
        await refreshCampaigns(showTrashCampaigns);
        pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setBusyCampaignId(null);
    }
  }

  async function handleRestoreCampaign(campaignId: string) {
    setBusyCampaignId(campaignId);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "OFFER_CAMPAIGN", id: campaignId }),
      });
      if (res.ok) {
        await refreshCampaigns(showTrashCampaigns);
        pushToast({ tone: "success", title: t("adminStudio.trash.restoredSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setBusyCampaignId(null);
    }
  }

  function campaignStatusInfo(camp: AdminOfferCampaignRecord): {
    readonly label: string;
    readonly badgeClass: string;
  } {
    if (camp.deletedAt) {
      return {
        label: t("adminStudio.trash.deletedBadge"),
        badgeClass: "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]",
      };
    }
    if (!camp.isActive) {
      return {
        label: t("adminStudio.campaigns.statusPaused"),
        badgeClass: "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]",
      };
    }
    const now = renderNowMs;
    const starts = new Date(camp.startsAt).getTime();
    const ends = new Date(camp.endsAt).getTime();
    if (now < starts) {
      return {
        label: t("adminStudio.campaigns.statusScheduled"),
        badgeClass: "bg-[var(--color-info-bg)] text-[var(--color-brand-accent)]",
      };
    }
    if (now > ends) {
      return {
        label: t("adminStudio.campaigns.statusEnded"),
        badgeClass: "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]",
      };
    }
    return {
      label: t("adminStudio.campaigns.statusRunning"),
      badgeClass: "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]",
    };
  }

  const filteredCampaigns = useMemo(() => {
    const q = campaignSearch.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (showTrashCampaigns ? !c.deletedAt : Boolean(c.deletedAt)) return false;
      if (q && !`${c.name} ${c.badgePt ?? ""} ${c.badgeIt ?? ""}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [campaigns, campaignSearch, showTrashCampaigns]);

  return (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={campaignSearch}
            onSearchChange={setCampaignSearch}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={filteredCampaigns.length}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <AdminTrashToggle
                  showingTrash={showTrashCampaigns}
                  loading={loadingTrashCampaigns}
                  onToggle={() => void handleToggleCampaignsTrash()}
                />
                {!showTrashCampaigns && (!showCampaignForm || editingCampaignId) ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={t("adminStudio.campaigns.newCta")}
                    tooltip={t("adminStudio.campaigns.newCta")}
                    variant="primary"
                    onClick={openNewCampaignForm}
                  />
                ) : null}
              </div>
            }
          />

          {showCampaignForm ? (
            <AdminInlineFormPanel
              noValidate
              title={
                editingCampaignId
                  ? t("adminStudio.campaigns.editTitle")
                  : t("adminStudio.campaigns.newCta")
              }
              onSubmit={(e) => void handleSaveCampaign(e)}
              onCancel={() => {
                setShowCampaignForm(false);
                setEditingCampaignId(null);
                setCampErrors({});
              }}
              cancelLabel={t("adminStudio.cancelCta")}
              submitLabel={t("adminStudio.saveCta")}
              savingLabel={t("adminStudio.savingCta")}
              saving={savingCampaign}
            >
              <div className="space-y-4 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-name" className="text-meta font-medium">
                      {t("adminStudio.campaigns.nameLabel")}
                    </label>
                    <input
                      id="camp-name"
                      type="text"
                      required
                      aria-invalid={Boolean(campErrors.name)}
                      value={campName}
                      onChange={(e) => {
                        setCampName(e.target.value);
                        if (campErrors.name) setCampErrors((p) => ({ ...p, name: undefined }));
                      }}
                      className="jp-input"
                    />
                    {campErrors.name ? (
                      <p role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {campErrors.name}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-badge-pt" className="text-meta font-medium">
                      {t("adminStudio.campaigns.badgePtLabel")}
                    </label>
                    <input
                      id="camp-badge-pt"
                      type="text"
                      placeholder={t("adminStudio.campaigns.badgePlaceholderPt")}
                      value={campBadgePt}
                      onChange={(e) => setCampBadgePt(e.target.value)}
                      className="jp-input"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-badge-it" className="text-meta font-medium">
                      {t("adminStudio.campaigns.badgeItLabel")}
                    </label>
                    <input
                      id="camp-badge-it"
                      type="text"
                      placeholder={t("adminStudio.campaigns.badgePlaceholderIt")}
                      value={campBadgeIt}
                      onChange={(e) => setCampBadgeIt(e.target.value)}
                      className="jp-input"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-discount-type" className="text-meta font-medium">
                      {t("adminStudio.couponTypeLabel")}
                    </label>
                    <select
                      id="camp-discount-type"
                      value={campDiscountType}
                      onChange={(e) => {
                        const next = e.target.value as CouponDiscountType;
                        setCampDiscountType(next);
                        setCampErrors((p) => ({ ...p, value: undefined }));
                        setCampDiscountValue(next === "PERCENTAGE" ? "15" : "50,00");
                      }}
                      className="jp-input"
                    >
                      <option value="PERCENTAGE">{t("adminStudio.couponTypePercent")}</option>
                      <option value="FIXED_CENTS">{t("adminStudio.couponTypeFixed")}</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-discount-value" className="text-meta font-medium">
                      {campDiscountType === "PERCENTAGE"
                        ? t("adminStudio.couponValuePercentLabel")
                        : t("adminStudio.couponValueFixedLabel")}
                    </label>
                    <div className="relative flex items-center">
                      {campDiscountType === "FIXED_CENTS" ? (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 text-meta font-semibold text-[var(--admin-text-muted)]"
                        >
                          R$
                        </span>
                      ) : null}
                      <input
                        id="camp-discount-value"
                        type="text"
                        inputMode={campDiscountType === "PERCENTAGE" ? "numeric" : "decimal"}
                        aria-invalid={Boolean(campErrors.value)}
                        value={campDiscountValue}
                        onKeyDown={
                          campDiscountType === "PERCENTAGE"
                            ? handleIntegerKeyDown
                            : handleBrlDecimalKeyDown
                        }
                        onChange={(e) => {
                          const clean =
                            campDiscountType === "PERCENTAGE"
                              ? sanitizeIntegerInput(e.target.value)
                              : sanitizeBrlDecimalInput(e.target.value);
                          setCampDiscountValue(clean);
                          if (campErrors.value) setCampErrors((p) => ({ ...p, value: undefined }));
                        }}
                        onBlur={() => {
                          const parsed = parseCampaignDiscountValue();
                          if (parsed !== null && campDiscountType === "FIXED_CENTS") {
                            setCampDiscountValue(formatCentsForBrlInput(parsed));
                          }
                        }}
                        className={`jp-input tabular-nums ${campDiscountType === "FIXED_CENTS" ? "pl-10" : "pr-8"}`}
                      />
                      {campDiscountType === "PERCENTAGE" ? (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-3 text-meta font-semibold text-[var(--admin-text-muted)]"
                        >
                          %
                        </span>
                      ) : null}
                    </div>
                    {campErrors.value ? (
                      <p role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {campErrors.value}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-starts-at" className="text-meta font-medium">
                      {t("adminStudio.campaigns.startsAtLabel")}
                    </label>
                    <input
                      id="camp-starts-at"
                      type="datetime-local"
                      value={campStartsAt}
                      onChange={(e) => {
                        setCampStartsAt(e.target.value);
                        if (campErrors.dates) setCampErrors((p) => ({ ...p, dates: undefined }));
                      }}
                      className="jp-input tabular-nums"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-ends-at" className="text-meta font-medium">
                      {t("adminStudio.campaigns.endsAtLabel")}
                    </label>
                    <input
                      id="camp-ends-at"
                      type="datetime-local"
                      value={campEndsAt}
                      onChange={(e) => {
                        setCampEndsAt(e.target.value);
                        if (campErrors.dates) setCampErrors((p) => ({ ...p, dates: undefined }));
                      }}
                      className="jp-input tabular-nums"
                    />
                  </div>
                </div>
                {campErrors.dates ? (
                  <p role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                    {campErrors.dates}
                  </p>
                ) : null}

                <div className="grid grid-cols-1 gap-4 border-t border-[var(--admin-border)] pt-3 md:grid-cols-2">
                  <div className="space-y-2">
                    <p className="text-meta font-medium text-[var(--admin-text)]">
                      {t("adminStudio.campaigns.scopeLabel")}
                    </p>
                    <div className="flex flex-wrap gap-3 text-meta">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="radio"
                          name="camp-scope"
                          checked={campScopeAll}
                          onChange={() => {
                            setCampScopeAll(true);
                            setCampErrors((p) => ({ ...p, products: undefined }));
                          }}
                          className="h-4 w-4 accent-[var(--admin-accent)]"
                        />
                        <span>{t("adminStudio.campaigns.scopeAll")}</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="radio"
                          name="camp-scope"
                          checked={!campScopeAll}
                          onChange={() => setCampScopeAll(false)}
                          className="h-4 w-4 accent-[var(--admin-accent)]"
                        />
                        <span>{t("adminStudio.campaigns.scopeSelected")}</span>
                      </label>
                    </div>
                    {!campScopeAll ? (
                      <div className="flex max-h-36 flex-col gap-1.5 overflow-y-auto rounded-md border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/40 p-2.5 text-meta">
                        {products.map((prod) => (
                          <label key={prod.id} className="flex cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={campProductIds.includes(prod.id)}
                              onChange={(e) => {
                                setCampProductIds((prev) =>
                                  e.target.checked
                                    ? [...prev, prod.id]
                                    : prev.filter((id) => id !== prod.id),
                                );
                                if (campErrors.products) {
                                  setCampErrors((p) => ({ ...p, products: undefined }));
                                }
                              }}
                              className="h-3.5 w-3.5 accent-[var(--admin-accent)]"
                            />
                            <span className="truncate">{prod.titlePt}</span>
                          </label>
                        ))}
                      </div>
                    ) : null}
                    {campErrors.products ? (
                      <p role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {campErrors.products}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="camp-override-rule" className="text-meta font-medium">
                      {t("adminStudio.campaigns.overrideRuleLabel")}
                    </label>
                    <select
                      id="camp-override-rule"
                      value={campOverrideRuleId}
                      onChange={(e) => setCampOverrideRuleId(e.target.value)}
                      className="jp-input"
                    >
                      <option value="">{t("adminStudio.campaigns.keepProductRuleOption")}</option>
                      {activeRulesForSelect.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                    <span className="text-meta text-[var(--admin-text-muted)]">
                      {t("adminStudio.campaigns.overrideRuleHint")}
                    </span>
                  </div>
                </div>
              </div>
            </AdminInlineFormPanel>
          ) : null}

          {filteredCampaigns.length === 0 ? (
            <EmptyStateCard
              icon={<Percent className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={
                showTrashCampaigns
                  ? t("adminStudio.trash.emptyTrashTitle")
                  : t("adminStudio.campaigns.emptyTitle")
              }
              description={
                showTrashCampaigns
                  ? t("adminStudio.trash.emptyTrashBody")
                  : t("adminStudio.campaigns.emptyBody")
              }
            />
          ) : (
            <div className="divide-y divide-[var(--color-hairline)]">
              {filteredCampaigns.map((camp) => {
                const isDeleted = Boolean(camp.deletedAt);
                const isBusy = busyCampaignId === camp.id;
                const statusInfo = campaignStatusInfo(camp);
                const overrideRule = camp.overrideCommercialRuleId
                  ? rules.find((r) => r.id === camp.overrideCommercialRuleId)?.name ?? null
                  : null;
                return (
                  <article
                    key={camp.id}
                    className="flex flex-col justify-between gap-4 p-5 xl:flex-row xl:items-center"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
                          <AdminTitleEditButton
                            label={camp.name}
                            editTooltipPrefix={t("adminStudio.editCta")}
                            disabled={isDeleted || isBusy}
                            onClick={() => openEditCampaignForm(camp)}
                          />
                        </h2>
                        <span
                          className={`rounded-pill px-2.5 py-0.5 text-meta font-semibold ${statusInfo.badgeClass}`}
                        >
                          {statusInfo.label}
                        </span>
                        {camp.badgePt ? (
                          <span className="rounded-pill bg-[var(--admin-accent-soft)] px-2.5 py-0.5 text-meta font-semibold text-[var(--admin-accent)]">
                            {camp.badgePt}
                          </span>
                        ) : null}
                      </div>
                      <p className="flex flex-wrap items-center gap-2 text-meta text-[var(--color-secondary)] tabular-nums">
                        <span className="font-semibold text-[var(--admin-positive)]">
                          −
                          {camp.discountType === "PERCENTAGE"
                            ? `${camp.discountValue}%`
                            : formatBrlCents(camp.discountValue, locale)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {formatShortDate(camp.startsAt)} → {formatShortDate(camp.endsAt)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {!camp.applicableProductIds || camp.applicableProductIds.length === 0
                            ? t("adminStudio.campaigns.scopeAll")
                            : t("adminStudio.campaigns.scopeCount", {
                                count: camp.applicableProductIds.length,
                              })}
                        </span>
                        {overrideRule ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{overrideRule}</span>
                          </>
                        ) : null}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {isDeleted ? (
                        <AdminRestoreButton
                          itemLabel={camp.name}
                          loading={isBusy}
                          onRestore={() => void handleRestoreCampaign(camp.id)}
                        />
                      ) : (
                        <>
                          <AdminActionButton
                            icon={<Pencil className="h-3.5 w-3.5" />}
                            label={t("adminStudio.editCta")}
                            tooltip={`${t("adminStudio.editCta")}: ${camp.name}`}
                            disabled={isBusy}
                            onClick={() => openEditCampaignForm(camp)}
                          />
                          <AdminActionButton
                            icon={<Power className="h-3.5 w-3.5" />}
                            label={
                              camp.isActive
                                ? t("adminStudio.toggleDeactivateCta")
                                : t("adminStudio.toggleActivateCta")
                            }
                            tooltip={
                              camp.isActive
                                ? `${t("adminStudio.toggleDeactivateCta")}: ${camp.name}`
                                : `${t("adminStudio.toggleActivateCta")}: ${camp.name}`
                            }
                            disabled={isBusy}
                            onClick={() => void handleToggleCampaignActive(camp.id, !camp.isActive)}
                          />
                          <ConfirmInlineAction
                            triggerLabel={t("adminStudio.deleteCta")}
                            triggerSrSuffix={camp.name}
                            confirmMessage={t("adminStudio.confirmDeleteTitle")}
                            confirmLabel={t("adminStudio.confirmDeleteCta")}
                            cancelLabel={t("adminStudio.cancelCta")}
                            loading={isBusy}
                            onConfirm={() => handleDeleteCampaign(camp.id)}
                          />
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
  );
}
