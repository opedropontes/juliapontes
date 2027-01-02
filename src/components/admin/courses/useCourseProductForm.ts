"use client";

import { useTranslations } from "next-intl";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from "react";
import { resolveInitialCommercialRuleId, useAdminToast } from "@/components/admin/ui";
import { freeAreaFormFieldsFrom, freeAreaUpsertFields } from "@/components/admin/ui/free-area-fields";
import type { AdminCommercialRuleRecord, AdminProductCourseSummary } from "@/domain/admin/types";
import { formatCentsForBrlInput, parseBrlReaisToCents } from "@/domain/billing/pricing";
import type { PaymentMethod, ProductDiscipline, ProductType } from "@/domain/catalog/types";
import type { ContentStatus } from "@/domain/content/types";
import { slugifyEditorialText } from "@/domain/media/media-security";
import { normalizeCefrLevels } from "@/domain/shared/soft-delete";
import type { CefrLevel } from "@/domain/taxonomy/types";
import { useTranslateKey } from "@/i18n/translate-key";

export type PendingCourseAction =
  | { readonly type: "new" }
  | { readonly type: "edit"; readonly product: AdminProductCourseSummary }
  | { readonly type: "close" };

const COURSE_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

export interface UseCourseProductFormOptions {
  readonly initialCommercialRules: readonly AdminCommercialRuleRecord[];
  readonly setProducts: Dispatch<SetStateAction<readonly AdminProductCourseSummary[]>>;
  readonly refreshCoursesList: (includeDeleted?: boolean) => Promise<void>;
}

/**
 * Estado e ações do formulário inline de produto/curso do catálogo (`/admin/ensino/cursos`).
 *
 * Concentra os campos PT/IT, níveis CEFR, condição comercial, preços, capa, taxonomia N-N
 * (`categoryIds`/`disciplineIds`/`tagIds`), erros de validação, a guarda de alterações não salvas
 * (`isCourseDirty` + `pendingCourseAction`) e as chamadas de API de criar/editar, alterar status
 * e excluir produto.
 *
 * @param options Regras comerciais iniciais, setter de produtos e recarga do catálogo.
 * @returns Controlador com todo o estado/setters/handlers do formulário de produto.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * const productForm = useCourseProductForm({ initialCommercialRules, setProducts, refreshCoursesList });
 * <CourseProductForm form={productForm} locale={locale} taxonomy={taxonomy} />
 */
