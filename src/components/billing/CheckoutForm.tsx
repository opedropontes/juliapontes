"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { FieldError } from "@/components/ui/FieldError";
import { useFieldValidation } from "@/components/ui/use-field-validation";
import { isValidCpfOrCnpj } from "@/domain/billing/cpf-cnpj";
import { formatBrlCents, type PricingCalculation } from "@/domain/billing/pricing";
import type {
  CatalogProductDetail,
  CohortSummary,
  PaymentMethod,
} from "@/domain/catalog/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { Link } from "@/i18n/navigation";

export interface CheckoutFormProps {
  readonly locale: SupportedLocale;
  readonly product: CatalogProductDetail;
  readonly selectedCohort: CohortSummary | null;
  readonly initialPricing: PricingCalculation;
  readonly isLocalSandboxMode: boolean;
}

interface CreatedOrderView {
  readonly id: string;
  readonly status: string;
  readonly subtotalCents: number;
  readonly discountCents: number;
  readonly totalCents: number;
  readonly paymentMethod: PaymentMethod;
  readonly installments: number;
  readonly providerPaymentId: string | null;
  readonly checkoutUrl: string | null;
  readonly pixCopyPaste: string | null;
}

function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "00000000-0000-4000-8000-000000000000";
}

/**
 * Formulário de checkout em escopo mínimo SAQ-A (`ADR-0002`).
 * Nunca coleta número de cartão ou CVV; valida cupom e valores no servidor.
 */
