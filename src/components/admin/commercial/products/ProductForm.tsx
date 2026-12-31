"use client";

import { useId, useMemo, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import {
  AdminInlineFormPanel,
  CommercialRuleSelectField,
  handleBrlDecimalKeyDown,
  handleIntegerKeyDown,
  resolveInitialCommercialRuleId,
  sanitizeBrlDecimalInput,
  sanitizeIntegerInput,
} from "@/components/admin/ui";
import type { UpsertProductInput } from "@/application/contracts/admin.contracts";
import { isConfigOnlySellableType, isPendingSellableType } from "@/domain/catalog/sellable";
import type { ProductSellableType, ProductType } from "@/domain/catalog/types";
import type { AdminCommercialRuleRecord, AdminProductCourseSummary, AdminSellableOptions } from "@/domain/admin/types";
import type { ContentStatus } from "@/domain/content/types";
import { formatCentsForBrlInput, parseBrlReaisToCents } from "@/domain/billing/pricing";
import { slugifyEditorialText } from "@/domain/media/media-security";

export interface ProductFormProps {
  /** Produto em edição (`null` = criação). */
  readonly product: AdminProductCourseSummary | null;
  readonly sellableOptions: AdminSellableOptions;
  readonly products: readonly AdminProductCourseSummary[];
  readonly commercialRules: readonly AdminCommercialRuleRecord[];
  readonly saving: boolean;
  readonly onSubmit: (input: UpsertProductInput) => void | Promise<void>;
  readonly onCancel: () => void;
}

const LEGACY_PRODUCT_TYPES: readonly ProductType[] = [
  "RECORDED_COURSE",
  "DIGITAL_MATERIAL",
  "LIVE_COHORT",
  "SUBSCRIPTION_PLAN",
  "PRIVATE_LESSON_PACK",
];

const SELLABLE_TYPES: readonly ProductSellableType[] = [
  "COURSE",
  "LESSON",
  "MATERIAL",
  "FORMATION",
  "LIVE_CLASS",
  "SUBSCRIPTION_PLAN",
  "LESSON_PACK_101",
];

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/**
 * Formulário inline de produto (`/admin/comercial/produtos`): entidade vendável (casca M3),
 * formato legado, títulos PT/IT, preço em Reais, parcelas, créditos, condição comercial e status.
 *
 * @param props Produto em edição, opções de entidades vendáveis, regras e handlers.
 * @returns `AdminInlineFormPanel` com os campos validados na tela.
 * @throws Nunca lança — erros de API são tratados pelo cliente pai.
 * @example
 * <ProductForm product={null} sellableOptions={options} products={products} commercialRules={rules} saving={false} onSubmit={…} onCancel={…} />
 */
export function ProductForm({
  product,
  sellableOptions,
  products,
  commercialRules,
  saving,
  onSubmit,
  onCancel,
}: ProductFormProps) {
  const t = useTranslations();
  const uid = useId();

  const activeRules = useMemo(
    () => commercialRules.filter((rule) => !rule.deletedAt && rule.isActive),
    [commercialRules],
  );

  const [sellableType, setSellableType] = useState<ProductSellableType | "">(
    product?.sellableType ?? "",
  );
  const [sellableId, setSellableId] = useState(product?.sellableId ?? "");
  const [productType, setProductType] = useState<ProductType>(product?.productType ?? "RECORDED_COURSE");
  const [titlePt, setTitlePt] = useState(product?.titlePt ?? "");
  const [subtitlePt, setSubtitlePt] = useState(product?.subtitlePt ?? "");
  const [titleIt, setTitleIt] = useState(product?.titleIt ?? "");
  const [subtitleIt, setSubtitleIt] = useState(product?.subtitleIt ?? "");
  const [priceReais, setPriceReais] = useState(
    product ? formatCentsForBrlInput(product.priceCents) : "297,00",
  );
  const [maxInstallments, setMaxInstallments] = useState(String(product?.maxInstallments ?? 1));
  const [creditsGranted, setCreditsGranted] = useState(
    product?.productType === "PRIVATE_LESSON_PACK" ? String(product.creditsGranted) : "0",
  );
  const [status, setStatus] = useState<ContentStatus>(product?.status ?? "PUBLISHED");
  const [commercialRuleId, setCommercialRuleId] = useState(() =>
    resolveInitialCommercialRuleId(activeRules, product?.commercialRuleId ?? null),
  );
  const [errors, setErrors] = useState<{
    readonly sellable?: string;
    readonly title?: string;
    readonly subtitle?: string;
    readonly price?: string;
  }>({});

  const entityOptions =
    sellableType === ""
      ? []
      : sellableType === "COURSE"
        ? sellableOptions.courses
        : sellableType === "MATERIAL"
          ? sellableOptions.materials
          : sellableType === "LESSON"
            ? sellableOptions.lessons
            : [];
  const takenSellableIds = useMemo(() => {
    const taken = new Set<string>();
    for (const item of products) {
      if (item.id === product?.id) continue;
      if (item.sellableType && item.sellableId) taken.add(`${item.sellableType}:${item.sellableId}`);
    }
    return taken;
  }, [products, product]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const next: { sellable?: string; title?: string; subtitle?: string; price?: string } = {};
    const priceCents = parseBrlReaisToCents(priceReais);
    const titlePtTrim = titlePt.trim();
    const subtitlePtTrim = subtitlePt.trim();
    const titleItFinal = titleIt.trim() || titlePtTrim;
    const subtitleItFinal = subtitleIt.trim() || subtitlePtTrim;

    if (priceCents === null || priceCents > 5_000_000) {
      next.price = t("adminStudio.priceBrlInvalid");
    }
    if (titlePtTrim.length < 3) next.title = t("adminStudio.validation.titleRequired");
    if (subtitlePtTrim.length < 3) next.subtitle = t("adminStudio.productSubtitleInvalid");
    if (sellableType !== "" && !isConfigOnlySellableType(sellableType) && sellableId.trim() === "") {
      next.sellable = t("adminStudio.products.errorEntityRequired");
    }
    if (
      sellableType !== "" &&
      sellableId.trim() !== "" &&
      takenSellableIds.has(`${sellableType}:${sellableId.trim()}`)
    ) {
      next.sellable = t("adminStudio.products.errorSellableTaken");
    }
    setErrors(next);
    if (next.sellable || next.title || next.subtitle || next.price) return;

    const slugPtFinal =
      product?.slugPt || slugifyEditorialText(titlePtTrim) || "produto";
    const slugItBase = slugifyEditorialText(titleItFinal || titlePtTrim);
    const slugItFinal = product?.slugIt || (slugItBase.length >= 2 ? slugItBase : `${slugPtFinal}-it`);
    if (!SLUG_PATTERN.test(slugPtFinal) || !SLUG_PATTERN.test(slugItFinal)) {
      setErrors({ title: t("adminStudio.validation.slugInvalid") });
      return;
    }

    const parsedInstallments = Math.max(
      1,
      Math.min(Number.parseInt(maxInstallments, 10) || 1, 12),
    );
    const parsedCredits =
      productType === "PRIVATE_LESSON_PACK"
        ? Math.max(0, Math.min(Number.parseInt(creditsGranted, 10) || 0, 200))
        : 0;

    await onSubmit({
      ...(product ? { id: product.id } : {}),
      productType,
      ...(sellableType !== ""
        ? {
            sellableType,
            sellableId: isConfigOnlySellableType(sellableType) ? null : sellableId.trim(),
          }
        : {}),
      discipline: product?.discipline ?? "ITALIAN",
      level: product?.level ?? "ALL",
      cefrLevels: [...(product?.cefrLevels ?? [])],
      commercialRuleId: commercialRuleId || null,
      priceCents: priceCents!,
      billingInterval: productType === "SUBSCRIPTION_PLAN" ? "MONTHLY" : "ONE_TIME",
      maxInstallments: parsedInstallments,
      creditsGranted: parsedCredits,
      includesAiTutor: product?.includesAiTutor ?? false,
      status,
      coverImagePath: product?.coverImagePath ?? null,
      slugPt: slugPtFinal,
      titlePt: titlePtTrim,
      subtitlePt: subtitlePtTrim,
      slugIt: slugItFinal,
      titleIt: titleItFinal,
      subtitleIt: subtitleItFinal,
      workloadHours: product?.workloadHours ?? 10,
      certificateEnabled: product?.certificateEnabled ?? true,
    });
  }

  return (
    <AdminInlineFormPanel
      title={product ? t("adminStudio.coursesLifecycle.editTitle") : t("adminStudio.products.formNewTitle")}
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      onCancel={onCancel}
      cancelLabel={t("adminStudio.cancelCta")}
      submitLabel={saving ? t("adminStudio.savingCta") : t("adminStudio.saveCta")}
      saving={saving}
      noValidate
    >
      <fieldset className="space-y-3">
        <legend className="text-meta font-semibold text-[var(--admin-text)]">
          {t("adminStudio.products.sellableTypeLabel")}
        </legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor={`${uid}-sellable-type`} className="block text-meta font-medium text-[var(--admin-text)]">
              {t("adminStudio.products.sellableTypeLabel")}
            </label>
            <select
              id={`${uid}-sellable-type`}
              value={sellableType}
              onChange={(event) => {
                setSellableType(event.target.value as ProductSellableType | "");
                setSellableId("");
              }}
              aria-invalid={errors.sellable ? "true" : "false"}
              aria-describedby={errors.sellable ? `${uid}-sellable-error` : undefined}
              className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
            >
              <option value="">{t("adminStudio.products.sellableNoneOption")}</option>
              {SELLABLE_TYPES.map((type) => (
                <option key={type} value={type} disabled={isPendingSellableType(type)}>
                  {t(`adminStudio.enums.productSellable.${type}` as never)}
                  {isPendingSellableType(type) ? ` — ${t("adminStudio.products.sellablePendingOption")}` : ""}
                </option>
              ))}
            </select>
          </div>
          {sellableType !== "" && !isConfigOnlySellableType(sellableType) ? (
            <div className="space-y-1.5">
              <label htmlFor={`${uid}-sellable-entity`} className="block text-meta font-medium text-[var(--admin-text)]">
                {t("adminStudio.products.sellableEntityLabel")}
              </label>
              <select
                id={`${uid}-sellable-entity`}
                value={sellableId}
                onChange={(event) => setSellableId(event.target.value)}
                className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
              >
                <option value="">{t("adminStudio.products.sellableEntityPlaceholder")}</option>
                {entityOptions.map((option) => {
                  const taken = takenSellableIds.has(`${sellableType}:${option.id}`);
                  return (
                    <option key={option.id} value={option.id} disabled={taken}>
                      {option.labelPt}
                      {taken ? ` (${t("adminStudio.products.sellableTakenOption")})` : ""}
                    </option>
                  );
                })}
              </select>
            </div>
          ) : null}
          {sellableType !== "" && isConfigOnlySellableType(sellableType) ? (
            <p className="self-end text-meta text-[var(--admin-text-muted)]">
              {t("adminStudio.products.sellableConfigHint")}
            </p>
          ) : null}
        </div>
        {errors.sellable ? (
          <p id={`${uid}-sellable-error`} role="alert" className="text-meta text-[var(--admin-alert)]">
            {errors.sellable}
          </p>
        ) : null}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-legacy-type`} className="block text-meta font-medium text-[var(--admin-text)]">
            {t("adminStudio.table.format")}
          </label>
          <select
            id={`${uid}-legacy-type`}
            value={productType}
            onChange={(event) => setProductType(event.target.value as ProductType)}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
          >
            {LEGACY_PRODUCT_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`adminStudio.enums.productType.${type}` as never)}
              </option>
            ))}
          </select>
        </div>
        <CommercialRuleSelectField
          selectId={`${uid}-commercial-rule`}
          label={t("adminStudio.commercialRules.courseFieldLabel")}
          rules={activeRules.map((rule) => ({ id: rule.id, name: rule.name, isDefault: rule.isDefault }))}
          value={commercialRuleId}
          onValueChange={setCommercialRuleId}
          defaultBadgeLabel={t("adminStudio.commercialRules.defaultBadge")}
          emptyHint={t("adminStudio.commercialRules.emptyTitle")}
          manageRulesLabel={t("adminStudio.commercialRules.manageRulesLink")}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-title-pt`} className="block text-meta font-medium text-[var(--admin-text)]">
            {`${t("adminStudio.titleLabel")} — ${t("adminStudio.versionPtTab")}`}
          </label>
          <input
            id={`${uid}-title-pt`}
            value={titlePt}
            onChange={(event) => setTitlePt(event.target.value)}
            aria-invalid={errors.title ? "true" : "false"}
            aria-describedby={errors.title ? `${uid}-title-error` : undefined}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-title-it`} className="block text-meta font-medium text-[var(--admin-text)]">
            {`${t("adminStudio.titleLabel")} — ${t("adminStudio.versionItTab")}`}
          </label>
          <input
            id={`${uid}-title-it`}
            value={titleIt}
            onChange={(event) => setTitleIt(event.target.value)}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-subtitle-pt`} className="block text-meta font-medium text-[var(--admin-text)]">
            {`${t("adminStudio.excerptLabel")} — ${t("adminStudio.versionPtTab")}`}
          </label>
          <input
            id={`${uid}-subtitle-pt`}
            value={subtitlePt}
            onChange={(event) => setSubtitlePt(event.target.value)}
            aria-invalid={errors.subtitle ? "true" : "false"}
            aria-describedby={errors.subtitle ? `${uid}-subtitle-error` : undefined}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-subtitle-it`} className="block text-meta font-medium text-[var(--admin-text)]">
            {`${t("adminStudio.excerptLabel")} — ${t("adminStudio.versionItTab")}`}
          </label>
          <input
            id={`${uid}-subtitle-it`}
            value={subtitleIt}
            onChange={(event) => setSubtitleIt(event.target.value)}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
          />
        </div>
      </div>
      {errors.title ? (
        <p id={`${uid}-title-error`} role="alert" className="text-meta text-[var(--admin-alert)]">
          {errors.title}
        </p>
      ) : null}
      {errors.subtitle ? (
        <p id={`${uid}-subtitle-error`} role="alert" className="text-meta text-[var(--admin-alert)]">
          {errors.subtitle}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-price`} className="block text-meta font-medium text-[var(--admin-text)]">
            {t("adminStudio.priceBrlLabel")}
          </label>
          <input
            id={`${uid}-price`}
            inputMode="decimal"
            value={priceReais}
            onChange={(event) => setPriceReais(sanitizeBrlDecimalInput(event.target.value))}
            onKeyDown={handleBrlDecimalKeyDown}
            aria-invalid={errors.price ? "true" : "false"}
            aria-describedby={errors.price ? `${uid}-price-error` : `${uid}-price-hint`}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
          />
          <p id={`${uid}-price-hint`} className="text-meta text-[var(--admin-text-muted)]">
            {t("adminStudio.priceBrlHint")}
          </p>
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-installments`} className="block text-meta font-medium text-[var(--admin-text)]">
            {t("adminStudio.coursesLifecycle.maxInstallmentsLabel")}
          </label>
          <input
            id={`${uid}-installments`}
            inputMode="numeric"
            value={maxInstallments}
            onChange={(event) => setMaxInstallments(sanitizeIntegerInput(event.target.value))}
            onKeyDown={handleIntegerKeyDown}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-credits`} className="block text-meta font-medium text-[var(--admin-text)]">
            {t("adminStudio.coursesLifecycle.creditsGrantedLabel")}
          </label>
          <input
            id={`${uid}-credits`}
            inputMode="numeric"
            value={creditsGranted}
            onChange={(event) => setCreditsGranted(sanitizeIntegerInput(event.target.value))}
            onKeyDown={handleIntegerKeyDown}
            disabled={productType !== "PRIVATE_LESSON_PACK"}
            className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)] disabled:opacity-60"
          />
        </div>
      </div>
      {errors.price ? (
        <p id={`${uid}-price-error`} role="alert" className="text-meta text-[var(--admin-alert)]">
          {errors.price}
        </p>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor={`${uid}-status`} className="block text-meta font-medium text-[var(--admin-text)]">
          {t("adminStudio.coursesLifecycle.statusLabel")}
        </label>
        <select
          id={`${uid}-status`}
          value={status}
          onChange={(event) => setStatus(event.target.value as ContentStatus)}
          className="w-full max-w-xs rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
        >
          <option value="PUBLISHED">{t("adminStudio.coursesLifecycle.statusActive")}</option>
          <option value="DRAFT">{t("adminStudio.coursesLifecycle.statusPaused")}</option>
          <option value="ARCHIVED">{t("adminStudio.coursesLifecycle.statusArchived")}</option>
        </select>
      </div>
    </AdminInlineFormPanel>
  );
}
