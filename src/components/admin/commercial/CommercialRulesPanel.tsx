"use client";

import { CreditCard, Pencil, Plus } from "lucide-react";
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
import type { AdminCommercialRuleRecord } from "@/domain/admin/types";
import { formatBrlCents, formatCentsForBrlInput, parseBrlReaisToCents } from "@/domain/billing/pricing";
import type { PaymentMethod } from "@/domain/catalog/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { useTranslateKey } from "@/i18n/translate-key";

const ALL_PAYMENT_METHODS: readonly PaymentMethod[] = ["PIX", "CREDIT_CARD", "BOLETO"];

export interface CommercialRulesPanelProps {
  readonly rules: readonly AdminCommercialRuleRecord[];
  readonly setRules: Dispatch<SetStateAction<readonly AdminCommercialRuleRecord[]>>;
  readonly locale: SupportedLocale;
}

/**
 * Condições comerciais de `/admin/comercial/condicoes`: CRUD de regras de pagamento
 * (métodos aceitos, parcelamento, desconto PIX, regra padrão), com busca, lixeira e restauração.
 * A lista `rules` vive no cliente da rota (`CommercialRulesClient`); campanhas e cursos
 * consomem as regras pela API.
 *
 * @param props Lista de regras + setter vindos do cliente da rota.
 * @returns Seção com toolbar, formulário inline e listagem de regras.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <CommercialRulesPanel rules={rules} setRules={setRules} locale="pt" />
 */