export function CheckoutForm({
  locale,
  product,
  selectedCohort,
  initialPricing,
  isLocalSandboxMode,
}: CheckoutFormProps) {
  const t = useTranslations();
  const validation = useFieldValidation();

  const initialMethod: PaymentMethod = initialPricing.acceptedPaymentMethods[0] ?? "PIX";
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(initialMethod);
  const [installments, setInstallments] = useState<number>(1);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(initialPricing.couponCode);
  const [pricing, setPricing] = useState<PricingCalculation>(initialPricing);

  const [cpfCnpj, setCpfCnpj] = useState("");
  const [cpfInvalid, setCpfInvalid] = useState(false);
  const [phone, setPhone] = useState("");
  const [postalCode, setPostalCode] = useState("");

  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => createIdempotencyKey());
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmingSandbox, setConfirmingSandbox] = useState(false);
  const [copiedPix, setCopiedPix] = useState(false);

  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<CreatedOrderView | null>(null);
  const [sandboxFlag, setSandboxFlag] = useState<boolean>(isLocalSandboxMode);
  const [paidConfirmed, setPaidConfirmed] = useState(false);

  const canInstallment =
    paymentMethod === "CREDIT_CARD" &&
    product.billingInterval === "ONE_TIME" &&
    pricing.maxInstallments > 1;

  const translateKey = (key: string): string => {
    try {
      return t(key as never);
    } catch {
      return t("errors.generic");
    }
  };

  async function refreshPreview(next: {
    readonly method: PaymentMethod;
    readonly nextInstallments: number;
    readonly coupon: string | null;
  }) {
    setErrorKey(null);
    setStatusMessage(null);
    setApplyingCoupon(true);
    try {
      const response = await fetch("/api/checkout/preview", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept-Language": locale === "it" ? "it" : "pt-BR",
        },
        body: JSON.stringify({
          productId: product.id,
          cohortId: selectedCohort?.id ?? null,
          couponCode: next.coupon && next.coupon.trim().length > 0 ? next.coupon.trim() : null,
          paymentMethod: next.method,
          installments: next.nextInstallments,
        }),
      });

      const data = (await response.json()) as {
        readonly preview?: { readonly pricing: PricingCalculation };
        readonly error?: { readonly messageKey?: string };
      };

      if (!response.ok || !data.preview) {
        setErrorKey(data.error?.messageKey ?? "errors.generic");
        return;
      }

      setPricing(data.preview.pricing);
      setAppliedCoupon(data.preview.pricing.couponCode);
      if (next.nextInstallments > data.preview.pricing.maxInstallments) {
        setInstallments(1);
      }
      setIdempotencyKey(createIdempotencyKey());
      if (data.preview.pricing.couponCode) {
        setStatusMessage(
          t("billing.couponApplied", { code: data.preview.pricing.couponCode }),
        );
      }
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setApplyingCoupon(false);
    }
  }

  function handleMethodChange(nextMethod: PaymentMethod) {
    const nextInst = nextMethod === "CREDIT_CARD" ? installments : 1;
    setPaymentMethod(nextMethod);
    setInstallments(nextInst);
    setIdempotencyKey(createIdempotencyKey());
    void refreshPreview({
      method: nextMethod,
      nextInstallments: nextInst,
      coupon: appliedCoupon,
    });
  }

  function handleInstallmentsChange(nextInst: number) {
    setInstallments(nextInst);
    setIdempotencyKey(createIdempotencyKey());
    void refreshPreview({
      method: paymentMethod,
      nextInstallments: nextInst,
      coupon: appliedCoupon,
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formValid = validation.validateSubmit(event.currentTarget);
    const docValid = isValidCpfOrCnpj(cpfCnpj);
    if (!docValid) {
      setCpfInvalid(true);
    }
    if (!formValid || !docValid) {
      if (formValid && !docValid) {
        event.currentTarget.querySelector<HTMLElement>("#checkout-cpf")?.focus();
      }
      return;
    }
    setSubmitting(true);
    setErrorKey(null);
    setStatusMessage(null);

    try {
      const response = await fetch("/api/checkout/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          cohortId: selectedCohort?.id ?? null,
          couponCode: appliedCoupon,
          paymentMethod,
          installments: canInstallment ? installments : 1,
          billingCustomer: {
            cpfCnpj,
            phone,
            ...(postalCode.trim().length > 0 ? { postalCode: postalCode.trim() } : {}),
          },
          idempotencyKey,
        }),
      });

      const data = (await response.json()) as {
        readonly order?: CreatedOrderView;
        readonly pricing?: PricingCalculation;
        readonly isLocalSandboxMode?: boolean;
        readonly error?: { readonly messageKey?: string };
      };

      if (!response.ok || !data.order) {
        setErrorKey(data.error?.messageKey ?? "errors.generic");
        return;
      }

      if (data.pricing) {
        setPricing(data.pricing);
      }
      setSandboxFlag(Boolean(data.isLocalSandboxMode));
      setCreatedOrder(data.order);
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyPix() {
    if (!createdOrder?.pixCopyPaste) return;
    try {
      await navigator.clipboard.writeText(createdOrder.pixCopyPaste);
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 2500);
    } catch {
      // Fallback silencioso caso a área de transferência não esteja disponível
    }
  }

  async function handleSandboxConfirm() {
    if (!createdOrder?.providerPaymentId) return;
    setConfirmingSandbox(true);
    setErrorKey(null);
    try {
      const response = await fetch("/api/checkout/sandbox-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerPaymentId: createdOrder.providerPaymentId,
          event: "PAYMENT_CONFIRMED",
        }),
      });

      const data = (await response.json()) as {
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok) {
        setErrorKey(data.error?.messageKey ?? "errors.generic");
        return;
      }

      setPaidConfirmed(true);
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setConfirmingSandbox(false);
    }
  }

  if (paidConfirmed) {
    return (
      <div className="flex flex-col gap-6 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6 sm:p-8">
        <EditorialCallout tone="success" role="status">
          <p className="font-semibold">{t("billing.paidTitle")}</p>
          <p className="mt-1">{t("billing.paidBody")}</p>
        </EditorialCallout>

        <div>
          <Link
            href="/conta"
            className="inline-flex rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-5 py-3 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
          >
            {t("billing.goToAccount")} →
          </Link>
        </div>
      </div>
    );
  }

  if (createdOrder) {
    return (
      <div className="flex flex-col gap-6 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6 sm:p-8">
        <EditorialCallout tone="info" role="status">
          <p className="font-semibold">{t("billing.pendingTitle")}</p>
          <p className="mt-1">{t("billing.pendingBody")}</p>
        </EditorialCallout>

        {errorKey ? (
          <EditorialCallout tone="danger" role="alert">
            {translateKey(errorKey)}
          </EditorialCallout>
        ) : null}

        <dl className="grid grid-cols-1 gap-4 border-y border-[var(--color-hairline)] py-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
              {t("billing.totalLabel")}
            </dt>
            <dd className="mt-1 font-[family-name:var(--font-serif)] text-2xl font-medium tabular-nums text-[var(--color-primary)]">
              {formatBrlCents(createdOrder.totalCents, locale)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
              {t("billing.paymentMethodLegend")}
            </dt>
            <dd className="mt-1 text-sm font-medium text-[var(--color-primary)]">
              {createdOrder.paymentMethod === "PIX"
                ? t("billing.methodPix")
                : createdOrder.paymentMethod === "CREDIT_CARD"
                  ? `${t("billing.methodCard")} (${createdOrder.installments}×)`
                  : t("billing.methodBoleto")}
            </dd>
          </div>
        </dl>

        {createdOrder.pixCopyPaste ? (
          <div className="flex flex-col gap-2">
            <label
              htmlFor="pix-copy-paste"
              className="text-sm font-medium text-[var(--color-primary)]"
            >
              {t("billing.pixCodeLabel")}
            </label>
            <textarea
              id="pix-copy-paste"
              readOnly
              rows={3}
              value={createdOrder.pixCopyPaste}
              className="jp-input font-mono text-xs"
            />
            <div>
              <Button type="button" variant="outline" onClick={() => void handleCopyPix()}>
                {copiedPix ? t("billing.copiedPix") : t("billing.copyPix")}
              </Button>
            </div>
          </div>
        ) : null}

        {createdOrder.checkoutUrl && !sandboxFlag ? (
          <div>
            <a
              href={createdOrder.checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-5 py-3 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
            >
              {t("billing.openPaymentLink")} →
            </a>
          </div>
        ) : null}

        {sandboxFlag ? (
          <div className="flex flex-col gap-3 rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-subtle)] p-4">
            <p className="text-xs leading-5 text-[var(--color-primary)]">
              {t("billing.sandboxNotice")}
            </p>
            <div>
              <Button
                type="button"
                variant="primary"
                loading={confirmingSandbox}
                loadingText={t("billing.sandboxConfirming")}
                onClick={() => void handleSandboxConfirm()}
              >
                {t("billing.sandboxConfirmCta")}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <form
        {...validation.formProps}
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        className="flex flex-col gap-8 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6 sm:p-8 lg:col-span-7"
      >
        {errorKey ? (
          <EditorialCallout tone="danger" role="alert">
            {translateKey(errorKey)}
          </EditorialCallout>
        ) : null}

        {statusMessage ? (
          <EditorialCallout tone="success" role="status">
            {statusMessage}
          </EditorialCallout>
        ) : null}

        {/* Cupom promocional */}
        <fieldset className="flex flex-col gap-3 border-b border-[var(--color-hairline)] pb-6">
          <legend className="text-sm font-semibold text-[var(--color-primary)]">
            {t("billing.couponLegend")}
          </legend>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="checkout-coupon" className="text-xs text-[var(--color-secondary)]">
              {t("billing.couponLabel")}
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="checkout-coupon"
                name="couponCode"
                type="text"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder={t("billing.couponPlaceholder")}
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                className="jp-input min-w-[200px] flex-1"
              />
              <Button
                type="button"
                variant="outline"
                loading={applyingCoupon}
                loadingText={t("billing.couponApplying")}
                onClick={() =>
                  void refreshPreview({
                    method: paymentMethod,
                    nextInstallments: installments,
                    coupon: couponInput,
                  })
                }
              >
                {t("billing.couponApply")}
              </Button>
            </div>
          </div>
        </fieldset>

        {/* Forma de pagamento (apenas métodos aceitos pela condição comercial ativa) */}
        <fieldset className="flex flex-col gap-3 border-b border-[var(--color-hairline)] pb-6">
          <legend className="text-sm font-semibold text-[var(--color-primary)]">
            {t("billing.paymentMethodLegend")}
          </legend>

          <div className="flex flex-col gap-2.5 pt-1">
            {(
              [
                { value: "PIX", label: t("billing.methodPix") },
                { value: "CREDIT_CARD", label: t("billing.methodCard") },
                { value: "BOLETO", label: t("billing.methodBoleto") },
              ] as const
            )
              .filter((option) => pricing.acceptedPaymentMethods.includes(option.value))
              .map((option) => (
                <label
                  key={option.value}
                  className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] px-4 py-3 text-sm font-medium text-[var(--color-primary)] has-[:checked]:border-[var(--color-brand-primary)]"
                >
                  <span className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={option.value}
                      checked={paymentMethod === option.value}
                      onChange={() => handleMethodChange(option.value)}
                      className="h-4 w-4 accent-[var(--color-brand-primary)]"
                    />
                    <span>{option.label}</span>
                  </span>
                  {option.value === "PIX" && pricing.pixDiscountPct > 0 ? (
                    <span className="rounded-full bg-[var(--color-success-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-success-text)]">
                      −{pricing.pixDiscountPct}%
                    </span>
                  ) : null}
                </label>
              ))}
          </div>

          {paymentMethod === "CREDIT_CARD" ? (
            <div className="mt-2 flex flex-col gap-3">
              {canInstallment ? (
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="checkout-installments"
                    className="text-xs font-medium text-[var(--color-primary)]"
                  >
                    {t("billing.installmentsLabel")}
                  </label>
                  <select
                    id="checkout-installments"
                    name="installments"
                    value={Math.min(installments, pricing.maxInstallments)}
                    onChange={(e) => handleInstallmentsChange(Number(e.target.value))}
                    className="jp-input"
                  >
                    {Array.from({ length: pricing.maxInstallments }, (_, idx) => idx + 1).map(
                      (count) => {
                        const part = Math.ceil(pricing.totalCents / count);
                        return (
                          <option key={count} value={count}>
                            {t("billing.installmentOption", {
                              count,
                              amount: formatBrlCents(part, locale),
                            })}
                          </option>
                        );
                      },
                    )}
                  </select>
                </div>
              ) : null}

              <p className="rounded-[var(--radius-sm)] bg-[var(--color-subtle)] p-3 text-xs leading-5 text-[var(--color-secondary)]">
                {t("billing.cardSecurityNote")}
              </p>
            </div>
          ) : null}
        </fieldset>

        {/* Dados do pagador (sem PAN/CVV!) */}
        <fieldset className="flex flex-col gap-4">
          <legend className="text-sm font-semibold text-[var(--color-primary)]">
            {t("billing.customerLegend")}
          </legend>

          <div className="flex flex-col gap-1.5 pt-1">
            <label
              htmlFor="checkout-cpf"
              className="text-sm font-medium text-[var(--color-primary)]"
            >
              {t("billing.cpfCnpjLabel")}
            </label>
            <span id="checkout-cpf-hint" className="text-xs text-[var(--color-secondary)]">
              {t("billing.cpfCnpjHint")}
            </span>
            <input
              id="checkout-cpf"
              name="cpfCnpj"
              type="text"
              inputMode="numeric"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              required
              minLength={11}
              maxLength={18}
              aria-invalid={cpfInvalid ? "true" : undefined}
              aria-describedby={cpfInvalid ? "checkout-cpf-hint checkout-cpf-error" : "checkout-cpf-hint"}
              value={cpfCnpj}
              onChange={(e) => {
                const next = e.target.value;
                setCpfCnpj(next);
                if (cpfInvalid && isValidCpfOrCnpj(next)) {
                  setCpfInvalid(false);
                }
              }}
              onBlur={() => {
                if (cpfCnpj.trim().length > 0) {
                  setCpfInvalid(!isValidCpfOrCnpj(cpfCnpj));
                }
              }}
              className="jp-input tabular-nums"
            />
            <FieldError id="checkout-cpf-error" message={t("forms.validation.cpfCnpjInvalid")} />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="checkout-phone"
              className="text-sm font-medium text-[var(--color-primary)]"
            >
              {t("billing.phoneLabel")}
            </label>
            <span id="checkout-phone-hint" className="text-xs text-[var(--color-secondary)]">
              {t("billing.phoneHint")}
            </span>
            <input
              id="checkout-phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              enterKeyHint="next"
              required
              minLength={10}
              maxLength={20}
              aria-invalid={validation.ariaInvalid("checkout-phone")}
              aria-describedby={validation.describedBy(
                "checkout-phone",
                "checkout-phone-error",
                "checkout-phone-hint",
              )}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="jp-input tabular-nums"
            />
            <FieldError id="checkout-phone-error" message={t("forms.validation.phoneInvalid")} />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="checkout-postal"
              className="text-sm font-medium text-[var(--color-primary)]"
            >
              {t("billing.postalCodeLabel")}
            </label>
            <span id="checkout-postal-hint" className="text-xs text-[var(--color-secondary)]">
              {t("billing.postalCodeHint")}
            </span>
            <input
              id="checkout-postal"
              name="postalCode"
              type="text"
              inputMode="numeric"
              autoComplete="postal-code"
              enterKeyHint="done"
              maxLength={12}
              aria-describedby="checkout-postal-hint"
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              className="jp-input tabular-nums"
            />
          </div>
        </fieldset>

        <Button
          type="submit"
          size="lg"
          loading={submitting}
          loadingText={t("billing.submitting")}
          className="w-full"
        >
          {t("billing.submitWithTotal", {
            total: formatBrlCents(pricing.totalCents, locale),
          })}
        </Button>
      </form>

      {/* Resumo editorial do pedido */}
      <aside className="flex h-fit flex-col gap-4 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6 lg:col-span-5">
        <h2 className="font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
          {t("billing.orderSummaryTitle")}
        </h2>

        <div className="border-b border-[var(--color-hairline)] pb-4">
          <p className="font-medium text-[var(--color-primary)]">{product.title}</p>
          <p className="mt-1 text-xs leading-5 text-[var(--color-secondary)]">
            {product.subtitle}
          </p>
          {selectedCohort ? (
            <p className="mt-2 text-xs font-medium text-[var(--color-brand-secondary)]">
              {selectedCohort.name} · {selectedCohort.scheduleDescription}
            </p>
          ) : null}
        </div>

        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[var(--color-secondary)]">{t("billing.subtotalLabel")}</dt>
            <dd className="tabular-nums text-[var(--color-primary)]">
              {formatBrlCents(pricing.subtotalCents, locale)}
            </dd>
          </div>

          {pricing.campaignDiscountCents > 0 ? (
            <div className="flex items-center justify-between gap-2 text-[var(--color-success-text)]">
              <dt>
                {t("billing.campaignDiscountLabel")}
                {pricing.campaignName ? ` (${pricing.campaignName})` : ""}
              </dt>
              <dd className="tabular-nums">
                − {formatBrlCents(pricing.campaignDiscountCents, locale)}
              </dd>
            </div>
          ) : null}

          {pricing.couponDiscountCents > 0 ? (
            <div className="flex items-center justify-between gap-2 text-[var(--color-success-text)]">
              <dt>
                {t("billing.discountLabel")}
                {pricing.couponCode ? ` (${pricing.couponCode})` : ""}
              </dt>
              <dd className="tabular-nums">
                − {formatBrlCents(pricing.couponDiscountCents, locale)}
              </dd>
            </div>
          ) : null}

          {pricing.pixDiscountCents > 0 ? (
            <div className="flex items-center justify-between gap-2 text-[var(--color-success-text)]">
              <dt>{t("billing.pixDiscountLabel", { pct: pricing.pixDiscountPct })}</dt>
              <dd className="tabular-nums">
                − {formatBrlCents(pricing.pixDiscountCents, locale)}
              </dd>
            </div>
          ) : null}

          <div className="mt-2 flex items-baseline justify-between gap-2 border-t border-[var(--color-hairline)] pt-3">
            <dt className="font-semibold text-[var(--color-primary)]">
              {t("billing.totalLabel")}
            </dt>
            <dd className="font-[family-name:var(--font-serif)] text-2xl font-medium tabular-nums text-[var(--color-primary)]">
              {formatBrlCents(pricing.totalCents, locale)}
              {product.billingInterval === "MONTHLY" ? (
                <span className="ml-1 font-sans text-xs font-normal text-[var(--color-secondary)]">
                  {t("catalog.perMonth")}
                </span>
              ) : null}
            </dd>
          </div>
        </dl>
      </aside>
    </div>
  );
}
