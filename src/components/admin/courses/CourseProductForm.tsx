"use client";

import { useTranslations } from "next-intl";
import Image from "next/image";
import { useState } from "react";
import {
  AdminActionButton,
  AdminInlineFormPanel,
  CefrMultiSelect,
  CommercialRuleSelectField,
  FreeAreaFields,
  handleBrlDecimalKeyDown,
  handleIntegerKeyDown,
  HelpTooltip,
  sanitizeBrlDecimalInput,
  sanitizeIntegerInput,
} from "@/components/admin/ui";
import { TaxonomyMultiPicker } from "@/components/admin/TaxonomyMultiPicker";
import { ContentLinksEditor } from "@/components/admin/teaching/ContentLinksEditor";
import { CourseModulesEditor } from "@/components/admin/teaching/CourseModulesEditor";
import { EntityDetailTabs, type EntityDetailTab } from "@/components/admin/teaching/EntityDetailTabs";
import { PrerequisitesEditor } from "@/components/admin/teaching/PrerequisitesEditor";
import { Image as ImageIcon, Sparkles, Trash2, X } from "lucide-react";
import type { AdminProductCourseSummary } from "@/domain/admin/types";
import { formatBrlCents, formatCentsForBrlInput } from "@/domain/billing/pricing";
import type { ProductDiscipline, ProductType } from "@/domain/catalog/types";
import type { ContentStatus } from "@/domain/content/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { slugifyEditorialText } from "@/domain/media/media-security";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import { Link } from "@/i18n/navigation";
import {
  courseDetailTabs,
  courseEntityIdForProduct,
  isCourseDetailTabId,
  type CourseDetailTabId,
} from "./courses-helpers";
import type { CourseProductFormController } from "./useCourseProductForm";

export interface CourseProductFormProps {
  /** Controlador retornado por `useCourseProductForm` (estado + setters + handlers). */
  readonly form: CourseProductFormController;
  /** Locale da interface (formatação BRL e nomes de taxonomia). */
  readonly locale: SupportedLocale;
  /** Snapshot de taxonomia para os seletores múltiplos (categorias em árvore, disciplinas, palavras-chave). */
  readonly taxonomy: TaxonomySnapshot;
  /** Produto/curso em edição (`null` ao criar — só a aba `Dados` fica ativa). */
  readonly product?: AdminProductCourseSummary | null;
  /** Aba inicial (padrão `data`; útil em testes/deep-link). */
  readonly initialTab?: CourseDetailTabId;
}

/**
 * Formulário inline de criação/edição de produto/curso (`/admin/ensino/cursos`, Estúdio IA v3,
 * Fase E3 — `juliapontes#125`): ao editar um curso salvo, usa `EntityDetailTabs` com as abas
 * `Dados` (os 4 blocos do produto: formato/disciplina/níveis/comercial, título e descrição PT/IT,
 * classificação N-N e capa/recursos), `Pré-requisitos` (`PrerequisitesEditor`), `Módulos`
 * (`CourseModulesEditor`), `Materiais de Apoio`, `Listas de Exercícios` e `Quizzes`
 * (`ContentLinksEditor`). Ao criar (ou em produto sem entidade `COURSE`), só `Dados` fica ativa e
 * as abas de relação ficam desabilitadas com a dica de salvar o item; as abas de relação gravam na
 * hora e a aba ativa é preservada.
 *
 * @param props Controlador do formulário (`useCourseProductForm`), locale, taxonomia, produto em edição e aba inicial.
 * @returns Abas de detalhe + `AdminInlineFormPanel` com os campos do produto na aba Dados.
 * @throws Nunca lança.
 * @example
 * <CourseProductForm form={productForm} locale="pt" taxonomy={taxonomy} product={editingProduct} />
 */
