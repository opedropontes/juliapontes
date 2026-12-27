"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CourseBuilderPanel } from "@/components/admin/CourseBuilderPanel";
import { MediaLibraryModal } from "@/components/admin/MediaLibraryModal";
import {
  AdminActionButton,
  AdminInlineFormPanel,
  AdminListToolbar,
  AdminPagination,
  AdminRestoreButton,
  AdminTitleEditButton,
  AdminTrashToggle,
  CefrMultiSelect,
  CommercialRuleSelectField,
  ConfirmInlineAction,
  resolveInitialCommercialRuleId,
  EmptyStateCard,
  handleBrlDecimalKeyDown,
  handleIntegerKeyDown,
  HelpTooltip,
  sanitizeBrlDecimalInput,
  sanitizeIntegerInput,
  SegmentedControl,
  useAdminToast,
} from "@/components/admin/ui";
import {
  AlertCircle,
  Archive,
  BookOpen,
  Check,
  CheckCircle2,
  EyeOff,
  FolderKanban,
  Image as ImageIcon,
  MessageSquare,
  Pause,
  Pencil,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import type {
  AdminCommentModerationItem,
  AdminCommercialRuleRecord,
  AdminProductCourseSummary,
  AdminSubmissionQueueItem,
} from "@/domain/admin/types";
import type { AdminEssayQueueItem, AssessmentRecord } from "@/domain/assessments/types";
import {
  formatBrlCents,
  formatCentsForBrlInput,
  parseBrlReaisToCents,
} from "@/domain/billing/pricing";
import type { PaymentMethod, ProductDiscipline, ProductType } from "@/domain/catalog/types";
import type { ContentStatus } from "@/domain/content/types";
import type { SupportedLocale, UserRole } from "@/domain/identity/types";
import { slugifyEditorialText } from "@/domain/media/media-security";
import {
  CEFR_ORDER,
  formatCourseCefrLevelsLabel,
  normalizeCefrLevels,
} from "@/domain/shared/soft-delete";
import type { CefrLevel, SupportMaterialRecord, TaxonomySnapshot } from "@/domain/taxonomy/types";
import { Link } from "@/i18n/navigation";

export interface AdminCoursesClientProps {
  readonly locale: SupportedLocale;
  readonly actorRole: UserRole;
  readonly initialProducts: readonly AdminProductCourseSummary[];
  readonly initialCommercialRules?: readonly AdminCommercialRuleRecord[];
  readonly initialSubmissions: readonly AdminSubmissionQueueItem[];
  readonly initialComments: readonly AdminCommentModerationItem[];
  readonly initialTaxonomy?: TaxonomySnapshot;
  readonly initialMaterials?: readonly SupportMaterialRecord[];
  readonly initialAssessments?: readonly AssessmentRecord[];
  readonly initialEssays?: readonly AdminEssayQueueItem[];
}

type CommentFilter = "ALL" | "FLAGGED" | "VISIBLE" | "HIDDEN";

type PendingCourseAction =
  | { readonly type: "new" }
  | { readonly type: "edit"; readonly product: AdminProductCourseSummary }
  | { readonly type: "close" };

const COURSE_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

export function AdminCoursesClient({
  locale,
  actorRole,
  initialProducts,
  initialCommercialRules = [],
  initialSubmissions,
  initialComments,
  initialTaxonomy = { disciplines: [], categories: [], tags: [] },
  initialMaterials = [],
  initialAssessments = [],
  initialEssays = [],
}: AdminCoursesClientProps) {
  const t = useTranslations();
  const { pushToast } = useAdminToast();
  const isAdmin = actorRole === "ADMIN";

  const [tab, setTab] = useState<"courses" | "submissions" | "comments">(
    isAdmin ? "courses" : "comments",
  );
  const [products, setProducts] = useState<readonly AdminProductCourseSummary[]>(initialProducts);
  const [showTrashCourses, setShowTrashCourses] = useState(false);
  const [loadingTrashCourses, setLoadingTrashCourses] = useState(false);
  const [submissions, setSubmissions] =
    useState<readonly AdminSubmissionQueueItem[]>(initialSubmissions);
  const [essays, setEssays] = useState<readonly AdminEssayQueueItem[]>(initialEssays);
  const [essayGradeMap, setEssayGradeMap] = useState<Record<string, string>>({});
  const [essayFeedbackMap, setEssayFeedbackMap] = useState<Record<string, string>>({});
  const [taxonomy, setTaxonomy] = useState<TaxonomySnapshot>(initialTaxonomy);
  const [comments, setComments] = useState<readonly AdminCommentModerationItem[]>(initialComments);
  const [commentFilter, setCommentFilter] = useState<CommentFilter>("ALL");

  // Search, filters & pagination
  const [courseSearch, setCourseSearch] = useState("");
  const [courseDiscFilter, setCourseDiscFilter] = useState<"" | ProductDiscipline>("");
  const [courseTypeFilter, setCourseTypeFilter] = useState<"" | ProductType>("");
  const [courseStatusFilter, setCourseStatusFilter] = useState<"" | ContentStatus>("");
  const [courseCefrFilter, setCourseCefrFilter] = useState<"" | CefrLevel>("");
  const [coursePage, setCoursePage] = useState(1);
  const [coursePageSize, setCoursePageSize] = useState(10);
  const [commentSearch, setCommentSearch] = useState("");
  const [commentPage, setCommentPage] = useState(1);
  const [commentPageSize, setCommentPageSize] = useState(10);

  // Create/Edit product form (collapsible + dirty guard)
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
  const [prodErrors, setProdErrors] = useState<{
    readonly title?: string;
    readonly subtitle?: string;
    readonly price?: string;
    readonly slugPt?: string;
    readonly slugIt?: string;
  }>({});
  const [prodTutor, setProdTutor] = useState(true);
  const [prodCert, setProdCert] = useState(true);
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

  // Contextual curriculum panel per course
  const [managingProductId, setManagingProductId] = useState<string | null>(null);
  const [modTitlePt, setModTitlePt] = useState("");
  const [modTitleIt, setModTitleIt] = useState("");
  const [lessonModuleId, setLessonModuleId] = useState("");
  const [lessonTitlePt, setLessonTitlePt] = useState("");
  const [lessonTitleIt, setLessonTitleIt] = useState("");
  const [lessonSummaryPt, setLessonSummaryPt] = useState("");
  const [lessonNotesPt, setLessonNotesPt] = useState("");
  const [lessonVideoId, setLessonVideoId] = useState("");
  const [lessonIndexInTutor, setLessonIndexInTutor] = useState(true);

  const [cohortName, setCohortName] = useState("");
  const [cohortMaxSeats, setCohortMaxSeats] = useState("12");
  const [cohortStartsAt, setCohortStartsAt] = useState("2027-02-01T22:00");
  const [cohortEndsAt, setCohortEndsAt] = useState("2027-04-30T23:30");
  const [cohortSchedulePt, setCohortSchedulePt] = useState("");
  const [cohortScheduleIt, setCohortScheduleIt] = useState("");

  // Grading & moderation state
  const [gradeMap, setGradeMap] = useState<Record<string, string>>({});
  const [feedbackMap, setFeedbackMap] = useState<Record<string, string>>({});
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});

  const pendingSubmissionsCount = submissions.filter((s) => s.status === "SUBMITTED").length;
  const flaggedCommentsCount = comments.filter((c) => c.status === "FLAGGED").length;

  const filteredComments = useMemo(() => {
    const q = commentSearch.trim().toLowerCase();
    return comments.filter((c) => {
      if (commentFilter !== "ALL" && c.status !== commentFilter) return false;
      if (q) {
        const hay = `${c.authorName} ${c.courseTitle} ${c.lessonTitle} ${c.body}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [comments, commentFilter, commentSearch]);

  const pagedComments = useMemo(() => {
    const safePage = Math.min(commentPage, Math.max(1, Math.ceil(filteredComments.length / commentPageSize)));
    return filteredComments.slice((safePage - 1) * commentPageSize, safePage * commentPageSize);
  }, [filteredComments, commentPage, commentPageSize]);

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

  const managingProduct = products.find((p) => p.id === managingProductId) ?? null;

  const translateKey = (key: string): string => {
    try {
      return t(key as never);
    } catch {
      return t("errors.generic");
    }
  };

  async function refreshCoursesList(includeDeleted = showTrashCourses) {
    const url = includeDeleted ? "/api/admin/courses?includeDeleted=1" : "/api/admin/courses";
    const listRes = await fetch(url, { cache: "no-store" });
    if (listRes.ok) {
      const listData = (await listRes.json()) as {
        readonly products?: readonly AdminProductCourseSummary[];
      };
      setProducts(listData.products ?? []);
    }
  }

  async function handleToggleCourseTrash() {
    const next = !showTrashCourses;
    setLoadingTrashCourses(true);
    try {
      if (next) {
        closeProductFormImmediately();
        setManagingProductId(null);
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
      if (managingProductId === productId) {
        setManagingProductId(null);
      }
      setProducts((prev) => prev.filter((p) => p.id !== productId));
      pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
    } finally {
      setBusyProductId(null);
    }
  }

  async function handleCreateModule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!managingProduct?.courseId || !modTitlePt.trim()) return;
    const res = await fetch(`/api/admin/courses/${managingProduct.courseId}/modules`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        titlePt: modTitlePt.trim(),
        titleIt: modTitleIt.trim() || modTitlePt.trim(),
        position: managingProduct.modules.length + 1,
      }),
    });
    if (!res.ok) {
      pushToast({ tone: "error", title: t("errors.generic") });
      return;
    }
    await refreshCoursesList();
    setModTitlePt("");
    setModTitleIt("");
    pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
  }

  async function handleCreateLesson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const activeModId = lessonModuleId || managingProduct?.modules[0]?.id || "";
    if (!activeModId || !lessonTitlePt.trim() || !lessonNotesPt.trim()) return;
    const res = await fetch("/api/admin/courses/lessons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        moduleId: activeModId,
        position: 1,
        videoProvider: lessonVideoId.trim() ? "YOUTUBE" : null,
        videoExternalId: lessonVideoId.trim() || null,
        durationSeconds: 600,
        isFreePreview: false,
        titlePt: lessonTitlePt.trim(),
        titleIt: lessonTitleIt.trim() || lessonTitlePt.trim(),
        summaryPt: lessonSummaryPt.trim() || lessonTitlePt.trim(),
        summaryIt: lessonSummaryPt.trim() || lessonTitlePt.trim(),
        contentNotesPt: lessonNotesPt.trim(),
        contentNotesIt: lessonNotesPt.trim(),
        indexInTutor: lessonIndexInTutor,
      }),
    });
    if (!res.ok) {
      pushToast({ tone: "error", title: t("errors.generic") });
      return;
    }
    await refreshCoursesList();
    setLessonTitlePt("");
    setLessonTitleIt("");
    setLessonSummaryPt("");
    setLessonNotesPt("");
    setLessonVideoId("");
    pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
  }

  async function handleCreateCohort(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!managingProduct || !cohortName.trim() || !cohortSchedulePt.trim()) return;
    const res = await fetch("/api/admin/cohorts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: managingProduct.id,
        name: cohortName.trim(),
        maxSeats: Number(cohortMaxSeats) || 12,
        startsAt: new Date(cohortStartsAt).toISOString(),
        endsAt: new Date(cohortEndsAt).toISOString(),
        meetingProvider: "ZOOM",
        scheduleDescriptionPt: cohortSchedulePt.trim(),
        scheduleDescriptionIt: cohortScheduleIt.trim() || cohortSchedulePt.trim(),
      }),
    });
    if (!res.ok) {
      pushToast({ tone: "error", title: t("errors.generic") });
      return;
    }
    await refreshCoursesList();
    setCohortName("");
    setCohortSchedulePt("");
    setCohortScheduleIt("");
    pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
  }

  async function handleGradeSubmission(
    submissionId: string,
    status: "GRADED" | "RESUBMISSION_REQUESTED",
  ) {
    const teacherFeedbackText = (feedbackMap[submissionId] ?? "").trim();
    if (teacherFeedbackText.length < 2) {
      pushToast({ tone: "error", title: t("adminStudio.submissionFeedbackLabel") });
      return;
    }

    const res = await fetch(`/api/lms/submissions/${submissionId}/grade`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        teacherFeedbackText,
        grade: (gradeMap[submissionId] ?? "").trim() || null,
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
    const listRes = await fetch(`/api/admin/submissions?locale=${locale}`, { cache: "no-store" });
    if (listRes.ok) {
      const listData = (await listRes.json()) as {
        readonly submissions?: readonly AdminSubmissionQueueItem[];
      };
      setSubmissions(listData.submissions ?? []);
    }
    pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
  }

  async function handleModerateComment(commentId: string, status: "VISIBLE" | "HIDDEN") {
    const replyBody = (replyMap[commentId] ?? "").trim();
    const res = await fetch(`/api/admin/comments/${commentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        ...(replyBody ? { replyBody } : {}),
      }),
    });
    if (!res.ok) {
      pushToast({ tone: "error", title: t("errors.generic") });
      return;
    }
    const listRes = await fetch(`/api/admin/comments?locale=${locale}`, { cache: "no-store" });
    if (listRes.ok) {
      const listData = (await listRes.json()) as {
        readonly comments?: readonly AdminCommentModerationItem[];
      };
      setComments(listData.comments ?? []);
    }
    setReplyMap((prev) => ({ ...prev, [commentId]: "" }));
    pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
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

  function submissionStatusLabel(status: string): string {
    switch (status) {
      case "SUBMITTED":
        return t("adminStudio.enums.submissionStatus.SUBMITTED");
      case "GRADED":
        return t("adminStudio.enums.submissionStatus.GRADED");
      case "RESUBMISSION_REQUESTED":
        return t("adminStudio.enums.submissionStatus.RESUBMISSION_REQUESTED");
      default:
        return status;
    }
  }

  const activeBuilderProduct =
    tab === "courses" && isAdmin && managingProductId
      ? products.find((p) => p.id === managingProductId && Boolean(p.courseId)) ?? null
      : null;

  async function handleGradeEssay(answerId: string) {
    const teacherFeedbackText = (essayFeedbackMap[answerId] ?? "").trim();
    if (teacherFeedbackText.length < 2) {
      pushToast({ tone: "error", title: t("adminStudio.submissionFeedbackLabel") });
      return;
    }
    const res = await fetch(`/api/admin/essays/${answerId}/grade`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grade: (essayGradeMap[answerId] ?? "").trim() || null,
        teacherFeedbackText,
      }),
    });
    if (!res.ok) {
      pushToast({ tone: "error", title: t("errors.generic") });
      return;
    }
    setEssays((prev) =>
      prev.map((item) =>
        item.id === answerId
          ? {
              ...item,
              status: "GRADED" as const,
              grade: (essayGradeMap[answerId] ?? "").trim() || null,
              teacherFeedbackText,
            }
          : item,
      ),
    );
    pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
  }

  if (activeBuilderProduct) {
    return (
      <CourseBuilderPanel
        product={activeBuilderProduct}
        taxonomy={taxonomy}
        assessments={initialAssessments}
        materials={initialMaterials}
        onTaxonomyChange={setTaxonomy}
        onRefreshCourses={refreshCoursesList}
        onClose={() => setManagingProductId(null)}
      />
    );
  }

  const pendingEssaysCount = essays.filter((e) => e.status === "PENDING_REVIEW").length;

  const tabOptions = isAdmin
    ? [
        {
          value: "courses" as const,
          label: t("adminStudio.tabProductsCourses"),
          badge: products.length,
        },
        {
          value: "submissions" as const,
          label: t("adminStudio.tabSubmissions"),
          badge: pendingSubmissionsCount + pendingEssaysCount,
        },
        {
          value: "comments" as const,
          label: t("adminStudio.tabComments"),
          badge: flaggedCommentsCount,
        },
      ]
    : [
        {
          value: "comments" as const,
          label: t("adminStudio.tabComments"),
          badge: flaggedCommentsCount,
        },
      ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label={t("adminStudio.coursesTitle")}
          value={tab}
          onChange={setTab}
          options={tabOptions}
        />
      </div>

      {/* CURSOS E TURMAS (List-First + Gerenciamento Contextual) */}
      {tab === "courses" && isAdmin ? (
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
                  aria-label="Formato"
                  title="Formato"
                  value={courseTypeFilter}
                  onChange={(e) => {
                    setCourseTypeFilter(e.target.value as "" | ProductType);
                    setCoursePage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                >
                  <option value="">{t("adminStudio.exercises.allTypes")}</option>
                  <option value="RECORDED_COURSE">Curso Gravado</option>
                  <option value="DIGITAL_MATERIAL">Material Digital</option>
                  <option value="LIVE_COHORT">Turma ao Vivo</option>
                  <option value="SUBSCRIPTION_PLAN">Assinatura</option>
                  <option value="PRIVATE_LESSON_PACK">Pacote 1-a-1</option>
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
              <fieldset className="space-y-4 rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <legend className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
                  {t("adminStudio.coursesLifecycle.sectionDetails")}
                </legend>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="prod-type" className="text-xs font-medium text-[var(--color-primary)]">
                      Formato
                    </label>
                    <select
                      id="prod-type"
                      value={prodType}
                      onChange={(e) => setProdType(e.target.value as ProductType)}
                      className="jp-input"
                    >
                      <option value="RECORDED_COURSE">Curso Gravado</option>
                      <option value="DIGITAL_MATERIAL">Material Digital</option>
                      <option value="LIVE_COHORT">Turma ao Vivo</option>
                      <option value="SUBSCRIPTION_PLAN">Assinatura</option>
                      <option value="PRIVATE_LESSON_PACK">Pacote 1-a-1</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="prod-disc" className="text-xs font-medium text-[var(--color-primary)]">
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
                    <label htmlFor="prod-status" className="text-xs font-medium text-[var(--color-primary)]">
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
                    <label htmlFor="prod-price" className="text-xs font-medium text-[var(--color-primary)]">
                      {t("adminStudio.priceBrlLabel")}
                    </label>
                    <div className="relative flex items-center">
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 text-xs font-semibold text-[var(--admin-text-muted)]"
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
                    <span id="prod-price-hint" className="text-[11px] text-[var(--admin-text-muted)]">
                      {t("adminStudio.priceBrlHint")}
                    </span>
                    {prodErrors.price ? (
                      <p id="prod-price-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {prodErrors.price}
                      </p>
                    ) : null}
                  </div>

                  {prodType === "PRIVATE_LESSON_PACK" ? (
                    <div className="flex flex-col gap-1">
                      <label htmlFor="prod-credits" className="text-xs font-medium text-[var(--color-primary)]">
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
                    <label htmlFor="prod-workload" className="text-xs font-medium text-[var(--color-primary)]">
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
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 px-3.5 py-2.5 text-xs">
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
                      href="/admin/comercial"
                      className="text-xs font-semibold text-[var(--admin-accent)] underline underline-offset-4 hover:opacity-80"
                    >
                      {t("adminStudio.commercialRules.manageRulesLink")} →
                    </Link>
                  </div>
                ) : null}
              </fieldset>

              {/* 02 · Título e descrição (PT / IT) */}
              <fieldset className="space-y-4 rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <legend className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
                  {t("adminStudio.coursesLifecycle.sectionBilingual")}
                </legend>

                <div role="tablist" aria-label={t("adminStudio.coursesLifecycle.sectionBilingual")} className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={prodLocale === "pt"}
                    onClick={() => setProdLocale("pt")}
                    className={`min-h-[34px] cursor-pointer rounded-full border px-3 text-xs font-semibold transition-colors ${
                      prodLocale === "pt"
                        ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                        : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                    }`}
                  >
                    {t("adminStudio.versionPtTab")} {prodTitlePt.trim() ? "✓" : ""}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={prodLocale === "it"}
                    onClick={() => setProdLocale("it")}
                    className={`min-h-[34px] cursor-pointer rounded-full border px-3 text-xs font-semibold transition-colors ${
                      prodLocale === "it"
                        ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                        : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                    }`}
                  >
                    {t("adminStudio.versionItTab")} {prodTitleIt.trim() ? "✓" : ""}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                  <div className="flex flex-col gap-1 md:col-span-7">
                    <label htmlFor="prod-title-input" className="text-xs font-medium text-[var(--color-primary)]">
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
                      <p id="prod-title-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {prodErrors.title}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1 md:col-span-5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="prod-slug-input" className="text-xs font-medium text-[var(--admin-text-muted)]">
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
                        className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[6px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-2 text-[11px] font-medium text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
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
                      className="jp-input text-xs"
                    />
                    {(prodLocale === "pt" ? prodErrors.slugPt : prodErrors.slugIt) ? (
                      <p role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {prodLocale === "pt" ? prodErrors.slugPt : prodErrors.slugIt}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1 md:col-span-12">
                    <label htmlFor="prod-subtitle-input" className="text-xs font-medium text-[var(--color-primary)]">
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
                      <p id="prod-subtitle-error" role="alert" className="text-xs font-medium text-[var(--admin-alert)]">
                        {prodErrors.subtitle}
                      </p>
                    ) : null}
                  </div>
                </div>
              </fieldset>

              {/* 03 · Capa e recursos inclusos */}
              <fieldset className="space-y-4 rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <legend className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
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
                        className="h-14 w-24 rounded-[8px] border border-[var(--admin-border)] object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-24 items-center justify-center rounded-[8px] border border-dashed border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/50 text-[var(--admin-text-muted)]">
                        <ImageIcon className="h-4 w-4" aria-hidden="true" />
                      </div>
                    )}
                    <div className="space-y-0.5">
                      <p className="text-xs font-medium text-[var(--admin-text)]">
                        {t("adminStudio.validation.fields.cover")}
                      </p>
                      <p className="text-[11px] text-[var(--admin-text-muted)]">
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
                  <label className="flex items-center gap-2 text-xs text-[var(--admin-text)]">
                    <input
                      type="checkbox"
                      checked={prodTutor}
                      onChange={(e) => setProdTutor(e.target.checked)}
                      className="h-4 w-4 accent-[var(--admin-accent)]"
                    />
                    <span>{t("adminStudio.includesTutorLabel")}</span>
                    <HelpTooltip
                      label={t("adminStudio.includesTutorLabel")}
                      content={t("adminStudio.tooltips.includesTutor")}
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs text-[var(--admin-text)]">
                    <input
                      type="checkbox"
                      checked={prodCert}
                      onChange={(e) => setProdCert(e.target.checked)}
                      className="h-4 w-4 accent-[var(--admin-accent)]"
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
                const isManaging = managingProductId === prod.id;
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
                        <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]">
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
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal ${statusBadgeClass}`}>
                            {statusBadgeLabel}
                          </span>
                        </p>
                        <h3 className="text-base font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
                          <AdminTitleEditButton
                            label={prod.titlePt}
                            editTooltipPrefix={t("adminStudio.editCta")}
                            disabled={isDeleted || isBusy}
                            onClick={() => openEditProductForm(prod)}
                          />
                        </h3>
                        <p className="text-xs text-[var(--color-secondary)] tabular-nums">
                          {prod.modules.length} módulos · {prod.cohorts.length} turmas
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
                            <AdminActionButton
                              icon={isManaging ? <X className="h-3.5 w-3.5" /> : <FolderKanban className="h-3.5 w-3.5" />}
                              label={
                                isManaging
                                  ? t("adminStudio.closeCurriculumCta")
                                  : t("adminStudio.manageCurriculumCta")
                              }
                              tooltip={
                                isManaging
                                  ? t("adminStudio.closeCurriculumCta")
                                  : `${t("adminStudio.manageCurriculumCta")}: ${prod.titlePt}`
                              }
                              variant={isManaging ? "primary" : "outline"}
                              disabled={isBusy}
                              onClick={() => {
                                if (isManaging) {
                                  setManagingProductId(null);
                                } else {
                                  setManagingProductId(prod.id);
                                  setLessonModuleId(prod.modules[0]?.id ?? "");
                                }
                              }}
                            />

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

                  {isManaging ? (
                    <div className="mt-5 flex flex-col gap-5 border-t border-[var(--color-hairline)] pt-5">
                      {prod.courseId ? (
                        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                          <form
                            onSubmit={(e) => void handleCreateModule(e)}
                            className="flex flex-col gap-3 rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 p-4"
                          >
                            <h4 className="text-sm font-semibold text-[var(--color-primary)]">
                              {t("adminStudio.addModuleCta")}
                            </h4>
                            <div className="flex flex-col gap-1">
                              <label htmlFor={`mod-pt-${prod.id}`} className="text-xs font-medium">
                                {t("adminStudio.titleLabel")} (PT)
                              </label>
                              <input
                                id={`mod-pt-${prod.id}`}
                                type="text"
                                required
                                value={modTitlePt}
                                onChange={(e) => setModTitlePt(e.target.value)}
                                className="jp-input"
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <label htmlFor={`mod-it-${prod.id}`} className="text-xs font-medium">
                                {t("adminStudio.titleLabel")} (IT)
                              </label>
                              <input
                                id={`mod-it-${prod.id}`}
                                type="text"
                                value={modTitleIt}
                                onChange={(e) => setModTitleIt(e.target.value)}
                                className="jp-input"
                              />
                            </div>
                            <Button type="submit" size="sm" className="min-h-[40px] w-fit">
                              {t("adminStudio.addModuleCta")}
                            </Button>
                          </form>

                          <form
                            onSubmit={(e) => void handleCreateLesson(e)}
                            className="flex flex-col gap-3 rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 p-4"
                          >
                            <h4 className="text-sm font-semibold text-[var(--color-primary)]">
                              {t("adminStudio.addLessonCta")}
                            </h4>
                            <div className="flex flex-col gap-1">
                              <label htmlFor={`les-mod-${prod.id}`} className="text-xs font-medium">
                                Módulo
                              </label>
                              <select
                                id={`les-mod-${prod.id}`}
                                value={lessonModuleId}
                                onChange={(e) => setLessonModuleId(e.target.value)}
                                className="jp-input"
                              >
                                {prod.modules.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.titlePt}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <div className="flex flex-col gap-1">
                                <label htmlFor={`les-pt-${prod.id}`} className="text-xs font-medium">
                                  {t("adminStudio.titleLabel")} (PT)
                                </label>
                                <input
                                  id={`les-pt-${prod.id}`}
                                  type="text"
                                  required
                                  value={lessonTitlePt}
                                  onChange={(e) => setLessonTitlePt(e.target.value)}
                                  className="jp-input"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label htmlFor={`les-it-${prod.id}`} className="text-xs font-medium">
                                  {t("adminStudio.titleLabel")} (IT)
                                </label>
                                <input
                                  id={`les-it-${prod.id}`}
                                  type="text"
                                  value={lessonTitleIt}
                                  onChange={(e) => setLessonTitleIt(e.target.value)}
                                  className="jp-input"
                                />
                              </div>
                            </div>
                            <div className="flex flex-col gap-1">
                              <label htmlFor={`les-sum-${prod.id}`} className="text-xs font-medium">
                                {t("adminStudio.excerptLabel")}
                              </label>
                              <input
                                id={`les-sum-${prod.id}`}
                                type="text"
                                value={lessonSummaryPt}
                                onChange={(e) => setLessonSummaryPt(e.target.value)}
                                className="jp-input"
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <label htmlFor={`les-vid-${prod.id}`} className="text-xs font-medium">
                                ID do vídeo YouTube (opcional)
                              </label>
                              <input
                                id={`les-vid-${prod.id}`}
                                type="text"
                                value={lessonVideoId}
                                onChange={(e) => setLessonVideoId(e.target.value)}
                                className="jp-input"
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <label htmlFor={`les-notes-${prod.id}`} className="text-xs font-medium">
                                Notas didáticas da aula
                              </label>
                              <textarea
                                id={`les-notes-${prod.id}`}
                                required
                                rows={3}
                                value={lessonNotesPt}
                                onChange={(e) => setLessonNotesPt(e.target.value)}
                                className="jp-input"
                              />
                            </div>
                            <label className="flex items-center gap-2 text-xs text-[var(--color-primary)]">
                              <input
                                type="checkbox"
                                checked={lessonIndexInTutor}
                                onChange={(e) => setLessonIndexInTutor(e.target.checked)}
                                className="h-4 w-4 accent-[var(--color-brand-primary)]"
                              />
                              {t("adminStudio.indexInTutorLabel")}
                            </label>
                            <Button type="submit" size="sm" className="min-h-[40px] w-fit">
                              {t("adminStudio.addLessonCta")}
                            </Button>
                          </form>
                        </div>
                      ) : null}

                      <form
                        onSubmit={(e) => void handleCreateCohort(e)}
                        className="grid grid-cols-1 gap-3 rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 p-4 md:grid-cols-3"
                      >
                        <h4 className="text-sm font-semibold text-[var(--color-primary)] md:col-span-3">
                          {t("adminStudio.addCohortCta")}
                        </h4>
                        <div className="flex flex-col gap-1">
                          <label htmlFor={`coh-name-${prod.id}`} className="text-xs font-medium">
                            Nome da turma
                          </label>
                          <input
                            id={`coh-name-${prod.id}`}
                            type="text"
                            required
                            placeholder="Ex.: Turma B1 Março"
                            value={cohortName}
                            onChange={(e) => setCohortName(e.target.value)}
                            className="jp-input"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor={`coh-seats-${prod.id}`} className="text-xs font-medium">
                            Limite de vagas
                          </label>
                          <input
                            id={`coh-seats-${prod.id}`}
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            required
                            value={cohortMaxSeats}
                            onKeyDown={handleIntegerKeyDown}
                            onChange={(e) => setCohortMaxSeats(sanitizeIntegerInput(e.target.value))}
                            className="jp-input tabular-nums"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor={`coh-start-${prod.id}`} className="text-xs font-medium">
                            Início da turma
                          </label>
                          <input
                            id={`coh-start-${prod.id}`}
                            type="datetime-local"
                            required
                            value={cohortStartsAt}
                            onChange={(e) => setCohortStartsAt(e.target.value)}
                            className="jp-input tabular-nums"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor={`coh-end-${prod.id}`} className="text-xs font-medium">
                            Término da turma
                          </label>
                          <input
                            id={`coh-end-${prod.id}`}
                            type="datetime-local"
                            required
                            value={cohortEndsAt}
                            onChange={(e) => setCohortEndsAt(e.target.value)}
                            className="jp-input tabular-nums"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor={`coh-sch-pt-${prod.id}`} className="text-xs font-medium">
                            Horários (PT)
                          </label>
                          <input
                            id={`coh-sch-pt-${prod.id}`}
                            type="text"
                            required
                            value={cohortSchedulePt}
                            onChange={(e) => setCohortSchedulePt(e.target.value)}
                            className="jp-input"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor={`coh-sch-it-${prod.id}`} className="text-xs font-medium">
                            Horários (IT)
                          </label>
                          <input
                            id={`coh-sch-it-${prod.id}`}
                            type="text"
                            value={cohortScheduleIt}
                            onChange={(e) => setCohortScheduleIt(e.target.value)}
                            className="jp-input"
                          />
                        </div>
                        <div className="md:col-span-3">
                          <Button type="submit" size="sm" className="min-h-[40px]">
                            {t("adminStudio.addCohortCta")}
                          </Button>
                        </div>
                      </form>
                    </div>
                  ) : null}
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
      ) : null}

      {/* FILA DE CORREÇÕES (Inbox style) */}
      {tab === "submissions" && isAdmin ? (
        <section className="jp-bento-card overflow-hidden">
          {submissions.length === 0 ? (
            <EmptyStateCard
              icon={<CheckCircle2 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("adminStudio.submissionsEmpty")}
              description={t("adminStudio.dashboard.attentionSubmissionsZero")}
            />
          ) : (
            <ul className="divide-y divide-[var(--color-hairline)]">
              {submissions.map((sub) => (
                <li key={sub.id} className="flex flex-col gap-4 p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--color-brand-secondary)]">
                        {sub.courseTitle}
                      </p>
                      <h3 className="text-base font-semibold text-[var(--color-primary)]">
                        {sub.studentName} · {sub.assignmentTitle}
                      </h3>
                      <p className="text-xs text-[var(--color-secondary)]">{sub.studentEmail}</p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        sub.status === "GRADED"
                          ? "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                          : sub.status === "RESUBMISSION_REQUESTED"
                            ? "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]"
                            : "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]"
                      }`}
                    >
                      {submissionStatusLabel(sub.status)}
                    </span>
                  </div>

                  {sub.submissionText ? (
                    <blockquote className="max-w-[70ch] border-l-2 border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 py-2 pl-4 pr-3 text-sm leading-relaxed text-[var(--admin-text)]">
                      {sub.submissionText}
                    </blockquote>
                  ) : null}

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-[180px_minmax(0,1fr)]">
                    <div className="flex flex-col gap-1">
                      <label htmlFor={`grade-${sub.id}`} className="text-xs font-medium text-[var(--color-secondary)]">
                        {t("adminStudio.submissionGradeLabel")}
                      </label>
                      <input
                        id={`grade-${sub.id}`}
                        type="text"
                        value={gradeMap[sub.id] ?? sub.grade ?? ""}
                        onChange={(e) => setGradeMap((p) => ({ ...p, [sub.id]: e.target.value }))}
                        className="jp-input"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor={`fb-${sub.id}`} className="text-xs font-medium text-[var(--color-secondary)]">
                        {t("adminStudio.submissionFeedbackLabel")}
                      </label>
                      <input
                        id={`fb-${sub.id}`}
                        type="text"
                        value={feedbackMap[sub.id] ?? sub.teacherFeedbackText ?? ""}
                        onChange={(e) => setFeedbackMap((p) => ({ ...p, [sub.id]: e.target.value }))}
                        className="jp-input"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      className="min-h-[44px]"
                      onClick={() => void handleGradeSubmission(sub.id, "GRADED")}
                    >
                      {t("adminStudio.submissionApproveCta")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-[44px]"
                      onClick={() => void handleGradeSubmission(sub.id, "RESUBMISSION_REQUESTED")}
                    >
                      {t("adminStudio.submissionResubmitCta")}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {essays.length > 0 ? (
            <div className="border-t border-[var(--admin-border)]">
              <div className="border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 px-5 py-3">
                <h3 className="text-sm font-semibold text-[var(--admin-text)]">
                  {t("adminStudio.essayQueue.title")} ({essays.length})
                </h3>
              </div>
              <ul className="divide-y divide-[var(--admin-border)]">
                {essays.map((item) => (
                  <li key={item.id} className="flex flex-col gap-3 p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--admin-positive)]">
                          {item.assessmentTitle}
                        </p>
                        <p className="text-sm font-semibold text-[var(--admin-text)]">
                          {item.studentName} · {item.questionPrompt}
                        </p>
                        <p className="text-xs text-[var(--admin-text-muted)]">{item.studentEmail}</p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          item.status === "GRADED"
                            ? "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                            : "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]"
                        }`}
                      >
                        {item.status === "GRADED"
                          ? t("adminStudio.enums.submissionStatus.GRADED")
                          : t("adminStudio.enums.submissionStatus.SUBMITTED")}
                      </span>
                    </div>

                    <blockquote className="max-w-[70ch] border-l-2 border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 py-2 pl-4 pr-3 text-sm leading-relaxed text-[var(--admin-text)]">
                      {item.answerText}
                    </blockquote>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-[180px_minmax(0,1fr)]">
                      <input
                        type="text"
                        placeholder={t("adminStudio.submissionGradeLabel")}
                        value={essayGradeMap[item.id] ?? item.grade ?? ""}
                        onChange={(e) =>
                          setEssayGradeMap((p) => ({ ...p, [item.id]: e.target.value }))
                        }
                        className="jp-input"
                      />
                      <input
                        type="text"
                        placeholder={t("adminStudio.submissionFeedbackLabel")}
                        value={essayFeedbackMap[item.id] ?? item.teacherFeedbackText ?? ""}
                        onChange={(e) =>
                          setEssayFeedbackMap((p) => ({ ...p, [item.id]: e.target.value }))
                        }
                        className="jp-input"
                      />
                    </div>

                    <div>
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-[40px]"
                        onClick={() => void handleGradeEssay(item.id)}
                      >
                        {t("adminStudio.submissionApproveCta")}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* MODERAÇÃO DE DÚVIDAS (Inbox style + filtro segmentado + paginação) */}
      {tab === "comments" ? (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={commentSearch}
            onSearchChange={(val) => {
              setCommentSearch(val);
              setCommentPage(1);
            }}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={filteredComments.length}
            filters={
              <SegmentedControl<CommentFilter>
                label={t("adminStudio.tabComments")}
                value={commentFilter}
                onChange={(next) => {
                  setCommentFilter(next);
                  setCommentPage(1);
                }}
                options={[
                  { value: "ALL", label: t("adminStudio.filterCommentsAll"), badge: comments.length },
                  {
                    value: "FLAGGED",
                    label: t("adminStudio.filterCommentsFlagged"),
                    badge: flaggedCommentsCount,
                  },
                  {
                    value: "VISIBLE",
                    label: t("adminStudio.filterCommentsVisible"),
                    badge: comments.filter((c) => c.status === "VISIBLE").length,
                  },
                  {
                    value: "HIDDEN",
                    label: t("adminStudio.filterCommentsHidden"),
                    badge: comments.filter((c) => c.status === "HIDDEN").length,
                  },
                ]}
              />
            }
          />

          {filteredComments.length === 0 ? (
            <EmptyStateCard
              icon={<MessageSquare className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("adminStudio.commentsEmpty")}
              description={t("adminStudio.dashboard.attentionCommentsZero")}
            />
          ) : (
            <>
              <ul className="divide-y divide-[var(--color-hairline)]">
                {pagedComments.map((item) => (
                  <li key={item.id} className="flex flex-col gap-4 p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--color-brand-secondary)]">
                          {item.courseTitle}
                        </p>
                        <h3 className="text-base font-semibold text-[var(--color-primary)]">
                          {item.authorName} · {item.lessonTitle}
                        </h3>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          item.status === "FLAGGED"
                            ? "bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]"
                            : item.status === "HIDDEN"
                              ? "bg-[var(--color-danger-bg)] text-[var(--color-danger-text)]"
                              : "bg-[var(--color-success-bg)] text-[var(--color-success-text)]"
                        }`}
                      >
                        {item.status === "FLAGGED"
                          ? t("adminStudio.commentStatusFlagged")
                          : item.status === "HIDDEN"
                            ? t("adminStudio.commentStatusHidden")
                            : t("adminStudio.commentStatusVisible")}
                      </span>
                    </div>

                    <blockquote className="max-w-[70ch] border-l-2 border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 py-2 pl-4 pr-3 text-sm leading-relaxed text-[var(--admin-text)]">
                      {item.body}
                    </blockquote>

                    <div className="flex flex-col gap-1">
                      <label htmlFor={`reply-${item.id}`} className="visually-hidden">
                        {t("adminStudio.replyPlaceholder")}
                      </label>
                      <input
                        id={`reply-${item.id}`}
                        type="text"
                        placeholder={t("adminStudio.replyPlaceholder")}
                        value={replyMap[item.id] ?? ""}
                        onChange={(e) => setReplyMap((p) => ({ ...p, [item.id]: e.target.value }))}
                        className="jp-input"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <AdminActionButton
                        icon={<Check className="h-3.5 w-3.5" />}
                        label={t("adminStudio.approveCommentCta")}
                        tooltip={t("adminStudio.approveCommentCta")}
                        variant="primary"
                        onClick={() => void handleModerateComment(item.id, "VISIBLE")}
                      />
                      <AdminActionButton
                        icon={<EyeOff className="h-3.5 w-3.5" />}
                        label={t("adminStudio.hideCommentCta")}
                        tooltip={t("adminStudio.hideCommentCta")}
                        onClick={() => void handleModerateComment(item.id, "HIDDEN")}
                      />
                    </div>
                  </li>
                ))}
              </ul>
              <AdminPagination
                totalItems={filteredComments.length}
                page={commentPage}
                pageSize={commentPageSize}
                onPageChange={setCommentPage}
                onPageSizeChange={setCommentPageSize}
              />
            </>
          )}
        </section>
      ) : null}

      {/* Modal de alterações não salvas ao trocar/fechar edição de Curso */}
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
                className="text-base font-semibold tracking-[-0.015em] text-[var(--admin-text)]"
              >
                {t("adminStudio.materials.unsavedTitle")}
              </h2>
              <p className="text-xs leading-relaxed text-[var(--admin-text-muted)]">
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

      {/* Modal da biblioteca de mídia fora de <form> para evitar erro de hidratação */}
      <MediaLibraryModal
        open={coverModalOpen}
        onClose={() => setCoverModalOpen(false)}
        onSelectAsset={(asset) => {
          setProdCoverImagePath(asset.publicUrl);
          setCoverModalOpen(false);
        }}
      />
    </div>
  );
}
