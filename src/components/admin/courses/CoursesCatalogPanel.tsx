"use client";

import { useTranslations } from "next-intl";
import { useTranslateKey } from "@/i18n/translate-key";
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { MediaLibraryModal } from "@/components/admin/MediaLibraryModal";
import {
  AdminActionButton,
  AdminListToolbar,
  AdminPagination,
  AdminRestoreButton,
  AdminTitleEditButton,
  AdminTrashToggle,
  ConfirmInlineAction,
  EmptyStateCard,
  FreeAreaBadge,
  useAdminToast,
} from "@/components/admin/ui";
import {
  AlertCircle,
  Archive,
  BookOpen,
  Layers,
  Pause,
  Pencil,
  Play,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import type { AdminCommercialRuleRecord, AdminProductCourseSummary } from "@/domain/admin/types";
import { formatBrlCents } from "@/domain/billing/pricing";
import type { ProductDiscipline, ProductType } from "@/domain/catalog/types";
import type { ContentStatus } from "@/domain/content/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { CEFR_ORDER, formatCourseCefrLevelsLabel } from "@/domain/shared/soft-delete";
import type { CefrLevel, TaxonomySnapshot } from "@/domain/taxonomy/types";
import { Link } from "@/i18n/navigation";
import { CourseProductForm } from "./CourseProductForm";
import { useCourseProductForm } from "./useCourseProductForm";

export interface CoursesCatalogPanelProps {
  readonly locale: SupportedLocale;
  readonly products: readonly AdminProductCourseSummary[];
  readonly setProducts: Dispatch<SetStateAction<readonly AdminProductCourseSummary[]>>;
  readonly showTrashCourses: boolean;
  readonly setShowTrashCourses: (value: boolean) => void;
  readonly refreshCoursesList: (includeDeleted?: boolean) => Promise<void>;
  readonly initialCommercialRules: readonly AdminCommercialRuleRecord[];
  /** Taxonomia para os seletores N-N do formulário de curso (categorias em árvore, disciplinas, palavras-chave). */
  readonly taxonomy: TaxonomySnapshot;
}

/**
 * Catálogo de Cursos (`/admin/ensino/cursos`): filtros/paginação, formulário inline de
 * criação/edição de produto (com guarda de alterações não salvas e taxonomia N-N) e lista de
 * produtos com ciclo de vida (pausar/reativar/arquivar/excluir/Lixeira).
 *
 * **Não gerencia mais módulos embutidos** (Estúdio IA v2, fase 6b — `juliapontes#117`): os
 * módulos são entidades reutilizáveis em `/admin/ensino/modulos` e o vínculo com o curso é a
 * relação N-N `course_modules` (`ModuleCoursesEditor`) — o catálogo apenas encaminha para lá.
 *
 * @param props Produtos + setter, filtro de lixeira, `refreshCoursesList`, regras comerciais e taxonomia.
 * @returns Seção com toolbar, formulário inline, lista de produtos e diálogos auxiliares.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <CoursesCatalogPanel locale={locale} products={products} setProducts={setProducts} showTrashCourses={showTrashCourses}
 *   setShowTrashCourses={setShowTrashCourses} refreshCoursesList={refreshCoursesList}
 *   initialCommercialRules={initialCommercialRules} taxonomy={taxonomy} />
 */
export function CoursesCatalogPanel({
  locale,
  products,
  setProducts,
  showTrashCourses,
  setShowTrashCourses,
  refreshCoursesList,
  initialCommercialRules,
  taxonomy,
}: CoursesCatalogPanelProps) {
  const t = useTranslations();
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const productForm = useCourseProductForm({
    initialCommercialRules,
    setProducts,
    refreshCoursesList,
  });

  const {
    showProductForm,
    editingProductId,
    savingProd,
    busyProductId,
    coverModalOpen,
    setCoverModalOpen,
    setProdCoverImagePath,
    pendingCourseAction,
    setPendingCourseAction,
    unsavedDialogRef,
    executePendingCourseAction,
    persistProduct,
    openNewProductForm,
    openEditProductForm,
    handleChangeProductStatus,
    handleDeleteProduct,
    closeProductFormImmediately,
    setBusyProductId,
    activeCommercialRules,
    defaultCommercialRule,
  } = productForm;

  const [loadingTrashCourses, setLoadingTrashCourses] = useState(false);
  const editingProduct =
    editingProductId === null ? null : (products.find((prod) => prod.id === editingProductId) ?? null);

  const [courseSearch, setCourseSearch] = useState("");
  const [courseDiscFilter, setCourseDiscFilter] = useState<"" | ProductDiscipline>("");
  const [courseTypeFilter, setCourseTypeFilter] = useState<"" | ProductType>("");
  const [courseStatusFilter, setCourseStatusFilter] = useState<"" | ContentStatus>("");
  const [courseCefrFilter, setCourseCefrFilter] = useState<"" | CefrLevel>("");
  const [coursePage, setCoursePage] = useState(1);
  const [coursePageSize, setCoursePageSize] = useState(10);

  const filteredProducts = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (showTrashCourses ? !p.deletedAt : Boolean(p.deletedAt)) return false;
      if (courseDiscFilter && p.discipline !== courseDiscFilter) return false;
      if (courseTypeFilter && p.productType !== courseTypeFilter) return false;
      if (courseStatusFilter && p.status !== courseStatusFilter) return false;
      if (courseCefrFilter && p.cefrLevels.length > 0 && !p.cefrLevels.includes(courseCefrFilter)) {
        return false;
      }
      if (q) {
        const hay = `${p.titlePt} ${p.titleIt ?? ""} ${p.subtitlePt} ${p.cefrLevels.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    products,
    showTrashCourses,
    courseSearch,
    courseDiscFilter,
    courseTypeFilter,
    courseStatusFilter,
    courseCefrFilter,
  ]);

  const pagedProducts = useMemo(() => {
    const safePage = Math.min(coursePage, Math.max(1, Math.ceil(filteredProducts.length / coursePageSize)));
    return filteredProducts.slice((safePage - 1) * coursePageSize, safePage * coursePageSize);
  }, [filteredProducts, coursePage, coursePageSize]);

  async function handleToggleCourseTrash() {
    const next = !showTrashCourses;
    setLoadingTrashCourses(true);
    try {
      if (next) {
        closeProductFormImmediately();
      }
      await refreshCoursesList(next);
      setShowTrashCourses(next);
      setCoursePage(1);
    } finally {
      setLoadingTrashCourses(false);
    }
  }

  async function handleRestoreProduct(productId: string) {
    setBusyProductId(productId);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "PRODUCT", id: productId }),
      });
      const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      await refreshCoursesList(showTrashCourses);
      pushToast({ tone: "success", title: t("adminStudio.trash.restoredSuccess") });
    } finally {
      setBusyProductId(null);
    }
  }


  function productTypeLabel(type: ProductType): string {
    switch (type) {
      case "RECORDED_COURSE":
        return t("adminStudio.enums.productType.RECORDED_COURSE");
      case "DIGITAL_MATERIAL":
        return t("adminStudio.enums.productType.DIGITAL_MATERIAL");
      case "LIVE_COHORT":
        return t("adminStudio.enums.productType.LIVE_COHORT");
      case "SUBSCRIPTION_PLAN":
        return t("adminStudio.enums.productType.SUBSCRIPTION_PLAN");
      case "PRIVATE_LESSON_PACK":
        return t("adminStudio.enums.productType.PRIVATE_LESSON_PACK");
      default:
        return type;
    }
  }

  return (
    <>
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={courseSearch}
            onSearchChange={(val) => {
              setCourseSearch(val);
              setCoursePage(1);
            }}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={filteredProducts.length}
            filters={
              <>
                <select
                  aria-label={t("adminStudio.postDisciplineLabel")}
                  title={t("adminStudio.postDisciplineLabel")}
                  value={courseDiscFilter}
                  onChange={(e) => {
                    setCourseDiscFilter(e.target.value as "" | ProductDiscipline);
                    setCoursePage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                >
                  <option value="">{t("adminStudio.exercises.allDisciplines")}</option>
                  <option value="ITALIAN">{t("catalog.disciplineItalian")}</option>
                  <option value="PORTUGUESE">{t("catalog.disciplinePortuguese")}</option>
                </select>
                <select
                  aria-label={t("adminStudio.table.format")}
                  title={t("adminStudio.table.format")}
                  value={courseTypeFilter}
                  onChange={(e) => {
                    setCourseTypeFilter(e.target.value as "" | ProductType);
                    setCoursePage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                >
                  <option value="">{t("adminStudio.exercises.allTypes")}</option>
                  <option value="RECORDED_COURSE">{t("adminStudio.enums.productType.RECORDED_COURSE")}</option>
                  <option value="DIGITAL_MATERIAL">{t("adminStudio.enums.productType.DIGITAL_MATERIAL")}</option>
                  <option value="LIVE_COHORT">{t("adminStudio.enums.productType.LIVE_COHORT")}</option>
                  <option value="SUBSCRIPTION_PLAN">{t("adminStudio.enums.productType.SUBSCRIPTION_PLAN")}</option>
                  <option value="PRIVATE_LESSON_PACK">{t("adminStudio.enums.productType.PRIVATE_LESSON_PACK")}</option>
                </select>
                <select
                  aria-label={t("adminStudio.coursesLifecycle.statusFilterLabel")}
                  title={t("adminStudio.coursesLifecycle.statusFilterLabel")}
                  value={courseStatusFilter}
                  onChange={(e) => {
                    setCourseStatusFilter(e.target.value as "" | ContentStatus);
                    setCoursePage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                >
                  <option value="">{t("adminStudio.coursesLifecycle.statusAll")}</option>
                  <option value="PUBLISHED">{t("adminStudio.coursesLifecycle.statusActive")}</option>
                  <option value="DRAFT">{t("adminStudio.coursesLifecycle.statusPaused")}</option>
                  <option value="ARCHIVED">{t("adminStudio.coursesLifecycle.statusArchived")}</option>
                </select>
                <select
                  aria-label={t("adminStudio.coursesLifecycle.levelLabel")}
                  title={t("adminStudio.coursesLifecycle.levelLabel")}
                  value={courseCefrFilter}
                  onChange={(e) => {
                    setCourseCefrFilter(e.target.value as "" | CefrLevel);
                    setCoursePage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                >
                  <option value="">{t("adminStudio.coursesLifecycle.levelAll")}</option>
                  {CEFR_ORDER.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </>
            }
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <AdminTrashToggle
                  showingTrash={showTrashCourses}
                  loading={loadingTrashCourses}
                  onToggle={() => void handleToggleCourseTrash()}
                />
                {!showTrashCourses && (!showProductForm || editingProductId) ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={t("adminStudio.toggleNewProductCta")}
                    tooltip={t("adminStudio.toggleNewProductCta")}
                    variant="primary"
                    onClick={openNewProductForm}
                  />
                ) : null}
              </div>
            }
          />

          {showProductForm ? (
            <CourseProductForm
              key={editingProductId ?? "new"}
              form={productForm}
              locale={locale}
              taxonomy={taxonomy}
              product={editingProduct}
            />
          ) : null}
          {filteredProducts.length === 0 ? (
            <EmptyStateCard
              icon={<BookOpen className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={
                showTrashCourses
                  ? t("adminStudio.trash.emptyTrashTitle")
                  : t("adminStudio.coursesLifecycle.emptyFiltered")
              }
              description={
                showTrashCourses
                  ? t("adminStudio.trash.emptyTrashBody")
                  : t("adminStudio.coursesSubtitle")
              }
              action={
                !showTrashCourses ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={t("adminStudio.toggleNewProductCta")}
                    tooltip={t("adminStudio.toggleNewProductCta")}
                    variant="primary"
                    onClick={openNewProductForm}
                  />
                ) : undefined
              }
            />
          ) : (
            <div className="divide-y divide-[var(--color-hairline)]">
              {pagedProducts.map((prod) => {
                const isEditing = editingProductId === prod.id;
                const isBusy = busyProductId === prod.id;
                const isDeleted = Boolean(prod.deletedAt);
                const levelText = formatCourseCefrLevelsLabel(
                  prod.cefrLevels,
                  t("adminStudio.coursesLifecycle.levelAll"),
                );
                const ruleName = prod.commercialRuleId
                  ? activeCommercialRules.find((r) => r.id === prod.commercialRuleId)?.name ?? null
                  : defaultCommercialRule?.name ?? null;
                const statusBadgeClass = isDeleted
                  ? "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]"
                  : prod.status === "PUBLISHED"
                    ? "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                    : prod.status === "ARCHIVED"
                      ? "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]"
                      : "bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]";
                const statusBadgeLabel = isDeleted
                  ? t("adminStudio.trash.deletedBadge")
                  : prod.status === "PUBLISHED"
                    ? t("adminStudio.coursesLifecycle.statusActive")
                    : prod.status === "ARCHIVED"
                      ? t("adminStudio.coursesLifecycle.statusArchived")
                      : t("adminStudio.coursesLifecycle.statusPaused");

                return (
                  <article
                    key={prod.id}
                    className={`p-5 transition-colors ${
                      isEditing ? "bg-[var(--admin-accent-soft)]/35" : ""
                    }`}
                  >
                    <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="flex flex-wrap items-center gap-2 text-meta font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]">
                          <span className="text-[var(--color-brand-secondary)]">
                            {prod.discipline === "PORTUGUESE"
                              ? t("catalog.disciplinePortuguese")
                              : t("catalog.disciplineItalian")}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{productTypeLabel(prod.productType)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{levelText}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatBrlCents(prod.priceCents, locale)}
                          </span>
                          <span className={`rounded-pill px-2 py-1 text-meta font-semibold normal-case tracking-normal ${statusBadgeClass}`}>
                            {statusBadgeLabel}
                          </span>
                          <FreeAreaBadge isFreeArea={prod.isFreeArea} freeAreaUntil={prod.freeAreaUntil} />
                        </p>
                        <h2 className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
                          <AdminTitleEditButton
                            label={prod.titlePt}
                            editTooltipPrefix={t("adminStudio.editCta")}
                            disabled={isDeleted || isBusy}
                            onClick={() => openEditProductForm(prod)}
                          />
                        </h2>
                        <p className="text-meta text-[var(--color-secondary)] tabular-nums">
                          {prod.modules.length} {t("adminStudio.courseBuilder.modulesWord")} ·{" "}
                          {prod.cohorts.length} {t("adminStudio.courseBuilder.cohortsWord")}
                          {ruleName ? ` · ${ruleName}` : ""}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {isDeleted ? (
                          <AdminRestoreButton
                            itemLabel={prod.titlePt}
                            loading={isBusy}
                            onRestore={() => void handleRestoreProduct(prod.id)}
                          />
                        ) : (
                          <>
                            <Link
                              href="/admin/ensino/modulos"
                              prefetch={false}
                              title={`${t("adminStudio.coursesLifecycle.manageModulesCta")}: ${prod.titlePt}`}
                              className="inline-flex min-h-control-sm items-center gap-2 rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 text-meta font-semibold text-[var(--admin-text)] transition-colors hover:bg-[var(--admin-surface-muted)]"
                            >
                              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{t("adminStudio.coursesLifecycle.manageModulesCta")}</span>
                            </Link>

                            <AdminActionButton
                              icon={<Pencil className="h-3.5 w-3.5" />}
                              label={t("adminStudio.editCta")}
                              tooltip={`${t("adminStudio.editCta")}: ${prod.titlePt}`}
                              disabled={isBusy}
                              onClick={() => openEditProductForm(prod)}
                            />

                            {prod.status === "PUBLISHED" ? (
                              <AdminActionButton
                                icon={<Pause className="h-3.5 w-3.5" />}
                                label={t("adminStudio.coursesLifecycle.pauseCta")}
                                tooltip={t("adminStudio.coursesLifecycle.pauseTooltip")}
                                disabled={isBusy}
                                onClick={() => void handleChangeProductStatus(prod.id, "DRAFT")}
                              />
                            ) : (
                              <AdminActionButton
                                icon={<Play className="h-3.5 w-3.5" />}
                                label={t("adminStudio.coursesLifecycle.reactivateCta")}
                                tooltip={t("adminStudio.coursesLifecycle.reactivateTooltip")}
                                variant="primary"
                                disabled={isBusy}
                                onClick={() => void handleChangeProductStatus(prod.id, "PUBLISHED")}
                              />
                            )}

                            {prod.status !== "ARCHIVED" ? (
                              <AdminActionButton
                                icon={<Archive className="h-3.5 w-3.5" />}
                                label={t("adminStudio.coursesLifecycle.archiveCta")}
                                tooltip={t("adminStudio.coursesLifecycle.archiveTooltip")}
                                disabled={isBusy}
                                onClick={() => void handleChangeProductStatus(prod.id, "ARCHIVED")}
                              />
                            ) : null}

                            <ConfirmInlineAction
                              triggerLabel={t("adminStudio.deleteCta")}
                              triggerSrSuffix={prod.titlePt}
                              confirmMessage={t("adminStudio.coursesLifecycle.confirmDeleteMessage")}
                              confirmLabel={t("adminStudio.confirmDeleteCta")}
                              cancelLabel={t("adminStudio.cancelCta")}
                              loading={isBusy}
                              onConfirm={() => handleDeleteProduct(prod.id)}
                            />
                          </>
                        )}
                      </div>
                    </div>
                </article>
              );
              })}
            </div>
          )}
          <AdminPagination
            totalItems={filteredProducts.length}
            page={coursePage}
            pageSize={coursePageSize}
            onPageChange={setCoursePage}
            onPageSizeChange={setCoursePageSize}
          />
        </section>

      <dialog
        ref={unsavedDialogRef}
        aria-labelledby="unsaved-course-title"
        onCancel={(e) => {
          e.preventDefault();
          setPendingCourseAction(null);
        }}
        className="jp-dialog"
      >
        <div className="flex flex-col gap-4 p-6">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--admin-alert)]" aria-hidden="true" />
            <div className="space-y-1">
              <h2
                id="unsaved-course-title"
                className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]"
              >
                {t("adminStudio.materials.unsavedTitle")}
              </h2>
              <p className="text-meta leading-relaxed text-[var(--admin-text-muted)]">
                {t("adminStudio.coursesLifecycle.unsavedBody")}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--admin-border)] pt-4">
            <AdminActionButton
              icon={<X className="h-3.5 w-3.5" />}
              label={t("adminStudio.materials.keepEditingCta")}
              tooltip={t("adminStudio.materials.keepEditingCta")}
              variant="outline"
              disabled={savingProd}
              onClick={() => setPendingCourseAction(null)}
            />
            <AdminActionButton
              icon={<Trash2 className="h-3.5 w-3.5" />}
              label={t("adminStudio.materials.discardAndContinueCta")}
              tooltip={t("adminStudio.materials.discardAndContinueCta")}
              variant="danger"
              disabled={savingProd}
              onClick={() => {
                const action = pendingCourseAction;
                setPendingCourseAction(null);
                if (action) executePendingCourseAction(action);
              }}
            />
            <AdminActionButton
              icon={<Save className="h-3.5 w-3.5" />}
              label={savingProd ? t("adminStudio.savingCta") : t("adminStudio.materials.saveAndContinueCta")}
              tooltip={t("adminStudio.materials.saveAndContinueCta")}
              variant="primary"
              disabled={savingProd}
              onClick={() => {
                const action = pendingCourseAction;
                void (async () => {
                  const saved = await persistProduct(action?.type === "close");
                  setPendingCourseAction(null);
                  if (saved && action && action.type !== "close") {
                    executePendingCourseAction(action);
                  }
                })();
              }}
            />
          </div>
        </div>
      </dialog>

      <MediaLibraryModal
        open={coverModalOpen}
        onClose={() => setCoverModalOpen(false)}
        onSelectAsset={(asset) => {
          setProdCoverImagePath(asset.publicUrl);
          setCoverModalOpen(false);
        }}
      />
    </>
  );
}
