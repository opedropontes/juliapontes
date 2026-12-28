"use client";

import { Pencil, Plus, Power, Tag } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, type FormEvent } from "react";
import {
  AdminActionButton,
  AdminInlineFormPanel,
  AdminListToolbar,
  AdminPagination,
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
import type { AdminCouponRecord } from "@/domain/admin/types";
import { formatBrlCents, formatCentsForBrlInput, parseBrlReaisToCents } from "@/domain/billing/pricing";
import type { CouponDiscountType } from "@/domain/catalog/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { useTranslateKey } from "@/i18n/translate-key";

export interface CommercialCouponsPanelProps {
  readonly coupons: readonly AdminCouponRecord[];
  readonly showTrashCoupons: boolean;
  readonly setShowTrashCoupons: (value: boolean) => void;
  readonly locale: SupportedLocale;
  /** Recarrega a lista de cupons (e a de alunos) a partir do servidor. */
  readonly refreshCommercial: (includeDeletedCoupons?: boolean) => Promise<void>;
}

/**
 * Aba "Cupons" de `/admin/comercial`: CRUD de cupons (código, desconto percentual/fixo,
 * limite de usos, acúmulo com campanha), ativação, lixeira e restauração. A lista `coupons`
 * e o filtro de lixeira vivem no orquestrador (o refresh também recarrega a lista de alunos).
 *
 * @param props Cupons + setter, estado de lixeira e `refreshCommercial` do orquestrador.
 * @returns Seção com toolbar, formulário inline e listagem paginada de cupons.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <CommercialCouponsPanel coupons={coupons} setCoupons={setCoupons} showTrashCoupons={showTrashCoupons}
 *   setShowTrashCoupons={setShowTrashCoupons} refreshCommercial={refreshCommercial} />
 */
export function CommercialCouponsPanel({
  coupons,
  showTrashCoupons,
  setShowTrashCoupons,
  locale,
  refreshCommercial,
}: CommercialCouponsPanelProps) {
  const t = useTranslations();
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [loadingTrashCoupons, setLoadingTrashCoupons] = useState(false);
  const [busyCouponId, setBusyCouponId] = useState<string | null>(null);
  const [couponSearch, setCouponSearch] = useState("");
  const [couponPage, setCouponPage] = useState(1);
  const [couponPageSize, setCouponPageSize] = useState(10);

  const [showCouponForm, setShowCouponForm] = useState(false);
  const [editingCouponId, setEditingCouponId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [discountType, setDiscountType] = useState<CouponDiscountType>("PERCENTAGE");
  const [discountValue, setDiscountValue] = useState("10");
  const [maxUses, setMaxUses] = useState("");
  const [stackableWithCampaign, setStackableWithCampaign] = useState(false);
  const [singleUsePerPerson, setSingleUsePerPerson] = useState(false);
  const [savingCoupon, setSavingCoupon] = useState(false);
  const [couponErrors, setCouponErrors] = useState<{
    readonly code?: string;
    readonly value?: string;
    readonly maxUses?: string;
  }>({});

  async function handleToggleCouponsTrash() {
    const next = !showTrashCoupons;
    setLoadingTrashCoupons(true);
    try {
      if (next) setShowCouponForm(false);
      await refreshCommercial(next);
      setShowTrashCoupons(next);
      setCouponPage(1);
    } finally {
      setLoadingTrashCoupons(false);
    }
  }

  function openNewCouponForm() {
    setEditingCouponId(null);
    setCode("");
    setDiscountType("PERCENTAGE");
    setDiscountValue("10");
    setMaxUses("");
    setStackableWithCampaign(false);
    setCouponErrors({});
    setShowCouponForm(true);
  }

  function openEditCouponForm(c: AdminCouponRecord) {
    setEditingCouponId(c.id);
    setCode(c.code);
    setDiscountType(c.discountType);
    setDiscountValue(
      c.discountType === "PERCENTAGE"
        ? String(c.discountValue)
        : formatCentsForBrlInput(c.discountValue),
    );
    setMaxUses(c.maxUses !== null ? String(c.maxUses) : "");
    setStackableWithCampaign(c.stackableWithCampaign);
    setSingleUsePerPerson(c.singleUsePerPerson);
    setCouponErrors({});
    setShowCouponForm(true);
  }

  function parseCouponDiscountValue(): number | null {
    if (discountType === "PERCENTAGE") {
      const trimmed = discountValue.trim();
      if (!/^\d+$/u.test(trimmed)) return null;
      const pct = Number.parseInt(trimmed, 10);
      return pct >= 1 && pct <= 100 ? pct : null;
    }
    const cents = parseBrlReaisToCents(discountValue);
    if (cents === null || cents < 1 || cents > 500_000) return null;
    return cents;
  }

  async function handleCreateCoupon(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedCode = code.trim().toUpperCase();
    const parsedDiscountValue = parseCouponDiscountValue();
    const maxUsesTrimmed = maxUses.trim();
    const parsedMaxUses = maxUsesTrimmed
      ? /^\d+$/u.test(maxUsesTrimmed)
        ? Number.parseInt(maxUsesTrimmed, 10)
        : NaN
      : null;

    const nextErrors: { code?: string; value?: string; maxUses?: string } = {};
    if (
      normalizedCode.length < 3 ||
      normalizedCode.length > 32 ||
      !/^[A-Z0-9_-]+$/u.test(normalizedCode)
    ) {
      nextErrors.code = t("adminStudio.couponCodeInvalid");
    }
    if (parsedDiscountValue === null) {
      nextErrors.value =
        discountType === "PERCENTAGE"
          ? t("adminStudio.couponPercentInvalid")
          : t("adminStudio.couponFixedInvalid");
    }
    if (
      parsedMaxUses !== null &&
      (!Number.isInteger(parsedMaxUses) || parsedMaxUses < 1 || parsedMaxUses > 100_000)
    ) {
      nextErrors.maxUses = t("adminStudio.couponMaxUsesInvalid");
    }

    if (nextErrors.code || nextErrors.value || nextErrors.maxUses) {
      setCouponErrors(nextErrors);
      const firstId = nextErrors.code
        ? "coupon-code"
        : nextErrors.value
          ? "coupon-value"
          : "coupon-max";
      document.getElementById(firstId)?.focus();
      return;
    }

    setCouponErrors({});
    setSavingCoupon(true);
    try {
      const url = editingCouponId ? `/api/admin/coupons/${editingCouponId}` : "/api/admin/coupons";
      const res = await fetch(url, {
        method: editingCouponId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: normalizedCode,
          discountType,
          discountValue: parsedDiscountValue,
          stackableWithCampaign,
          singleUsePerPerson,
          ...(parsedMaxUses !== null ? { maxUses: parsedMaxUses } : {}),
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
      await refreshCommercial(showTrashCoupons);
      setEditingCouponId(null);
      setCode("");
      setDiscountType("PERCENTAGE");
      setDiscountValue("10");
      setMaxUses("");
      setStackableWithCampaign(false);
      setSingleUsePerPerson(false);
      setCouponErrors({});
      setShowCouponForm(false);
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
    } finally {
      setSavingCoupon(false);
    }
  }

  async function handleToggleCoupon(couponId: string, isActive: boolean) {
    setBusyCouponId(couponId);
    try {
      const res = await fetch(`/api/admin/coupons/${couponId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      if (res.ok) {
        await refreshCommercial(showTrashCoupons);
        pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setBusyCouponId(null);
    }
  }

  async function handleDeleteCoupon(couponId: string) {
    setBusyCouponId(couponId);
    try {
      const res = await fetch(`/api/admin/coupons/${couponId}`, { method: "DELETE" });
      if (res.ok) {
        await refreshCommercial(showTrashCoupons);
        pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setBusyCouponId(null);
    }
  }

  async function handleRestoreCoupon(couponId: string) {
    setBusyCouponId(couponId);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "COUPON", id: couponId }),
      });
      if (res.ok) {
        await refreshCommercial(showTrashCoupons);
        pushToast({ tone: "success", title: t("adminStudio.trash.restoredSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setBusyCouponId(null);
    }
  }

  const filteredCoupons = useMemo(() => {
    const q = couponSearch.trim().toLowerCase();
    return coupons.filter((c) => {
      if (showTrashCoupons ? !c.deletedAt : Boolean(c.deletedAt)) return false;
      if (q && !c.code.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [coupons, couponSearch, showTrashCoupons]);

  const pagedCoupons = useMemo(() => {
    const safe = Math.min(couponPage, Math.max(1, Math.ceil(filteredCoupons.length / couponPageSize)));
    return filteredCoupons.slice((safe - 1) * couponPageSize, safe * couponPageSize);
  }, [filteredCoupons, couponPage, couponPageSize]);

  return (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={couponSearch}
            onSearchChange={(val) => {
              setCouponSearch(val);
              setCouponPage(1);
            }}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={filteredCoupons.length}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <AdminTrashToggle
                  showingTrash={showTrashCoupons}
                  loading={loadingTrashCoupons}
                  onToggle={() => void handleToggleCouponsTrash()}
                />
                {!showTrashCoupons && (!showCouponForm || editingCouponId) ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={t("adminStudio.toggleNewCouponCta")}
                    tooltip={t("adminStudio.toggleNewCouponCta")}
                    variant="primary"
                    onClick={openNewCouponForm}
                  />
                ) : null}
              </div>
            }
          />

          {showCouponForm ? (
            <AdminInlineFormPanel
              noValidate
              title={
                editingCouponId
                  ? t("adminStudio.editCouponTitle")
                  : t("adminStudio.toggleNewCouponCta")
              }
              onSubmit={(e) => void handleCreateCoupon(e)}
              onCancel={() => {
                setCouponErrors({});
                setEditingCouponId(null);
                setShowCouponForm(false);
              }}
              cancelLabel={t("adminStudio.cancelCta")}
              submitLabel={editingCouponId ? t("adminStudio.saveCta") : t("adminStudio.createCouponCta")}
              savingLabel={t("adminStudio.savingCta")}
              saving={savingCoupon}
            >
              <div className="space-y-4 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="coupon-code" className="text-meta font-medium">
                      {t("adminStudio.couponCodeLabel")}
                    </label>
                    <input
                      id="coupon-code"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      required
                      aria-invalid={Boolean(couponErrors.code)}
                      aria-describedby={couponErrors.code ? "coupon-code-error" : undefined}
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value.toUpperCase());
                        if (couponErrors.code) setCouponErrors((prev) => ({ ...prev, code: undefined }));
                      }}
                      className="jp-input"
                    />
                    {couponErrors.code ? (
                      <p id="coupon-code-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {couponErrors.code}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="coupon-type" className="text-meta font-medium">
                      {t("adminStudio.couponTypeLabel")}
                    </label>
                    <select
                      id="coupon-type"
                      value={discountType}
                      onChange={(e) => {
                        const nextType = e.target.value as CouponDiscountType;
                        setDiscountType(nextType);
                        setCouponErrors((prev) => ({ ...prev, value: undefined }));
                        if (nextType === "FIXED_CENTS") {
                          const pct = /^\d+$/u.test(discountValue.trim())
                            ? Number.parseInt(discountValue.trim(), 10)
                            : 25;
                          const reais = pct >= 1 && pct <= 5000 ? pct : 25;
                          setDiscountValue(formatCentsForBrlInput(reais * 100));
                        } else {
                          const cents = parseBrlReaisToCents(discountValue);
                          const whole = cents !== null ? Math.trunc(cents / 100) : 10;
                          setDiscountValue(String(whole >= 1 && whole <= 100 ? whole : 10));
                        }
                      }}
                      className="jp-input"
                    >
                      <option value="PERCENTAGE">{t("adminStudio.couponTypePercent")}</option>
                      <option value="FIXED_CENTS">{t("adminStudio.couponTypeFixed")}</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="coupon-value" className="text-meta font-medium">
                      {discountType === "PERCENTAGE"
                        ? t("adminStudio.couponValuePercentLabel")
                        : t("adminStudio.couponValueFixedLabel")}
                    </label>
                    <div className="relative flex items-center">
                      {discountType === "FIXED_CENTS" ? (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 text-meta font-semibold text-[var(--admin-text-muted)]"
                        >
                          R$
                        </span>
                      ) : null}
                      <input
                        id="coupon-value"
                        type="text"
                        inputMode={discountType === "PERCENTAGE" ? "numeric" : "decimal"}
                        autoComplete="off"
                        spellCheck={false}
                        required
                        placeholder={discountType === "PERCENTAGE" ? "10" : "25,00"}
                        aria-invalid={Boolean(couponErrors.value)}
                        aria-describedby={couponErrors.value ? "coupon-value-error" : undefined}
                        value={discountValue}
                        onKeyDown={
                          discountType === "PERCENTAGE"
                            ? handleIntegerKeyDown
                            : handleBrlDecimalKeyDown
                        }
                        onChange={(e) => {
                          const clean =
                            discountType === "PERCENTAGE"
                              ? sanitizeIntegerInput(e.target.value)
                              : sanitizeBrlDecimalInput(e.target.value);
                          setDiscountValue(clean);
                          if (couponErrors.value) setCouponErrors((prev) => ({ ...prev, value: undefined }));
                        }}
                        onBlur={() => {
                          if (!discountValue.trim()) return;
                          const parsed = parseCouponDiscountValue();
                          if (parsed === null) {
                            setCouponErrors((prev) => ({
                              ...prev,
                              value:
                                discountType === "PERCENTAGE"
                                  ? t("adminStudio.couponPercentInvalid")
                                  : t("adminStudio.couponFixedInvalid"),
                            }));
                          } else {
                            if (discountType === "FIXED_CENTS") {
                              setDiscountValue(formatCentsForBrlInput(parsed));
                            }
                            setCouponErrors((prev) => ({ ...prev, value: undefined }));
                          }
                        }}
                        className={`jp-input tabular-nums ${discountType === "FIXED_CENTS" ? "pl-10" : "pr-8"}`}
                      />
                      {discountType === "PERCENTAGE" ? (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute right-3 text-meta font-semibold text-[var(--admin-text-muted)]"
                        >
                          %
                        </span>
                      ) : null}
                    </div>
                    {couponErrors.value ? (
                      <p id="coupon-value-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {couponErrors.value}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="coupon-max" className="text-meta font-medium">
                      {t("adminStudio.couponMaxUsesLabel")}
                    </label>
                    <input
                      id="coupon-max"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      autoComplete="off"
                      aria-invalid={Boolean(couponErrors.maxUses)}
                      aria-describedby={couponErrors.maxUses ? "coupon-max-error" : undefined}
                      value={maxUses}
                      onKeyDown={handleIntegerKeyDown}
                      onChange={(e) => {
                        setMaxUses(sanitizeIntegerInput(e.target.value));
                        if (couponErrors.maxUses) {
                          setCouponErrors((prev) => ({ ...prev, maxUses: undefined }));
                        }
                      }}
                      className="jp-input tabular-nums"
                    />
                    {couponErrors.maxUses ? (
                      <p id="coupon-max-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {couponErrors.maxUses}
                      </p>
                    ) : null}
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-2 border-t border-[var(--admin-border)] pt-3 text-meta text-[var(--admin-text)]">
                  <input
                    id="coupon-stackable"
                    type="checkbox"
                    checked={stackableWithCampaign}
                    onChange={(e) => setStackableWithCampaign(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--admin-accent)]"
                  />
                  <span>
                    <span className="font-medium">{t("adminStudio.couponStackableLabel")}</span>
                    <span className="block text-meta text-[var(--admin-text-muted)]">
                      {t("adminStudio.couponStackableHint")}
                    </span>
                  </span>
                </label>

                <label className="flex cursor-pointer items-start gap-2 border-t border-[var(--admin-border)] pt-3 text-meta text-[var(--admin-text)]">
                  <input
                    id="coupon-single-use"
                    type="checkbox"
                    checked={singleUsePerPerson}
                    onChange={(e) => setSingleUsePerPerson(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--admin-accent)]"
                  />
                  <span>
                    <span className="font-medium">{t("adminStudio.couponSingleUseLabel")}</span>
                    <span className="block text-meta text-[var(--admin-text-muted)]">
                      {t("adminStudio.couponSingleUseHint")}
                    </span>
                  </span>
                </label>
              </div>
            </AdminInlineFormPanel>
          ) : null}

          {filteredCoupons.length === 0 ? (
            <EmptyStateCard
              icon={<Tag className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={
                showTrashCoupons
                  ? t("adminStudio.trash.emptyTrashTitle")
                  : t("adminStudio.emptyCoupons")
              }
              description={
                showTrashCoupons
                  ? t("adminStudio.trash.emptyTrashBody")
                  : t("adminStudio.commercialSubtitle")
              }
            />
          ) : (
            <>
              <div tabIndex={0} role="region" aria-label={t("adminStudio.tabCoupons")} className="jp-table-wrap rounded-none border-0">
                <table className="text-left text-meta">
                  <caption className="visually-hidden">{t("adminStudio.tabCoupons")}</caption>
                  <thead className="text-[var(--color-secondary)]">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.couponCodeLabel")}</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.discount")}</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.couponCampaignRuleCol")}</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.uses")}</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.status")}</th>
                      <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t("adminStudio.table.action")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-hairline)]">
                    {pagedCoupons.map((c) => {
                      const isDeleted = Boolean(c.deletedAt);
                      const isBusy = busyCouponId === c.id;
                      return (
                        <tr key={c.id}>
                          <td className="px-4 py-3 font-semibold text-[var(--color-primary)]">
                            <AdminTitleEditButton
                              label={c.code}
                              editTooltipPrefix={t("adminStudio.editCta")}
                              disabled={isDeleted || isBusy}
                              onClick={() => openEditCouponForm(c)}
                            />
                          </td>
                          <td className="px-4 py-3 tabular-nums">
                            {c.discountType === "PERCENTAGE"
                              ? `${c.discountValue}%`
                              : formatBrlCents(c.discountValue, locale)}
                          </td>
                          <td className="px-4 py-3 text-[var(--color-secondary)]">
                            <span>
                              {c.stackableWithCampaign
                                ? t("adminStudio.couponStackableBadge")
                                : t("adminStudio.couponBestDiscountBadge")}
                            </span>
                            {c.singleUsePerPerson ? (
                              <span className="mt-1 block w-fit rounded-pill bg-[var(--admin-accent-soft)] px-2 py-0.5 text-meta font-semibold text-[var(--admin-accent)]">
                                {t("adminStudio.couponSingleUseBadge")}
                              </span>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 tabular-nums text-[var(--color-secondary)]">
                            {c.currentUses} / {c.maxUses ?? "∞"}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-pill px-2 py-0.5 text-meta font-semibold ${
                                isDeleted
                                  ? "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]"
                                  : c.isActive
                                    ? "bg-[var(--color-success-bg)] text-[var(--color-success-text)]"
                                    : "bg-[var(--color-subtle)] text-[var(--color-secondary)]"
                              }`}
                            >
                              {isDeleted
                                ? t("adminStudio.trash.deletedBadge")
                                : c.isActive
                                  ? t("adminStudio.activeBadge")
                                  : t("adminStudio.inactiveBadge")}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex flex-wrap justify-end gap-2">
                              {isDeleted ? (
                                <AdminRestoreButton
                                  itemLabel={c.code}
                                  loading={isBusy}
                                  onRestore={() => void handleRestoreCoupon(c.id)}
                                />
                              ) : (
                                <>
                                  <AdminActionButton
                                    icon={<Pencil className="h-3.5 w-3.5" />}
                                    label={t("adminStudio.editCta")}
                                    tooltip={`${t("adminStudio.editCta")}: ${c.code}`}
                                    disabled={isBusy}
                                    onClick={() => openEditCouponForm(c)}
                                  />
                                  <AdminActionButton
                                    icon={<Power className="h-3.5 w-3.5" />}
                                    label={
                                      c.isActive
                                        ? t("adminStudio.toggleDeactivateCta")
                                        : t("adminStudio.toggleActivateCta")
                                    }
                                    tooltip={
                                      c.isActive
                                        ? `${t("adminStudio.toggleDeactivateCta")}: ${c.code}`
                                        : `${t("adminStudio.toggleActivateCta")}: ${c.code}`
                                    }
                                    disabled={isBusy}
                                    onClick={() => void handleToggleCoupon(c.id, !c.isActive)}
                                  />
                                  <ConfirmInlineAction
                                    triggerLabel={t("adminStudio.deleteCta")}
                                    triggerSrSuffix={c.code}
                                    confirmMessage={t("adminStudio.confirmDeleteTitle")}
                                    confirmLabel={t("adminStudio.confirmDeleteCta")}
                                    cancelLabel={t("adminStudio.cancelCta")}
                                    loading={isBusy}
                                    onConfirm={() => handleDeleteCoupon(c.id)}
                                  />
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <AdminPagination
                totalItems={filteredCoupons.length}
                page={couponPage}
                pageSize={couponPageSize}
                onPageChange={setCouponPage}
                onPageSizeChange={setCouponPageSize}
              />
            </>
          )}
        </section>
  );
}