export function useCourseProductForm({
  initialCommercialRules,
  setProducts,
  refreshCoursesList,
}: UseCourseProductFormOptions) {
  const t = useTranslations();
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [showProductForm, setShowProductForm] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodLocale, setProdLocale] = useState<"pt" | "it">("pt");
  const [prodType, setProdType] = useState<ProductType>("RECORDED_COURSE");
  const [prodDisc, setProdDisc] = useState<ProductDiscipline>("ITALIAN");
  const [prodCefrLevels, setProdCefrLevels] = useState<CefrLevel[]>([]);
  const [prodCommercialRuleId, setProdCommercialRuleId] = useState<string>("");
  const [prodStatus, setProdStatus] = useState<ContentStatus>("PUBLISHED");
  const [prodTitlePt, setProdTitlePt] = useState("");
  const [prodSlugPt, setProdSlugPt] = useState("");
  const [prodSubtitlePt, setProdSubtitlePt] = useState("");
  const [prodTitleIt, setProdTitleIt] = useState("");
  const [prodSlugIt, setProdSlugIt] = useState("");
  const [prodSubtitleIt, setProdSubtitleIt] = useState("");
  const [prodPriceReais, setProdPriceReais] = useState("297,00");
  const [prodCreditsGranted, setProdCreditsGranted] = useState("4");
  const [prodWorkloadHours, setProdWorkloadHours] = useState("12");
  const [prodCoverImagePath, setProdCoverImagePath] = useState("");
  const [prodCategoryIds, setProdCategoryIds] = useState<readonly string[]>([]);
  const [prodDisciplineIds, setProdDisciplineIds] = useState<readonly string[]>([]);
  const [prodTagIds, setProdTagIds] = useState<readonly string[]>([]);
  const [prodErrors, setProdErrors] = useState<{
    readonly title?: string;
    readonly subtitle?: string;
    readonly price?: string;
    readonly slugPt?: string;
    readonly slugIt?: string;
  }>({});
  const [prodTutor, setProdTutor] = useState(true);
  const [prodCert, setProdCert] = useState(true);
  const [prodIsFreeArea, setProdIsFreeArea] = useState(false);
  const [prodFreeAreaUntil, setProdFreeAreaUntil] = useState("");
  const [savingProd, setSavingProd] = useState(false);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [coverModalOpen, setCoverModalOpen] = useState(false);
  const [courseBaseline, setCourseBaseline] = useState("");
  const [pendingCourseAction, setPendingCourseAction] = useState<PendingCourseAction | null>(null);
  const courseFormRef = useRef<HTMLFormElement | null>(null);
  const unsavedDialogRef = useRef<HTMLDialogElement | null>(null);

  const activeCommercialRules = useMemo(
    () => initialCommercialRules.filter((r) => !r.deletedAt && r.isActive),
    [initialCommercialRules],
  );
  const defaultCommercialRule = useMemo(
    () => activeCommercialRules.find((r) => r.isDefault) ?? null,
    [activeCommercialRules],
  );
  const selectedCommercialRule = useMemo(
    () =>
      (prodCommercialRuleId
        ? activeCommercialRules.find((r) => r.id === prodCommercialRuleId)
        : defaultCommercialRule) ?? null,
    [activeCommercialRules, defaultCommercialRule, prodCommercialRuleId],
  );

  const currentCourseSnapshot = useMemo(
    () =>
      JSON.stringify({
        prodType,
        prodDisc,
        prodCefrLevels,
        prodCommercialRuleId,
        prodStatus,
        prodTitlePt,
        prodSlugPt,
        prodSubtitlePt,
        prodTitleIt,
        prodSlugIt,
        prodSubtitleIt,
        prodPriceReais,
        prodCreditsGranted,
        prodWorkloadHours,
        prodCoverImagePath,
        prodTutor,
        prodCert,
        prodIsFreeArea,
        prodFreeAreaUntil,
        prodCategoryIds,
        prodDisciplineIds,
        prodTagIds,
      }),
    [
      prodType,
      prodDisc,
      prodCefrLevels,
      prodCommercialRuleId,
      prodStatus,
      prodTitlePt,
      prodSlugPt,
      prodSubtitlePt,
      prodTitleIt,
      prodSlugIt,
      prodSubtitleIt,
      prodPriceReais,
      prodCreditsGranted,
      prodWorkloadHours,
      prodCoverImagePath,
      prodTutor,
      prodCert,
      prodIsFreeArea,
      prodFreeAreaUntil,
      prodCategoryIds,
      prodDisciplineIds,
      prodTagIds,
    ],
  );

  const isCourseDirty =
    showProductForm && Boolean(courseBaseline) && currentCourseSnapshot !== courseBaseline;

  useEffect(() => {
    const dialog = unsavedDialogRef.current;
    if (!dialog) return;
    if (pendingCourseAction && !dialog.open) {
      dialog.showModal();
    } else if (!pendingCourseAction && dialog.open) {
      dialog.close();
    }
  }, [pendingCourseAction]);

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

  function parseProductPriceCents(): number | null {
    const cents = parseBrlReaisToCents(prodPriceReais);
    if (cents === null || cents > 5_000_000) return null;
    return cents;
  }

  function applyNewProductForm() {
    const defaultRuleId = resolveInitialCommercialRuleId(activeCommercialRules);
    setEditingProductId(null);
    setProdLocale("pt");
    setProdType("RECORDED_COURSE");
    setProdDisc("ITALIAN");
    setProdCefrLevels([]);
    setProdCommercialRuleId(defaultRuleId);
    setProdStatus("PUBLISHED");
    setProdTitlePt("");
    setProdSlugPt("");
    setProdSubtitlePt("");
    setProdTitleIt("");
    setProdSlugIt("");
    setProdSubtitleIt("");
    setProdPriceReais("297,00");
    setProdCreditsGranted("4");
    setProdWorkloadHours("12");
    setProdCoverImagePath("");
    setProdTutor(true);
    setProdCert(true);
    setProdIsFreeArea(false);
    setProdFreeAreaUntil("");
    setProdCategoryIds([]);
    setProdDisciplineIds([]);
    setProdTagIds([]);
    setProdErrors({});
    setCourseBaseline(
      JSON.stringify({
        prodType: "RECORDED_COURSE",
        prodDisc: "ITALIAN",
        prodCefrLevels: [],
        prodCommercialRuleId: defaultRuleId,
        prodStatus: "PUBLISHED",
        prodTitlePt: "",
        prodSlugPt: "",
        prodSubtitlePt: "",
        prodTitleIt: "",
        prodSlugIt: "",
        prodSubtitleIt: "",
        prodPriceReais: "297,00",
        prodCreditsGranted: "4",
        prodWorkloadHours: "12",
        prodCoverImagePath: "",
        prodTutor: true,
        prodCert: true,
        prodIsFreeArea: false,
        prodFreeAreaUntil: "",
        prodCategoryIds: [],
        prodDisciplineIds: [],
        prodTagIds: [],
      }),
    );
    setShowProductForm(true);
    window.setTimeout(() => courseFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  }

  function applyEditProductForm(p: AdminProductCourseSummary) {
    const disc: ProductDiscipline = p.discipline === "PORTUGUESE" ? "PORTUGUESE" : "ITALIAN";
    const priceStr = formatCentsForBrlInput(p.priceCents);
    const creditsStr = String(Math.max(0, p.creditsGranted || 0));
    const workloadStr = String(Math.max(0, p.workloadHours || 0));
    const cover = p.coverImagePath ?? "";
    const levels = normalizeCefrLevels(p.cefrLevels);
    const ruleId = resolveInitialCommercialRuleId(activeCommercialRules, p.commercialRuleId);
    const categoryIds = [...p.categoryIds];
    const disciplineIds = [...p.disciplineIds];
    const tagIds = [...p.tagIds];
    const freeArea = freeAreaFormFieldsFrom(p);

    setEditingProductId(p.id);
    setProdLocale("pt");
    setProdType(p.productType);
    setProdDisc(disc);
    setProdCefrLevels([...levels]);
    setProdCommercialRuleId(ruleId);
    setProdStatus(p.status);
    setProdTitlePt(p.titlePt);
    setProdSlugPt(p.slugPt);
    setProdSubtitlePt(p.subtitlePt);
    setProdTitleIt(p.titleIt);
    setProdSlugIt(p.slugIt);
    setProdSubtitleIt(p.subtitleIt);
    setProdPriceReais(priceStr);
    setProdCreditsGranted(creditsStr);
    setProdWorkloadHours(workloadStr);
    setProdCoverImagePath(cover);
    setProdTutor(p.includesAiTutor);
    setProdCert(p.certificateEnabled);
    setProdIsFreeArea(freeArea.isFreeArea);
    setProdFreeAreaUntil(freeArea.freeAreaUntil);
    setProdCategoryIds(categoryIds);
    setProdDisciplineIds(disciplineIds);
    setProdTagIds(tagIds);
    setProdErrors({});
    setCourseBaseline(
      JSON.stringify({
        prodType: p.productType,
        prodDisc: disc,
        prodCefrLevels: levels,
        prodCommercialRuleId: ruleId,
        prodStatus: p.status,
        prodTitlePt: p.titlePt,
        prodSlugPt: p.slugPt,
        prodSubtitlePt: p.subtitlePt,
        prodTitleIt: p.titleIt,
        prodSlugIt: p.slugIt,
        prodSubtitleIt: p.subtitleIt,
        prodPriceReais: priceStr,
        prodCreditsGranted: creditsStr,
        prodWorkloadHours: workloadStr,
        prodCoverImagePath: cover,
        prodTutor: p.includesAiTutor,
        prodCert: p.certificateEnabled,
        prodIsFreeArea: freeArea.isFreeArea,
        prodFreeAreaUntil: freeArea.freeAreaUntil,
        prodCategoryIds: categoryIds,
        prodDisciplineIds: disciplineIds,
        prodTagIds: tagIds,
      }),
    );
    setShowProductForm(true);
    window.setTimeout(() => courseFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  }

  function closeProductFormImmediately() {
    setShowProductForm(false);
    setEditingProductId(null);
    setProdErrors({});
    setCourseBaseline("");
  }

  function executePendingCourseAction(action: PendingCourseAction) {
    if (action.type === "new") applyNewProductForm();
    else if (action.type === "edit") applyEditProductForm(action.product);
    else closeProductFormImmediately();
  }

  function openNewProductForm() {
    if (showProductForm && isCourseDirty) {
      setPendingCourseAction({ type: "new" });
      return;
    }
    applyNewProductForm();
  }

  function openEditProductForm(p: AdminProductCourseSummary) {
    if (showProductForm && editingProductId === p.id) {
      courseFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (showProductForm && isCourseDirty) {
      setPendingCourseAction({ type: "edit", product: p });
      return;
    }
    applyEditProductForm(p);
  }

  function requestCloseProductForm() {
    if (showProductForm && isCourseDirty) {
      setPendingCourseAction({ type: "close" });
      return;
    }
    closeProductFormImmediately();
  }

    async function persistProduct(closeOnSuccess = true): Promise<boolean> {
    const titlePtTrimmed = prodTitlePt.trim();
    const subtitlePtTrimmed = prodSubtitlePt.trim();
    const titleItFinal = prodTitleIt.trim() || titlePtTrimmed;
    const subtitleItFinal = prodSubtitleIt.trim() || subtitlePtTrimmed;
    const slugPtFinal = prodSlugPt.trim() || slugifyEditorialText(titlePtTrimmed) || "curso";
    const slugItFinal =
      prodSlugIt.trim() ||
      (prodTitleIt.trim()
        ? slugifyEditorialText(prodTitleIt.trim())
        : `${slugPtFinal}-it`) ||
      `${slugPtFinal}-it`;
    const parsedPriceCents = parseProductPriceCents();

    const nextErrors: {
      title?: string;
      subtitle?: string;
      price?: string;
      slugPt?: string;
      slugIt?: string;
    } = {};

    if (parsedPriceCents === null) {
      nextErrors.price = t("adminStudio.priceBrlInvalid");
    }
    if (titlePtTrimmed.length < 3) {
      nextErrors.title = t("adminStudio.validation.titleRequired");
    }
    if (subtitlePtTrimmed.length < 3) {
      nextErrors.subtitle = t("adminStudio.productSubtitleInvalid");
    }
    if (slugPtFinal.length < 2 || slugPtFinal.length > 100 || !COURSE_SLUG_REGEX.test(slugPtFinal)) {
      nextErrors.slugPt = t("adminStudio.validation.slugInvalid");
    }
    if (slugItFinal.length < 2 || slugItFinal.length > 100 || !COURSE_SLUG_REGEX.test(slugItFinal)) {
      nextErrors.slugIt = t("adminStudio.validation.slugInvalid");
    }

    if (
      nextErrors.price ||
      nextErrors.title ||
      nextErrors.subtitle ||
      nextErrors.slugPt ||
      nextErrors.slugIt
    ) {
      setProdErrors(nextErrors);
      if (nextErrors.title || nextErrors.subtitle || nextErrors.slugPt) {
        setProdLocale("pt");
      } else if (nextErrors.slugIt) {
        setProdLocale("it");
      }
      const firstId = nextErrors.price
        ? "prod-price"
        : nextErrors.title
          ? "prod-title-input"
          : nextErrors.slugPt || nextErrors.slugIt
            ? "prod-slug-input"
            : "prod-subtitle-input";
      window.setTimeout(() => document.getElementById(firstId)?.focus(), 40);
      return false;
    }

    setProdErrors({});
    setSavingProd(true);
    const creditsNum =
      prodType === "PRIVATE_LESSON_PACK"
        ? Math.max(0, Math.min(Number.parseInt(prodCreditsGranted, 10) || 4, 200))
        : 0;
    const workloadNum = Math.max(0, Math.min(Number.parseInt(prodWorkloadHours, 10) || 0, 500));

    try {
      const url = editingProductId
        ? `/api/admin/products/${editingProductId}`
        : "/api/admin/products";
      const res = await fetch(url, {
        method: editingProductId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingProductId ? { id: editingProductId } : {}),
          productType: prodType,
          discipline: prodDisc,
          cefrLevels: prodCefrLevels,
          commercialRuleId: prodCommercialRuleId || null,
          priceCents: parsedPriceCents,
          billingInterval: prodType === "SUBSCRIPTION_PLAN" ? "MONTHLY" : "ONE_TIME",
          creditsGranted: creditsNum,
          includesAiTutor: prodTutor,
          status: prodStatus,
          coverImagePath: prodCoverImagePath.trim() || null,
          slugPt: slugPtFinal,
          titlePt: titlePtTrimmed,
          subtitlePt: subtitlePtTrimmed,
          slugIt: slugItFinal,
          titleIt: titleItFinal,
          subtitleIt: subtitleItFinal,
          workloadHours: workloadNum,
          certificateEnabled: prodCert,
          ...freeAreaUpsertFields({
            isFreeArea: prodIsFreeArea,
            freeAreaUntil: prodFreeAreaUntil,
          }),
          categoryIds: prodCategoryIds,
          disciplineIds: prodDisciplineIds,
          tagIds: prodTagIds,
        }),
      });
      const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return false;
      }
      await refreshCoursesList();
      if (closeOnSuccess) {
        closeProductFormImmediately();
      } else {
        setCourseBaseline("");
      }
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
      return true;
    } finally {
      setSavingProd(false);
    }
  }
  async function handleSaveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await persistProduct(true);
  }

  async function handleChangeProductStatus(productId: string, nextStatus: ContentStatus) {
    setBusyProductId(productId);
    try {
      const res = await fetch(`/api/admin/products/${productId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      setProducts((prev) =>
        prev.map((p) => (p.id === productId ? { ...p, status: nextStatus } : p)),
      );
      if (editingProductId === productId) {
        setProdStatus(nextStatus);
        setCourseBaseline((prev) => {
          if (!prev) return prev;
          try {
            return JSON.stringify({ ...(JSON.parse(prev) as Record<string, unknown>), prodStatus: nextStatus });
          } catch {
            return prev;
          }
        });
      }
      const successKey =
        nextStatus === "PUBLISHED"
          ? "adminStudio.coursesLifecycle.reactivatedSuccess"
          : nextStatus === "ARCHIVED"
            ? "adminStudio.coursesLifecycle.archivedSuccess"
            : "adminStudio.coursesLifecycle.pausedSuccess";
      pushToast({ tone: "success", title: t(successKey as never) });
    } finally {
      setBusyProductId(null);
    }
  }

  async function handleDeleteProduct(productId: string) {
    setBusyProductId(productId);
    try {
      const res = await fetch(`/api/admin/products/${productId}`, { method: "DELETE" });
      const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      if (editingProductId === productId) {
        closeProductFormImmediately();
      }
      setProducts((prev) => prev.filter((p) => p.id !== productId));
      pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
    } finally {
      setBusyProductId(null);
    }
  }

  return {
    showProductForm,
    setShowProductForm,
    editingProductId,
    setEditingProductId,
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
    setSavingProd,
    busyProductId,
    setBusyProductId,
    coverModalOpen,
    setCoverModalOpen,
    pendingCourseAction,
    setPendingCourseAction,
    courseFormRef,
    unsavedDialogRef,
    activeCommercialRules,
    defaultCommercialRule,
    selectedCommercialRule,
    currentCourseSnapshot,
    isCourseDirty,
    paymentMethodLabel,
    parseProductPriceCents,
    applyNewProductForm,
    applyEditProductForm,
    closeProductFormImmediately,
    executePendingCourseAction,
    openNewProductForm,
    openEditProductForm,
    requestCloseProductForm,
    persistProduct,
    handleSaveProduct,
    handleChangeProductStatus,
    handleDeleteProduct,
  };
}

export type CourseProductFormController = ReturnType<typeof useCourseProductForm>;