export function CourseProductForm({
  form,
  locale,
  taxonomy,
  product = null,
  initialTab = "data",
}: CourseProductFormProps) {
  const t = useTranslations();
  const [activeTab, setActiveTab] = useState<CourseDetailTabId>(initialTab);
  const {
    editingProductId,
    prodLocale,
    setProdLocale,
    prodType,
    setProdType,
    prodDisc,
    setProdDisc,
    prodCefrLevels,
    setProdCefrLevels,
    prodCommercialRuleId,
    setProdCommercialRuleId,
    prodStatus,
    setProdStatus,
    prodTitlePt,
    setProdTitlePt,
    prodSlugPt,
    setProdSlugPt,
    prodSubtitlePt,
    setProdSubtitlePt,
    prodTitleIt,
    setProdTitleIt,
    prodSlugIt,
    setProdSlugIt,
    prodSubtitleIt,
    setProdSubtitleIt,
    prodPriceReais,
    setProdPriceReais,
    prodCreditsGranted,
    setProdCreditsGranted,
    prodWorkloadHours,
    setProdWorkloadHours,
    prodCoverImagePath,
    setProdCoverImagePath,
    prodCategoryIds,
    setProdCategoryIds,
    prodDisciplineIds,
    setProdDisciplineIds,
    prodTagIds,
    setProdTagIds,
    prodErrors,
    setProdErrors,
    prodTutor,
    setProdTutor,
    prodCert,
    setProdCert,
    prodIsFreeArea,
    setProdIsFreeArea,
    prodFreeAreaUntil,
    setProdFreeAreaUntil,
    savingProd,
    courseFormRef,
    activeCommercialRules,
    selectedCommercialRule,
    paymentMethodLabel,
    parseProductPriceCents,
    handleSaveProduct,
    requestCloseProductForm,
    setCoverModalOpen,
  } = form;

  const courseEntityId = courseEntityIdForProduct(product);
  const editingExisting = courseEntityId !== null;
  const saveFirstHint = t("adminStudio.entityTabs.saveFirstHint");
  const tabs: readonly EntityDetailTab[] = courseDetailTabs({
    editing: editingExisting,
    labelFor: (id) => t(`adminStudio.entityTabs.${id}`),
    saveFirstHint,
  });

  return (
    <EntityDetailTabs
      tabs={tabs}
      active={activeTab}
      onChange={(id) => {
        if (isCourseDetailTabId(id)) setActiveTab(id);
      }}
      hint={editingExisting ? undefined : saveFirstHint}
    >
      {courseEntityId === null || activeTab === "data" ? (
            <AdminInlineFormPanel
              formRef={courseFormRef}
              noValidate
              title={
                editingProductId
                  ? t("adminStudio.coursesLifecycle.editTitle")
                  : t("adminStudio.toggleNewProductCta")
              }
              onSubmit={(e) => void handleSaveProduct(e)}
              onCancel={requestCloseProductForm}
              cancelLabel={t("adminStudio.cancelCta")}
              submitLabel={t("adminStudio.saveCta")}
              savingLabel={t("adminStudio.savingCta")}
              saving={savingProd}
            >
              {/* 01 · Formato, disciplina, níveis e condições comerciais */}
              <fieldset className="space-y-4 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <legend className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
                  {t("adminStudio.coursesLifecycle.sectionDetails")}
                </legend>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="prod-type" className="text-meta font-medium text-[var(--color-primary)]">
                      {t("adminStudio.table.format")}
                    </label>
                    <select
                      id="prod-type"
                      value={prodType}
                      onChange={(e) => setProdType(e.target.value as ProductType)}
                      className="jp-input"
                    >
                      <option value="RECORDED_COURSE">{t("adminStudio.enums.productType.RECORDED_COURSE")}</option>
                      <option value="DIGITAL_MATERIAL">{t("adminStudio.enums.productType.DIGITAL_MATERIAL")}</option>
                      <option value="LIVE_COHORT">{t("adminStudio.enums.productType.LIVE_COHORT")}</option>
                      <option value="SUBSCRIPTION_PLAN">{t("adminStudio.enums.productType.SUBSCRIPTION_PLAN")}</option>
                      <option value="PRIVATE_LESSON_PACK">{t("adminStudio.enums.productType.PRIVATE_LESSON_PACK")}</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="prod-disc" className="text-meta font-medium text-[var(--color-primary)]">
                      {t("adminStudio.postDisciplineLabel")}
                    </label>
                    <select
                      id="prod-disc"
                      value={prodDisc}
                      onChange={(e) => setProdDisc(e.target.value as ProductDiscipline)}
                      className="jp-input"
                    >
                      <option value="ITALIAN">{t("catalog.disciplineItalian")}</option>
                      <option value="PORTUGUESE">{t("catalog.disciplinePortuguese")}</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="prod-status" className="text-meta font-medium text-[var(--color-primary)]">
                      {t("adminStudio.coursesLifecycle.statusLabel")}
                    </label>
                    <select
                      id="prod-status"
                      value={prodStatus}
                      onChange={(e) => setProdStatus(e.target.value as ContentStatus)}
                      className="jp-input"
                    >
                      <option value="PUBLISHED">{t("adminStudio.coursesLifecycle.statusActive")}</option>
                      <option value="DRAFT">{t("adminStudio.coursesLifecycle.statusPaused")}</option>
                      <option value="ARCHIVED">{t("adminStudio.coursesLifecycle.statusArchived")}</option>
                    </select>
                  </div>
                </div>

                <CefrMultiSelect
                  id="prod-cefr-levels"
                  value={prodCefrLevels}
                  onChange={setProdCefrLevels}
                  label={t("adminStudio.coursesLifecycle.levelLabel")}
                  allowAllOption
                  allLabel={t("adminStudio.coursesLifecycle.levelAll")}
                  helperText={t("adminStudio.coursesLifecycle.levelMultiHint")}
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="prod-price" className="text-meta font-medium text-[var(--color-primary)]">
                      {t("adminStudio.priceBrlLabel")}
                    </label>
                    <div className="relative flex items-center">
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 text-meta font-semibold text-[var(--admin-text-muted)]"
                      >
                        R$
                      </span>
                      <input
                        id="prod-price"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        spellCheck={false}
                        required
                        placeholder="297,00"
                        aria-invalid={Boolean(prodErrors.price)}
                        aria-describedby={
                          prodErrors.price ? "prod-price-hint prod-price-error" : "prod-price-hint"
                        }
                        value={prodPriceReais}
                        onKeyDown={handleBrlDecimalKeyDown}
                        onChange={(e) => {
                          setProdPriceReais(sanitizeBrlDecimalInput(e.target.value));
                          if (prodErrors.price) setProdErrors((prev) => ({ ...prev, price: undefined }));
                        }}
                        onBlur={() => {
                          if (!prodPriceReais.trim()) {
                            setProdErrors((prev) => ({ ...prev, price: t("adminStudio.priceBrlInvalid") }));
                            return;
                          }
                          const cents = parseProductPriceCents();
                          if (cents === null) {
                            setProdErrors((prev) => ({ ...prev, price: t("adminStudio.priceBrlInvalid") }));
                          } else {
                            setProdPriceReais(formatCentsForBrlInput(cents));
                            setProdErrors((prev) => ({ ...prev, price: undefined }));
                          }
                        }}
                        className="jp-input pl-10 tabular-nums"
                      />
                    </div>
                    <span id="prod-price-hint" className="text-meta text-[var(--admin-text-muted)]">
                      {t("adminStudio.priceBrlHint")}
                    </span>
                    {prodErrors.price ? (
                      <p id="prod-price-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {prodErrors.price}
                      </p>
                    ) : null}
                  </div>

                  {prodType === "PRIVATE_LESSON_PACK" ? (
                    <div className="flex flex-col gap-1">
                      <label htmlFor="prod-credits" className="text-meta font-medium text-[var(--color-primary)]">
                        {t("adminStudio.coursesLifecycle.creditsGrantedLabel")}
                      </label>
                      <input
                        id="prod-credits"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={prodCreditsGranted}
                        onKeyDown={handleIntegerKeyDown}
                        onChange={(e) => setProdCreditsGranted(sanitizeIntegerInput(e.target.value))}
                        className="jp-input tabular-nums"
                      />
                    </div>
                  ) : (
                    <CommercialRuleSelectField
                      selectId="prod-commercial-rule"
                      label={t("adminStudio.commercialRules.courseFieldLabel")}
                      rules={activeCommercialRules}
                      value={prodCommercialRuleId}
                      onValueChange={setProdCommercialRuleId}
                      defaultBadgeLabel={t("adminStudio.commercialRules.defaultBadge")}
                      emptyHint={t("adminStudio.commercialRules.emptyTitle")}
                      manageRulesLabel={t("adminStudio.commercialRules.manageRulesLink")}
                    />
                  )}

                  <div className="flex flex-col gap-1">
                    <label htmlFor="prod-workload" className="text-meta font-medium text-[var(--color-primary)]">
                      {t("adminStudio.coursesLifecycle.workloadHoursLabel")}
                    </label>
                    <input
                      id="prod-workload"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={prodWorkloadHours}
                      onKeyDown={handleIntegerKeyDown}
                      onChange={(e) => setProdWorkloadHours(sanitizeIntegerInput(e.target.value))}
                      className="jp-input tabular-nums"
                    />
                  </div>
                </div>

                {prodType === "PRIVATE_LESSON_PACK" ? (
                  <CommercialRuleSelectField
                    selectId="prod-commercial-rule-pack"
                    label={t("adminStudio.commercialRules.courseFieldLabel")}
                    rules={activeCommercialRules}
                    value={prodCommercialRuleId}
                    onValueChange={setProdCommercialRuleId}
                    defaultBadgeLabel={t("adminStudio.commercialRules.defaultBadge")}
                    emptyHint={t("adminStudio.commercialRules.emptyTitle")}
                    manageRulesLabel={t("adminStudio.commercialRules.manageRulesLink")}
                  />
                ) : null}

                {selectedCommercialRule ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 px-3.5 py-2.5 text-meta">
                    <div className="flex flex-wrap items-center gap-2 text-[var(--admin-text-muted)]">
                      <span className="font-semibold text-[var(--admin-text)]">
                        {selectedCommercialRule.name}:
                      </span>
                      <span>
                        {selectedCommercialRule.acceptedPaymentMethods
                          .map((m) => paymentMethodLabel(m))
                          .join(" · ")}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {t("adminStudio.commercialRules.installmentsSummary", {
                          max: selectedCommercialRule.maxInstallments,
                          min: formatBrlCents(selectedCommercialRule.minInstallmentCents, locale),
                        })}
                      </span>
                      {selectedCommercialRule.pixDiscountPct > 0 ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[var(--admin-positive)]">
                            {t("adminStudio.commercialRules.pixSummary", {
                              pct: selectedCommercialRule.pixDiscountPct,
                            })}
                          </span>
                        </>
                      ) : null}
                    </div>
                    <Link
                      href="/admin/comercial/condicoes"
                      className="text-meta font-semibold text-[var(--admin-accent)] underline underline-offset-4 hover:opacity-80"
                    >
                      {t("adminStudio.commercialRules.manageRulesLink")} →
                    </Link>
                  </div>
                ) : null}
              </fieldset>

              {/* 02 · Título e descrição (PT / IT) */}
              <fieldset className="space-y-4 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <legend className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
                  {t("adminStudio.coursesLifecycle.sectionBilingual")}
                </legend>

                <div role="group" aria-label={t("adminStudio.coursesLifecycle.sectionBilingual")} className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={prodLocale === "pt"}
                    onClick={() => setProdLocale("pt")}
                    className={`min-h-control-sm cursor-pointer rounded-pill border px-3 text-meta font-semibold transition-colors ${
                      prodLocale === "pt"
                        ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                        : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                    }`}
                  >
                    {t("adminStudio.versionPtTab")} {prodTitlePt.trim() ? "✓" : ""}
                  </button>
                  <button
                    type="button"
                    aria-pressed={prodLocale === "it"}
                    onClick={() => setProdLocale("it")}
                    className={`min-h-control-sm cursor-pointer rounded-pill border px-3 text-meta font-semibold transition-colors ${
                      prodLocale === "it"
                        ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                        : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                    }`}
                  >
                    {t("adminStudio.versionItTab")} {prodTitleIt.trim() ? "✓" : ""}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                  <div className="flex flex-col gap-1 md:col-span-7">
                    <label htmlFor="prod-title-input" className="text-meta font-medium text-[var(--color-primary)]">
                      {t("adminStudio.titleLabel")} ({prodLocale.toUpperCase()})
                    </label>
                    <input
                      id="prod-title-input"
                      type="text"
                      required={prodLocale === "pt"}
                      aria-invalid={prodLocale === "pt" && Boolean(prodErrors.title)}
                      aria-describedby={
                        prodLocale === "pt" && prodErrors.title ? "prod-title-error" : undefined
                      }
                      value={prodLocale === "pt" ? prodTitlePt : prodTitleIt}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (prodLocale === "pt") {
                          setProdTitlePt(val);
                          if (!editingProductId) setProdSlugPt(slugifyEditorialText(val));
                          if (prodErrors.title) setProdErrors((prev) => ({ ...prev, title: undefined }));
                        } else {
                          setProdTitleIt(val);
                          if (!editingProductId) setProdSlugIt(slugifyEditorialText(val));
                        }
                      }}
                      className="jp-input"
                    />
                    {prodLocale === "pt" && prodErrors.title ? (
                      <p id="prod-title-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {prodErrors.title}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1 md:col-span-5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="prod-slug-input" className="text-meta font-medium text-[var(--admin-text-muted)]">
                        {t("adminStudio.validation.fields.slug")} ({prodLocale.toUpperCase()})
                      </label>
                      <button
                        type="button"
                        title={t("adminStudio.generateSlugAutoCta")}
                        onClick={() => {
                          if (prodLocale === "pt") {
                            setProdSlugPt(slugifyEditorialText(prodTitlePt));
                            if (prodErrors.slugPt) setProdErrors((prev) => ({ ...prev, slugPt: undefined }));
                          } else {
                            setProdSlugIt(slugifyEditorialText(prodTitleIt || `${prodTitlePt}-it`));
                            if (prodErrors.slugIt) setProdErrors((prev) => ({ ...prev, slugIt: undefined }));
                          }
                        }}
                        className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface-muted)] px-2 text-meta font-medium text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        <span>{t("adminStudio.generateSlugAutoCta")}</span>
                      </button>
                    </div>
                    <input
                      id="prod-slug-input"
                      type="text"
                      aria-invalid={Boolean(prodLocale === "pt" ? prodErrors.slugPt : prodErrors.slugIt)}
                      value={prodLocale === "pt" ? prodSlugPt : prodSlugIt}
                      onChange={(e) => {
                        if (prodLocale === "pt") {
                          setProdSlugPt(e.target.value);
                          if (prodErrors.slugPt) setProdErrors((prev) => ({ ...prev, slugPt: undefined }));
                        } else {
                          setProdSlugIt(e.target.value);
                          if (prodErrors.slugIt) setProdErrors((prev) => ({ ...prev, slugIt: undefined }));
                        }
                      }}
                      className="jp-input text-meta"
                    />
                    {(prodLocale === "pt" ? prodErrors.slugPt : prodErrors.slugIt) ? (
                      <p role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {prodLocale === "pt" ? prodErrors.slugPt : prodErrors.slugIt}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1 md:col-span-12">
                    <label htmlFor="prod-subtitle-input" className="text-meta font-medium text-[var(--color-primary)]">
                      {t("adminStudio.excerptLabel")} ({prodLocale.toUpperCase()})
                    </label>
                    <input
                      id="prod-subtitle-input"
                      type="text"
                      required={prodLocale === "pt"}
                      aria-invalid={prodLocale === "pt" && Boolean(prodErrors.subtitle)}
                      aria-describedby={
                        prodLocale === "pt" && prodErrors.subtitle ? "prod-subtitle-error" : undefined
                      }
                      value={prodLocale === "pt" ? prodSubtitlePt : prodSubtitleIt}
                      onChange={(e) => {
                        if (prodLocale === "pt") {
                          setProdSubtitlePt(e.target.value);
                          if (prodErrors.subtitle) {
                            setProdErrors((prev) => ({ ...prev, subtitle: undefined }));
                          }
                        } else {
                          setProdSubtitleIt(e.target.value);
                        }
                      }}
                      className="jp-input"
                    />
                    {prodLocale === "pt" && prodErrors.subtitle ? (
                      <p id="prod-subtitle-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {prodErrors.subtitle}
                      </p>
                    ) : null}
                  </div>
                </div>
              </fieldset>

              {/* 03 · Classificação N-N (categorias em árvore, disciplinas e palavras-chave) */}
              <fieldset className="space-y-4 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <legend className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
                  {t("adminStudio.courseTaxonomy.legend")}
                </legend>
                <TaxonomyMultiPicker
                  idPrefix="prod-taxonomy"
                  locale={locale}
                  taxonomy={taxonomy}
                  selectedCategoryIds={prodCategoryIds}
                  selectedDisciplineIds={prodDisciplineIds}
                  selectedTagIds={prodTagIds}
                  onCategoryIdsChange={setProdCategoryIds}
                  onDisciplineIdsChange={setProdDisciplineIds}
                  onTagIdsChange={setProdTagIds}
                  disabled={savingProd}
                />
              </fieldset>

              {/* 04 · Área Gratuita (flag + validade) */}
              <fieldset className="space-y-4 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <legend className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
                  {t("adminStudio.freeAreaLegend")}
                </legend>
                <FreeAreaFields
                  idPrefix="course"
                  isFreeArea={prodIsFreeArea}
                  freeAreaUntil={prodFreeAreaUntil}
                  onIsFreeAreaChange={setProdIsFreeArea}
                  onFreeAreaUntilChange={setProdFreeAreaUntil}
                  disabled={savingProd}
                />
              </fieldset>

              {/* 05 · Capa e recursos inclusos */}
              <fieldset className="space-y-4 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <legend className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
                  {t("adminStudio.coursesLifecycle.sectionMediaFeatures")}
                </legend>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {prodCoverImagePath ? (
                      <Image
                        src={prodCoverImagePath}
                        alt=""
                        width={96}
                        height={56}
                        unoptimized
                        className="h-14 w-24 rounded-card border border-[var(--admin-border)] object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-24 items-center justify-center rounded-card border border-dashed border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/50 text-[var(--admin-text-muted)]">
                        <ImageIcon className="h-4 w-4" aria-hidden="true" />
                      </div>
                    )}
                    <div className="space-y-0.5">
                      <p className="text-meta font-medium text-[var(--admin-text)]">
                        {t("adminStudio.validation.fields.cover")}
                      </p>
                      <p className="text-meta text-[var(--admin-text-muted)]">
                        {prodCoverImagePath || t("adminStudio.noCoverPlaceholder")}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <AdminActionButton
                      icon={<ImageIcon className="h-3.5 w-3.5" />}
                      label={t("adminStudio.chooseMediaCta")}
                      tooltip={t("adminStudio.chooseMediaCta")}
                      onClick={() => setCoverModalOpen(true)}
                    />
                    {prodCoverImagePath ? (
                      <AdminActionButton
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                        label={t("adminStudio.removeCoverCta")}
                        tooltip={t("adminStudio.removeCoverCta")}
                        variant="danger"
                        onClick={() => setProdCoverImagePath("")}
                      />
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-6 border-t border-[var(--admin-border)] pt-3">
                  <label className="flex items-center gap-2 text-meta text-[var(--admin-text)]">
                    <input
                      type="checkbox"
                      checked={prodTutor}
                      onChange={(e) => setProdTutor(e.target.checked)}
                      className="h-6 w-6 accent-[var(--admin-accent)]"
                    />
                    <span>{t("adminStudio.includesTutorLabel")}</span>
                    <HelpTooltip
                      label={t("adminStudio.includesTutorLabel")}
                      content={t("adminStudio.tooltips.includesTutor")}
                    />
                  </label>
                  <label className="flex items-center gap-2 text-meta text-[var(--admin-text)]">
                    <input
                      type="checkbox"
                      checked={prodCert}
                      onChange={(e) => setProdCert(e.target.checked)}
                      className="h-6 w-6 accent-[var(--admin-accent)]"
                    />
                    <span>{t("adminStudio.certificateEnabledLabel")}</span>
                    <HelpTooltip
                      label={t("adminStudio.certificateEnabledLabel")}
                      content={t("adminStudio.tooltips.certificate")}
                    />
                  </label>
                </div>
              </fieldset>
            </AdminInlineFormPanel>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--admin-border)] px-4 py-3 sm:px-6">
            <p className="min-w-0 truncate text-meta text-[var(--admin-text-muted)]">
              {t("adminStudio.coursesLifecycle.editTitle")}:{" "}
              <span className="font-medium text-[var(--admin-text)]">
                {product?.titlePt || product?.titleIt || product?.slugPt || ""}
              </span>
            </p>
            <AdminActionButton
              icon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
              label={t("adminStudio.entityTabs.closeCta")}
              tooltip={t("adminStudio.entityTabs.closeCta")}
              variant="outline"
              disabled={savingProd}
              onClick={requestCloseProductForm}
              className="min-h-control-sm px-3 text-meta"
            />
          </div>
          {activeTab === "prerequisites" ? (
            <div className="p-4 sm:p-6">
              <PrerequisitesEditor
                entityType="COURSE"
                entityId={courseEntityId}
                locale={locale}
                disabled={savingProd}
              />
            </div>
          ) : activeTab === "modules" ? (
            <div className="p-4 sm:p-6">
              <CourseModulesEditor courseId={courseEntityId} locale={locale} disabled={savingProd} />
            </div>
          ) : (
            <div className="p-4 sm:p-6">
              <ContentLinksEditor
                parentType="COURSE"
                parentId={courseEntityId}
                kind={
                  activeTab === "materials"
                    ? "MATERIAL"
                    : activeTab === "lists"
                      ? "EXERCISE_LIST"
                      : "QUIZ"
                }
                locale={locale}
                disabled={savingProd}
              />
            </div>
          )}
        </>
      )}
    </EntityDetailTabs>
  );
}