export function CommercialRulesPanel({ rules, setRules, locale }: CommercialRulesPanelProps) {
  const t = useTranslations();
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [ruleSearch, setRuleSearch] = useState("");
  const [showTrashRules, setShowTrashRules] = useState(false);
  const [loadingTrashRules, setLoadingTrashRules] = useState(false);
  const [showRuleForm, setShowRuleForm] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleName, setRuleName] = useState("");
  const [ruleDescription, setRuleDescription] = useState("");
  const [ruleMethods, setRuleMethods] = useState<PaymentMethod[]>(["PIX", "CREDIT_CARD", "BOLETO"]);
  const [ruleMaxInstallments, setRuleMaxInstallments] = useState("6");
  const [ruleMinInstallmentReais, setRuleMinInstallmentReais] = useState("30,00");
  const [rulePixDiscountPct, setRulePixDiscountPct] = useState("5");
  const [ruleIsDefault, setRuleIsDefault] = useState(false);
  const [savingRule, setSavingRule] = useState(false);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [ruleErrors, setRuleErrors] = useState<{
    readonly name?: string;
    readonly methods?: string;
    readonly minInstallment?: string;
    readonly pixDiscount?: string;
  }>({});

  const editingRuleIsDefault = useMemo(
    () => Boolean(editingRuleId && rules.some((r) => r.id === editingRuleId && r.isDefault)),
    [editingRuleId, rules],
  );

  function paymentMethodLabel(method: PaymentMethod): string {
    switch (method) {
      case "PIX":
        return t("billing.methodPix");
      case "CREDIT_CARD":
        return t("billing.methodCard");
      case "BOLETO":
        return t("billing.methodBoleto");
    }
  }

  async function refreshRules(includeDeleted = showTrashRules) {
    const res = await fetch(
      includeDeleted ? "/api/admin/commercial-rules?includeDeleted=1" : "/api/admin/commercial-rules",
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as {
        readonly rules?: readonly AdminCommercialRuleRecord[];
      };
      setRules(data.rules ?? []);
    }
  }

  async function handleToggleRulesTrash() {
    const next = !showTrashRules;
    setLoadingTrashRules(true);
    try {
      if (next) setShowRuleForm(false);
      await refreshRules(next);
      setShowTrashRules(next);
    } finally {
      setLoadingTrashRules(false);
    }
  }

  function openNewRuleForm() {
    setEditingRuleId(null);
    setRuleName("");
    setRuleDescription("");
    setRuleMethods(["PIX", "CREDIT_CARD", "BOLETO"]);
    setRuleMaxInstallments("6");
    setRuleMinInstallmentReais("30,00");
    setRulePixDiscountPct("5");
    setRuleIsDefault(false);
    setRuleErrors({});
    setShowRuleForm(true);
  }

  function openEditRuleForm(rule: AdminCommercialRuleRecord) {
    setEditingRuleId(rule.id);
    setRuleName(rule.name);
    setRuleDescription(rule.description ?? "");
    setRuleMethods([...rule.acceptedPaymentMethods]);
    setRuleMaxInstallments(String(rule.maxInstallments));
    setRuleMinInstallmentReais(formatCentsForBrlInput(rule.minInstallmentCents));
    setRulePixDiscountPct(String(rule.pixDiscountPct));
    setRuleIsDefault(rule.isDefault);
    setRuleErrors({});
    setShowRuleForm(true);
  }

  function toggleRuleMethod(method: PaymentMethod) {
    setRuleMethods((prev) => {
      const next = prev.includes(method) ? prev.filter((m) => m !== method) : [...prev, method];
      if (next.length > 0 && ruleErrors.methods) {
        setRuleErrors((e) => ({ ...e, methods: undefined }));
      }
      return next;
    });
  }

  async function handleSaveRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = ruleName.trim();
    const minInstallmentCents = parseBrlReaisToCents(ruleMinInstallmentReais);
    const pixPctRaw = rulePixDiscountPct.trim() || "0";
    const pixPct = /^\d+$/u.test(pixPctRaw) ? Number.parseInt(pixPctRaw, 10) : NaN;

    const nextErrors: {
      name?: string;
      methods?: string;
      minInstallment?: string;
      pixDiscount?: string;
    } = {};

    if (trimmedName.length < 2) nextErrors.name = t("adminStudio.commercialRules.nameInvalid");
    if (ruleMethods.length === 0) nextErrors.methods = t("adminStudio.commercialRules.methodsRequired");
    if (minInstallmentCents === null || minInstallmentCents < 100 || minInstallmentCents > 500_000) {
      nextErrors.minInstallment = t("adminStudio.commercialRules.minInstallmentInvalid");
    }
    if (!Number.isInteger(pixPct) || pixPct < 0 || pixPct > 50) {
      nextErrors.pixDiscount = t("adminStudio.commercialRules.pixDiscountInvalid");
    }

    if (nextErrors.name || nextErrors.methods || nextErrors.minInstallment || nextErrors.pixDiscount) {
      setRuleErrors(nextErrors);
      return;
    }

    setRuleErrors({});
    setSavingRule(true);
    try {
      const url = editingRuleId
        ? `/api/admin/commercial-rules/${editingRuleId}`
        : "/api/admin/commercial-rules";
      const res = await fetch(url, {
        method: editingRuleId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingRuleId ? { id: editingRuleId } : {}),
          name: trimmedName,
          description: ruleDescription.trim() || null,
          acceptedPaymentMethods: ruleMethods,
          maxInstallments: Number.parseInt(ruleMaxInstallments, 10) || 1,
          minInstallmentCents,
          pixDiscountPct: pixPct,
          isDefault: ruleIsDefault,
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
      await refreshRules(showTrashRules);
      setShowRuleForm(false);
      setEditingRuleId(null);
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
    } finally {
      setSavingRule(false);
    }
  }

  async function handleDeleteRule(ruleId: string) {
    setBusyRuleId(ruleId);
    try {
      const res = await fetch(`/api/admin/commercial-rules/${ruleId}`, { method: "DELETE" });
      const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      await refreshRules(showTrashRules);
      pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
    } finally {
      setBusyRuleId(null);
    }
  }

  async function handleRestoreRule(ruleId: string) {
    setBusyRuleId(ruleId);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "COMMERCIAL_RULE", id: ruleId }),
      });
      if (!res.ok) {
        pushToast({ tone: "error", title: t("errors.generic") });
        return;
      }
      await refreshRules(showTrashRules);
      pushToast({ tone: "success", title: t("adminStudio.trash.restoredSuccess") });
    } finally {
      setBusyRuleId(null);
    }
  }

  const filteredRules = useMemo(() => {
    const q = ruleSearch.trim().toLowerCase();
    return rules.filter((r) => {
      if (showTrashRules ? !r.deletedAt : Boolean(r.deletedAt)) return false;
      if (q && !`${r.name} ${r.description ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rules, ruleSearch, showTrashRules]);

  return (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={ruleSearch}
            onSearchChange={setRuleSearch}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={filteredRules.length}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <AdminTrashToggle
                  showingTrash={showTrashRules}
                  loading={loadingTrashRules}
                  onToggle={() => void handleToggleRulesTrash()}
                />
                {!showTrashRules && (!showRuleForm || editingRuleId) ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={t("adminStudio.commercialRules.newCta")}
                    tooltip={t("adminStudio.commercialRules.newCta")}
                    variant="primary"
                    onClick={openNewRuleForm}
                  />
                ) : null}
              </div>
            }
          />

          {showRuleForm ? (
            <AdminInlineFormPanel
              noValidate
              title={
                editingRuleId
                  ? t("adminStudio.commercialRules.editTitle")
                  : t("adminStudio.commercialRules.newCta")
              }
              onSubmit={(e) => void handleSaveRule(e)}
              onCancel={() => {
                setShowRuleForm(false);
                setEditingRuleId(null);
                setRuleErrors({});
              }}
              cancelLabel={t("adminStudio.cancelCta")}
              submitLabel={t("adminStudio.saveCta")}
              savingLabel={t("adminStudio.savingCta")}
              saving={savingRule}
            >
              <div className="space-y-4 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="rule-name" className="text-meta font-medium">
                      {t("adminStudio.commercialRules.nameLabel")}
                    </label>
                    <input
                      id="rule-name"
                      type="text"
                      required
                      aria-invalid={Boolean(ruleErrors.name)}
                      aria-describedby={ruleErrors.name ? "rule-name-error" : undefined}
                      value={ruleName}
                      onChange={(e) => {
                        setRuleName(e.target.value);
                        if (ruleErrors.name) setRuleErrors((p) => ({ ...p, name: undefined }));
                      }}
                      className="jp-input"
                    />
                    {ruleErrors.name ? (
                      <p id="rule-name-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {ruleErrors.name}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="rule-description" className="text-meta font-medium">
                      {t("adminStudio.commercialRules.descriptionLabel")}
                    </label>
                    <input
                      id="rule-description"
                      type="text"
                      value={ruleDescription}
                      onChange={(e) => setRuleDescription(e.target.value)}
                      className="jp-input"
                    />
                  </div>
                </div>

                <fieldset className="flex flex-col gap-2">
                  <legend className="text-meta font-medium text-[var(--admin-text)]">
                    {t("adminStudio.commercialRules.methodsLabel")}
                  </legend>
                  <div className="flex flex-wrap gap-3">
                    {ALL_PAYMENT_METHODS.map((method) => (
                      <label
                        key={method}
                        className="flex cursor-pointer items-center gap-2 rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface-muted)]/50 px-3 py-2 text-meta font-medium text-[var(--admin-text)]"
                      >
                        <input
                          type="checkbox"
                          checked={ruleMethods.includes(method)}
                          onChange={() => toggleRuleMethod(method)}
                          className="h-6 w-6 accent-[var(--admin-accent)]"
                        />
                        <span>{paymentMethodLabel(method)}</span>
                      </label>
                    ))}
                  </div>
                  {ruleErrors.methods ? (
                    <p role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                      {ruleErrors.methods}
                    </p>
                  ) : null}
                </fieldset>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="rule-max-installments" className="text-meta font-medium">
                      {t("adminStudio.commercialRules.maxInstallmentsLabel")}
                    </label>
                    <select
                      id="rule-max-installments"
                      value={ruleMaxInstallments}
                      onChange={(e) => setRuleMaxInstallments(e.target.value)}
                      className="jp-input tabular-nums"
                    >
                      {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                        <option key={n} value={String(n)}>
                          {n}x
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="rule-min-installment" className="text-meta font-medium">
                      {t("adminStudio.commercialRules.minInstallmentLabel")}
                    </label>
                    <div className="relative flex items-center">
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 text-meta font-semibold text-[var(--admin-text-muted)]"
                      >
                        R$
                      </span>
                      <input
                        id="rule-min-installment"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={Boolean(ruleErrors.minInstallment)}
                        value={ruleMinInstallmentReais}
                        onKeyDown={handleBrlDecimalKeyDown}
                        onChange={(e) => {
                          setRuleMinInstallmentReais(sanitizeBrlDecimalInput(e.target.value));
                          if (ruleErrors.minInstallment) {
                            setRuleErrors((p) => ({ ...p, minInstallment: undefined }));
                          }
                        }}
                        onBlur={() => {
                          const cents = parseBrlReaisToCents(ruleMinInstallmentReais);
                          if (cents !== null && cents >= 100) {
                            setRuleMinInstallmentReais(formatCentsForBrlInput(cents));
                          }
                        }}
                        className="jp-input pl-10 tabular-nums"
                      />
                    </div>
                    {ruleErrors.minInstallment ? (
                      <p role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {ruleErrors.minInstallment}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="rule-pix-discount" className="text-meta font-medium">
                      {t("adminStudio.commercialRules.pixDiscountLabel")}
                    </label>
                    <div className="relative flex items-center">
                      <input
                        id="rule-pix-discount"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        aria-invalid={Boolean(ruleErrors.pixDiscount)}
                        value={rulePixDiscountPct}
                        onKeyDown={handleIntegerKeyDown}
                        onChange={(e) => {
                          setRulePixDiscountPct(sanitizeIntegerInput(e.target.value));
                          if (ruleErrors.pixDiscount) {
                            setRuleErrors((p) => ({ ...p, pixDiscount: undefined }));
                          }
                        }}
                        className="jp-input pr-8 tabular-nums"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute right-3 text-meta font-semibold text-[var(--admin-text-muted)]"
                      >
                        %
                      </span>
                    </div>
                    {ruleErrors.pixDiscount ? (
                      <p role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {ruleErrors.pixDiscount}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="border-t border-[var(--admin-border)] pt-3">
                  <label
                    className={`flex items-center gap-2 text-meta text-[var(--admin-text)] ${
                      editingRuleIsDefault ? "cursor-not-allowed" : "cursor-pointer"
                    }`}
                  >
                    <input
                      id="rule-is-default"
                      type="checkbox"
                      checked={ruleIsDefault}
                      disabled={editingRuleIsDefault}
                      aria-describedby={editingRuleIsDefault ? "rule-is-default-hint" : undefined}
                      onChange={(e) => setRuleIsDefault(e.target.checked)}
                      className="h-6 w-6 accent-[var(--admin-accent)] disabled:cursor-not-allowed disabled:opacity-60"
                    />
                    <span>{t("adminStudio.commercialRules.isDefaultLabel")}</span>
                  </label>
                  {editingRuleIsDefault ? (
                    <p
                      id="rule-is-default-hint"
                      className="mt-1 text-meta text-[var(--admin-text-muted)]"
                    >
                      {t("adminStudio.commercialRules.isDefaultLockedHint")}
                    </p>
                  ) : null}
                </div>
              </div>
            </AdminInlineFormPanel>
          ) : null}

          {filteredRules.length === 0 ? (
            <EmptyStateCard
              icon={<CreditCard className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={
                showTrashRules
                  ? t("adminStudio.trash.emptyTrashTitle")
                  : t("adminStudio.commercialRules.emptyTitle")
              }
              description={
                showTrashRules
                  ? t("adminStudio.trash.emptyTrashBody")
                  : t("adminStudio.commercialRules.emptyBody")
              }
            />
          ) : (
            <div className="divide-y divide-[var(--color-hairline)]">
              {filteredRules.map((rule) => {
                const isDeleted = Boolean(rule.deletedAt);
                const isBusy = busyRuleId === rule.id;
                return (
                  <article
                    key={rule.id}
                    className="flex flex-col justify-between gap-4 p-5 xl:flex-row xl:items-center"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
                          <AdminTitleEditButton
                            label={rule.name}
                            editTooltipPrefix={t("adminStudio.editCta")}
                            disabled={isDeleted || isBusy}
                            onClick={() => openEditRuleForm(rule)}
                          />
                        </h2>
                        {rule.isDefault && !isDeleted ? (
                          <span className="rounded-pill bg-[var(--admin-positive-soft)] px-2.5 py-0.5 text-meta font-semibold text-[var(--admin-positive)]">
                            {t("adminStudio.commercialRules.defaultBadge")}
                          </span>
                        ) : null}
                        {isDeleted ? (
                          <span className="rounded-pill bg-[var(--admin-alert-soft)] px-2.5 py-0.5 text-meta font-semibold text-[var(--admin-alert)]">
                            {t("adminStudio.trash.deletedBadge")}
                          </span>
                        ) : null}
                      </div>
                      {rule.description ? (
                        <p className="text-meta text-[var(--admin-text-muted)]">{rule.description}</p>
                      ) : null}
                      <p className="flex flex-wrap items-center gap-2 text-meta text-[var(--color-secondary)] tabular-nums">
                        <span>
                          {rule.acceptedPaymentMethods.map((m) => paymentMethodLabel(m)).join(" · ")}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {t("adminStudio.commercialRules.installmentsSummary", {
                            max: rule.maxInstallments,
                            min: formatBrlCents(rule.minInstallmentCents, locale),
                          })}
                        </span>
                        {rule.pixDiscountPct > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[var(--admin-positive)]">
                              {t("adminStudio.commercialRules.pixSummary", {
                                pct: rule.pixDiscountPct,
                              })}
                            </span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <span>
                          {t("adminStudio.commercialRules.linkedProductsCount", {
                            count: rule.linkedProductsCount,
                          })}
                        </span>
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {isDeleted ? (
                        <AdminRestoreButton
                          itemLabel={rule.name}
                          loading={isBusy}
                          onRestore={() => void handleRestoreRule(rule.id)}
                        />
                      ) : (
                        <>
                          <AdminActionButton
                            icon={<Pencil className="h-3.5 w-3.5" />}
                            label={t("adminStudio.editCta")}
                            tooltip={`${t("adminStudio.editCta")}: ${rule.name}`}
                            disabled={isBusy}
                            onClick={() => openEditRuleForm(rule)}
                          />
                          {!rule.isDefault ? (
                            <ConfirmInlineAction
                              triggerLabel={t("adminStudio.deleteCta")}
                              triggerSrSuffix={rule.name}
                              confirmMessage={t("adminStudio.commercialRules.confirmDeleteMessage")}
                              confirmLabel={t("adminStudio.confirmDeleteCta")}
                              cancelLabel={t("adminStudio.cancelCta")}
                              loading={isBusy}
                              onConfirm={() => handleDeleteRule(rule.id)}
                            />
                          ) : null}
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
