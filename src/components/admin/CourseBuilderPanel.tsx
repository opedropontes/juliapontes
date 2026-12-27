"use client";

import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardList,
  FileText,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { EditorialTiptapEditor } from "@/components/admin/EditorialTiptapEditor";
import { TaxonomyInlinePicker } from "@/components/admin/TaxonomyInlinePicker";
import {
  AdminSearchableEntityPicker,
  handleIntegerKeyDown,
  ModuleSwitch,
  sanitizeIntegerInput,
  SegmentedControl,
  useAdminStudioFocus,
  useAdminToast,
  type AdminPickerItem,
} from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import type { AdminProductCourseSummary } from "@/domain/admin/types";
import type { AssessmentKind, AssessmentRecord } from "@/domain/assessments/types";
import type { AccessGate, EditorialBlock, FreeResourceType } from "@/domain/content/types";
import { richTextDocToPlainText, type RichTextDoc } from "@/domain/content/rich-doc";
import { parseYouTubeVideoInput } from "@/domain/media/media-embed";
import { CEFR_ORDER } from "@/domain/shared/soft-delete";
import type { CefrLevel, SupportMaterialRecord, TaxonomySnapshot } from "@/domain/taxonomy/types";
import { Link } from "@/i18n/navigation";
import type { HydratedModuleItem } from "@/infrastructure/lms/module-items.repository";

export interface CourseBuilderPanelProps {
  readonly product: AdminProductCourseSummary;
  readonly taxonomy: TaxonomySnapshot;
  readonly assessments: readonly AssessmentRecord[];
  readonly materials: readonly SupportMaterialRecord[];
  readonly onTaxonomyChange: (next: TaxonomySnapshot) => void;
  readonly onRefreshCourses: () => Promise<void>;
  readonly onClose: () => void;
}

type BuilderTab = "curriculum" | "settings" | "cohorts";
type EditorKind = "lesson" | "assessment" | "material" | null;
type MaterialFilterType = "ALL" | "PDF_GUIDE" | "VIDEO_LESSON" | "AUDIO" | "EXTERNAL_LINK";

function normalizeMaterialFilterType(type: FreeResourceType): Exclude<MaterialFilterType, "ALL"> {
  if (type === "VIDEO_LESSON" || type === "AUDIO" || type === "EXTERNAL_LINK") return type;
  return "PDF_GUIDE";
}

/**
 * Construtor Robusto de Cursos em Modo Estúdio Expandido:
 * - Oculta o cabeçalho da página e recolhe o rail lateral para ícones;
 * - Esquerda: árvore de Módulos colapsáveis em accordion nativo (`<details>`) e trilha mista;
 * - Direita: editor contextual (Aula com editor rico + vídeo + flag gratuita, buscador
 *   completo de Quiz/Lista do Banco de Perguntas e buscador completo de Materiais de Apoio).
 */
export function CourseBuilderPanel({
  product,
  taxonomy,
  assessments,
  materials,
  onTaxonomyChange,
  onRefreshCourses,
  onClose,
}: CourseBuilderPanelProps) {
  const t = useTranslations("adminStudio");
  const tCb = useTranslations("adminStudio.courseBuilder");
  const { setFocusMode } = useAdminStudioFocus();
  const { pushToast } = useAdminToast();

  const [tab, setTab] = useState<BuilderTab>("curriculum");
  const [itemsByModule, setItemsByModule] = useState<
    Readonly<Record<string, readonly HydratedModuleItem[]>>
  >({});
  const [selectedModuleId, setSelectedModuleId] = useState<string>(product.modules[0]?.id ?? "");
  const [editorKind, setEditorKind] = useState<EditorKind>(null);
  const [collapsedModuleIds, setCollapsedModuleIds] = useState<ReadonlySet<string>>(() => new Set());

  // Novo módulo
  const [newModPt, setNewModPt] = useState("");
  const [newModIt, setNewModIt] = useState("");
  const [creatingMod, setCreatingMod] = useState(false);

  // Nova aula com editor rico
  const [lessonLocale, setLessonLocale] = useState<"pt" | "it">("pt");
  const [lessonTitlePt, setLessonTitlePt] = useState("");
  const [lessonTitleIt, setLessonTitleIt] = useState("");
  const [lessonSumPt, setLessonSumPt] = useState("");
  const [lessonSumIt, setLessonSumIt] = useState("");
  const [lessonNotesPt, setLessonNotesPt] = useState("");
  const [lessonNotesIt, setLessonNotesIt] = useState("");
  const [lessonVideoId, setLessonVideoId] = useState("");
  const [lessonDuration, setLessonDuration] = useState("600");
  const [lessonFreePreview, setLessonFreePreview] = useState(false);
  const [lessonIndexTutor, setLessonIndexTutor] = useState(true);
  const [savingLesson, setSavingLesson] = useState(false);

  // Busca robusta para vincular Quiz/Lista ou Material
  const [attachingId, setAttachingId] = useState<string | null>(null);
  const [assessSearch, setAssessSearch] = useState("");
  const [assessKindFilter, setAssessKindFilter] = useState<"ALL" | AssessmentKind>("ALL");
  const [assessDiscFilter, setAssessDiscFilter] = useState("");
  const [assessCefrFilter, setAssessCefrFilter] = useState<"" | CefrLevel>("");

  const [matSearch, setMatSearch] = useState("");
  const [matTypeFilter, setMatTypeFilter] = useState<MaterialFilterType>("ALL");
  const [matDiscFilter, setMatDiscFilter] = useState("");
  const [matCefrFilter, setMatCefrFilter] = useState<"" | CefrLevel>("");

  // Metadados do curso (Disciplina, Categorias, Tags, Gratuito)
  const [courseDiscId, setCourseDiscId] = useState<string | null>(
    taxonomy.disciplines[0]?.id ?? null,
  );
  const [courseCatIds, setCourseCatIds] = useState<readonly string[]>([]);
  const [courseTagIds, setCourseTagIds] = useState<readonly string[]>([]);
  const [courseIsFree, setCourseIsFree] = useState(false);
  const [courseFreeGate, setCourseFreeGate] = useState<AccessGate>("PUBLIC");
  const [savingMeta, setSavingMeta] = useState(false);

  // Nova turma
  const [cohortName, setCohortName] = useState("");
  const [cohortSeats, setCohortSeats] = useState("10");
  const [cohortStart, setCohortStart] = useState("2027-02-01T19:00");
  const [cohortEnd, setCohortEnd] = useState("2027-04-30T20:30");
  const [cohortSchedulePt, setCohortSchedulePt] = useState("");
  const [savingCohort, setSavingCohort] = useState(false);

  const courseId = product.courseId;
  const allModulesExpanded =
    product.modules.length > 0 && product.modules.every((m) => !collapsedModuleIds.has(m.id));

  const selectedModule = product.modules.find((m) => m.id === selectedModuleId) ?? null;
  const selectedModuleItems = useMemo(
    () => (selectedModuleId ? (itemsByModule[selectedModuleId] ?? []) : []),
    [itemsByModule, selectedModuleId],
  );

  function toggleModuleExpanded(moduleId: string, open: boolean) {
    setCollapsedModuleIds((prev) => {
      const hasCollapsed = prev.has(moduleId);
      if (open && !hasCollapsed) return prev;
      if (!open && hasCollapsed) return prev;
      const next = new Set(prev);
      if (open) next.delete(moduleId);
      else next.add(moduleId);
      return next;
    });
  }

  function handleToggleAllModules() {
    if (allModulesExpanded) {
      setCollapsedModuleIds(new Set(product.modules.map((m) => m.id)));
    } else {
      setCollapsedModuleIds(new Set());
    }
  }

  useEffect(() => {
    setFocusMode(true);
    return () => setFocusMode(false);
  }, [setFocusMode]);

  useEffect(() => {
    if (!courseId) return;
    let active = true;
    const loadItems = async () => {
      const res = await fetch(`/api/admin/courses/${courseId}/items`, { cache: "no-store" });
      if (!active || !res.ok) return;
      const data = (await res.json()) as {
        itemsByModule?: Readonly<Record<string, readonly HydratedModuleItem[]>>;
      };
      if (data.itemsByModule) setItemsByModule(data.itemsByModule);
    };
    void loadItems();
    return () => {
      active = false;
    };
  }, [courseId]);

  const filteredAssessmentPickerItems = useMemo<readonly AdminPickerItem[]>(() => {
    const q = assessSearch.trim().toLowerCase();
    const linkedIds = new Set(
      selectedModuleItems
        .map((it) => it.assessmentId)
        .filter((id): id is string => Boolean(id)),
    );

    return assessments
      .filter((a) => {
        if (a.deletedAt) return false;
        if (assessKindFilter !== "ALL" && a.kind !== assessKindFilter) return false;
        if (assessDiscFilter && a.disciplineId !== assessDiscFilter) return false;
        if (assessCefrFilter && a.cefrLevel && a.cefrLevel !== assessCefrFilter) return false;
        if (q) {
          const hay = `${a.titlePt ?? ""} ${a.titleIt ?? ""} ${a.descriptionPt ?? ""} ${a.slug}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((a) => {
        const discName = taxonomy.disciplines.find((d) => d.id === a.disciplineId)?.namePt;
        const countLabel =
          a.selectionMode === "RANDOM_PER_ATTEMPT"
            ? `${a.randomRules.reduce((s, r) => s + r.questionCount, 0)} questões/tentativa`
            : `${a.items.length} questões`;
        return {
          id: a.id,
          title: a.titlePt ?? a.titleIt ?? a.slug,
          subtitle: a.descriptionPt ?? a.descriptionIt ?? null,
          alreadyLinked: linkedIds.has(a.id),
          badges: [
            {
              label: a.kind === "QUIZ" ? tCb("itemQuiz") : tCb("itemExerciseList"),
              tone: "accent",
            },
            ...(discName ? [{ label: discName, tone: "positive" as const }] : []),
            { label: a.cefrLevel ?? "A1–C2", tone: "neutral" },
            { label: countLabel, tone: "neutral" },
          ],
        };
      });
  }, [
    assessments,
    assessSearch,
    assessKindFilter,
    assessDiscFilter,
    assessCefrFilter,
    selectedModuleItems,
    taxonomy.disciplines,
    tCb,
  ]);

  const filteredMaterialPickerItems = useMemo<readonly AdminPickerItem[]>(() => {
    const q = matSearch.trim().toLowerCase();
    const linkedIds = new Set(
      selectedModuleItems
        .map((it) => it.materialId)
        .filter((id): id is string => Boolean(id)),
    );

    const typeLabel = (rt: FreeResourceType): string => {
      switch (rt) {
        case "VIDEO_LESSON":
          return t("materials.typeVideo");
        case "AUDIO":
          return t("materials.typeAudio");
        case "EXTERNAL_LINK":
          return t("materials.typeExternalLink");
        default:
          return t("materials.typeFile");
      }
    };

    return materials
      .filter((m) => {
        if (m.deletedAt) return false;
        if (matTypeFilter !== "ALL" && normalizeMaterialFilterType(m.resourceType) !== matTypeFilter) {
          return false;
        }
        if (matDiscFilter && m.disciplineId !== matDiscFilter) return false;
        if (matCefrFilter && !m.levelLabel.includes(matCefrFilter) && m.cefrLevel !== matCefrFilter) {
          return false;
        }
        if (q) {
          const hay = `${m.translations.pt?.title ?? ""} ${m.translations.it?.title ?? ""} ${m.translations.pt?.summary ?? ""} ${m.levelLabel}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((m) => {
        const discName = taxonomy.disciplines.find((d) => d.id === m.disciplineId)?.namePt;
        return {
          id: m.id,
          title: m.translations.pt?.title ?? m.translations.it?.title ?? m.id,
          subtitle: m.translations.pt?.summary ?? m.translations.it?.summary ?? null,
          alreadyLinked: linkedIds.has(m.id),
          badges: [
            { label: typeLabel(m.resourceType), tone: "accent" },
            ...(discName ? [{ label: discName, tone: "positive" as const }] : []),
            { label: m.levelLabel, tone: "neutral" },
          ],
        };
      });
  }, [
    materials,
    matSearch,
    matTypeFilter,
    matDiscFilter,
    matCefrFilter,
    selectedModuleItems,
    taxonomy.disciplines,
    t,
  ]);

  async function handleCreateModule(e: FormEvent) {
    e.preventDefault();
    if (!courseId || !newModPt.trim()) return;
    setCreatingMod(true);
    try {
      const res = await fetch(`/api/admin/courses/${courseId}/modules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titlePt: newModPt.trim(),
          titleIt: newModIt.trim() || newModPt.trim(),
          position: product.modules.length + 1,
        }),
      });
      if (res.ok) {
        setNewModPt("");
        setNewModIt("");
        await onRefreshCourses();
        pushToast({ tone: "success", title: t("savedSuccess") });
      } else {
        pushToast({ tone: "error", title: tCb("errorGeneric") });
      }
    } finally {
      setCreatingMod(false);
    }
  }

  async function handleCreateLesson(e: FormEvent) {
    e.preventDefault();
    if (!selectedModuleId || !courseId) return;
    const primaryTitle = lessonTitlePt.trim() || lessonTitleIt.trim();
    if (!primaryTitle) return;
    const parsedVid = lessonVideoId.trim() ? parseYouTubeVideoInput(lessonVideoId) : null;
    if (lessonVideoId.trim() && !parsedVid) {
      pushToast({ tone: "error", title: t("materials.videoUrlInvalid") });
      return;
    }
    setSavingLesson(true);
    try {
      const currentItems = itemsByModule[selectedModuleId] ?? [];
      const res = await fetch("/api/admin/courses/lessons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moduleId: selectedModuleId,
          position: currentItems.length + 1,
          videoProvider: parsedVid ? "YOUTUBE" : null,
          videoExternalId: parsedVid,
          durationSeconds: Number(lessonDuration) || 600,
          isFreePreview: lessonFreePreview,
          titlePt: lessonTitlePt.trim() || lessonTitleIt.trim(),
          titleIt: lessonTitleIt.trim() || lessonTitlePt.trim(),
          summaryPt: lessonSumPt.trim() || lessonSumIt.trim() || primaryTitle,
          summaryIt: lessonSumIt.trim() || lessonSumPt.trim() || primaryTitle,
          contentNotesPt: lessonNotesPt.trim() || lessonNotesIt.trim() || primaryTitle,
          contentNotesIt: lessonNotesIt.trim() || lessonNotesPt.trim() || primaryTitle,
          indexInTutor: lessonIndexTutor,
        }),
      });
      if (res.ok) {
        setLessonTitlePt("");
        setLessonTitleIt("");
        setLessonSumPt("");
        setLessonSumIt("");
        setLessonNotesPt("");
        setLessonNotesIt("");
        setLessonVideoId("");
        setEditorKind(null);
        await onRefreshCourses();
        const itemsRes = await fetch(`/api/admin/courses/${courseId}/items`, { cache: "no-store" });
        if (itemsRes.ok) {
          const data = (await itemsRes.json()) as {
            itemsByModule?: Readonly<Record<string, readonly HydratedModuleItem[]>>;
          };
          if (data.itemsByModule) setItemsByModule(data.itemsByModule);
        }
        pushToast({ tone: "success", title: t("savedSuccess") });
      } else {
        pushToast({ tone: "error", title: tCb("errorGeneric") });
      }
    } finally {
      setSavingLesson(false);
    }
  }

  async function handleAttachAssessmentById(assessmentId: string) {
    if (!courseId || !selectedModuleId) return;
    const found = assessments.find((a) => a.id === assessmentId);
    if (!found) return;
    setAttachingId(assessmentId);
    try {
      const res = await fetch(`/api/admin/courses/${courseId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "attach",
          moduleId: selectedModuleId,
          itemType: found.kind === "QUIZ" ? "QUIZ" : "EXERCISE_LIST",
          assessmentId: found.id,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          itemsByModule?: Readonly<Record<string, readonly HydratedModuleItem[]>>;
        };
        if (data.itemsByModule) setItemsByModule(data.itemsByModule);
        pushToast({ tone: "success", title: t("savedSuccess") });
      }
    } finally {
      setAttachingId(null);
    }
  }

  async function handleAttachMaterialById(materialId: string) {
    if (!courseId || !selectedModuleId) return;
    setAttachingId(materialId);
    try {
      const res = await fetch(`/api/admin/courses/${courseId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "attach",
          moduleId: selectedModuleId,
          itemType: "MATERIAL",
          materialId,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          itemsByModule?: Readonly<Record<string, readonly HydratedModuleItem[]>>;
        };
        if (data.itemsByModule) setItemsByModule(data.itemsByModule);
        pushToast({ tone: "success", title: t("savedSuccess") });
      }
    } finally {
      setAttachingId(null);
    }
  }

  async function handleReorder(moduleId: string, itemId: string, direction: "UP" | "DOWN") {
    if (!courseId) return;
    const res = await fetch(`/api/admin/courses/${courseId}/items`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ moduleId, itemId, direction }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        itemsByModule?: Readonly<Record<string, readonly HydratedModuleItem[]>>;
      };
      if (data.itemsByModule) setItemsByModule(data.itemsByModule);
    }
  }

  async function handleRemoveItem(itemId: string) {
    if (!courseId) return;
    const res = await fetch(`/api/admin/courses/${courseId}/items?itemId=${encodeURIComponent(itemId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      const data = (await res.json()) as {
        itemsByModule?: Readonly<Record<string, readonly HydratedModuleItem[]>>;
      };
      if (data.itemsByModule) setItemsByModule(data.itemsByModule);
      pushToast({ tone: "success", title: t("deletedSuccess") });
    }
  }

  async function handleSaveCourseMeta(e: FormEvent) {
    e.preventDefault();
    if (!courseId) return;
    setSavingMeta(true);
    try {
      const res = await fetch(`/api/admin/courses/${courseId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_course_meta",
          productId: product.id,
          disciplineId: courseDiscId,
          isFreeArea: courseIsFree,
          freeAccessGate: courseFreeGate,
          categoryIds: courseCatIds,
          tagIds: courseTagIds,
        }),
      });
      if (res.ok) {
        pushToast({ tone: "success", title: t("savedSuccess") });
      } else {
        pushToast({ tone: "error", title: tCb("errorGeneric") });
      }
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleCreateCohort(e: FormEvent) {
    e.preventDefault();
    if (!cohortName.trim()) return;
    setSavingCohort(true);
    try {
      const res = await fetch("/api/admin/cohorts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          name: cohortName.trim(),
          maxSeats: Number(cohortSeats) || 10,
          startsAt: new Date(cohortStart).toISOString(),
          endsAt: new Date(cohortEnd).toISOString(),
          meetingProvider: "ZOOM",
          scheduleDescriptionPt: cohortSchedulePt.trim() || cohortName.trim(),
          scheduleDescriptionIt: cohortSchedulePt.trim() || cohortName.trim(),
        }),
      });
      if (res.ok) {
        setCohortName("");
        setCohortSchedulePt("");
        await onRefreshCourses();
        pushToast({ tone: "success", title: t("savedSuccess") });
      }
    } finally {
      setSavingCohort(false);
    }
  }

  const badgeLabel = (itemType: HydratedModuleItem["itemType"]) => {
    switch (itemType) {
      case "LESSON":
        return tCb("itemLesson");
      case "QUIZ":
        return tCb("itemQuiz");
      case "EXERCISE_LIST":
        return tCb("itemExerciseList");
      case "MATERIAL":
        return tCb("itemMaterial");
    }
  };

  return (
    <div className="jp-bento-card flex min-h-[calc(100dvh-1.5rem)] flex-col overflow-hidden">
      {/* Topbar fixa do Construtor */}
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--admin-border)] bg-[var(--admin-surface)] px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={onClose} className="min-h-[38px]">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{tCb("backToCourses")}</span>
          </Button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-[var(--admin-text)] sm:text-base">
              {product.titlePt}
            </h1>
            <p className="text-[11px] text-[var(--admin-text-muted)]">
              {product.modules.length} {tCb("modulesWord")} · {product.cohorts.length} {tCb("cohortsWord")}
            </p>
          </div>
        </div>

        <SegmentedControl<BuilderTab>
          label={tCb("builderNavLabel")}
          value={tab}
          onChange={setTab}
          options={[
            { value: "curriculum", label: tCb("tabCurriculum") },
            { value: "settings", label: tCb("tabSettings") },
            { value: "cohorts", label: tCb("tabCohorts"), badge: product.cohorts.length },
          ]}
        />
      </header>

      {/* ABA CURRÍCULO: Árvore colapsável à esquerda + Editor contextual à direita */}
      {tab === "curriculum" ? (
        <div className="grid flex-1 grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] lg:divide-x lg:divide-[var(--admin-border)]">
          {/* Árvore de Módulos em Accordion (<details>) */}
          <aside className="flex flex-col gap-3.5 bg-[var(--admin-surface-muted)]/40 p-4">
            <form
              onSubmit={(e) => void handleCreateModule(e)}
              className="space-y-2 rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3"
            >
              <p className="text-xs font-semibold text-[var(--admin-text)]">{tCb("newModuleTitle")}</p>
              <input
                type="text"
                required
                placeholder={tCb("moduleNamePtPlaceholder")}
                value={newModPt}
                onChange={(e) => setNewModPt(e.target.value)}
                className="jp-input py-1.5 text-xs"
              />
              <input
                type="text"
                placeholder={tCb("moduleNameItPlaceholder")}
                value={newModIt}
                onChange={(e) => setNewModIt(e.target.value)}
                className="jp-input py-1.5 text-xs"
              />
              <Button type="submit" size="sm" disabled={creatingMod} className="min-h-[34px] w-full">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("addModuleCta")}</span>
              </Button>
            </form>

            {product.modules.length > 1 ? (
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--admin-text-muted)]">
                  {product.modules.length} {tCb("modulesWord")}
                </span>
                <button
                  type="button"
                  aria-expanded={allModulesExpanded}
                  title={allModulesExpanded ? tCb("collapseAllModules") : tCb("expandAllModules")}
                  onClick={handleToggleAllModules}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                >
                  {allModulesExpanded ? (
                    <>
                      <ChevronsDownUp className="h-3 w-3" aria-hidden="true" />
                      <span>{tCb("collapseAllModules")}</span>
                    </>
                  ) : (
                    <>
                      <ChevronsUpDown className="h-3 w-3" aria-hidden="true" />
                      <span>{tCb("expandAllModules")}</span>
                    </>
                  )}
                </button>
              </div>
            ) : null}

            <div aria-label={tCb("tabCurriculum")} className="space-y-2.5">
              {product.modules.map((mod, mIdx) => {
                const modItems = itemsByModule[mod.id] ?? [];
                const isOpen = !collapsedModuleIds.has(mod.id);
                const isSelectedMod = selectedModuleId === mod.id && editorKind !== null;

                return (
                  <details
                    key={mod.id}
                    open={isOpen}
                    onToggle={(e) => toggleModuleExpanded(mod.id, e.currentTarget.open)}
                    className={`group overflow-hidden rounded-[12px] border bg-[var(--admin-surface)] transition-colors ${
                      isSelectedMod
                        ? "border-[var(--admin-accent)]"
                        : "border-[var(--admin-border)]"
                    }`}
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 bg-[var(--admin-surface-muted)]/60 px-3 py-2.5 text-xs font-semibold text-[var(--admin-text)] hover:bg-[var(--admin-surface-muted)] [&::-webkit-details-marker]:hidden">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <ChevronDown
                          className="h-3.5 w-3.5 shrink-0 text-[var(--admin-text-muted)] transition-transform duration-150 -rotate-90 group-open:rotate-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          {mIdx + 1}. {mod.titlePt}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--admin-text-muted)] tabular-nums">
                        {modItems.length}
                      </span>
                    </summary>

                    <div className="border-t border-[var(--admin-border)]">
                      <div className="flex flex-wrap gap-1.5 border-b border-[var(--admin-border)]/70 bg-[var(--admin-surface-muted)]/25 px-3 py-2">
                        <button
                          type="button"
                          title={`${t("addLessonCta")} (${mod.titlePt})`}
                          onClick={() => {
                            setSelectedModuleId(mod.id);
                            setEditorKind("lesson");
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--admin-accent-soft)] hover:text-[var(--admin-accent)]"
                        >
                          <BookOpen className="h-3 w-3" aria-hidden="true" />
                          + {tCb("itemLesson")}
                        </button>
                        <button
                          type="button"
                          title={`${tCb("attachAssessmentTitle")} (${mod.titlePt})`}
                          onClick={() => {
                            setSelectedModuleId(mod.id);
                            setEditorKind("assessment");
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--admin-accent-soft)] hover:text-[var(--admin-accent)]"
                        >
                          <ClipboardList className="h-3 w-3" aria-hidden="true" />
                          + {tCb("itemQuiz")}
                        </button>
                        <button
                          type="button"
                          title={`${tCb("attachMaterialTitle")} (${mod.titlePt})`}
                          onClick={() => {
                            setSelectedModuleId(mod.id);
                            setEditorKind("material");
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--admin-accent-soft)] hover:text-[var(--admin-accent)]"
                        >
                          <FileText className="h-3 w-3" aria-hidden="true" />
                          + {tCb("itemMaterial")}
                        </button>
                      </div>

                      {modItems.length === 0 ? (
                        <p className="px-3 py-3 text-[11px] text-[var(--admin-text-muted)]">
                          {tCb("emptyModule")}
                        </p>
                      ) : (
                        <ul className="divide-y divide-[var(--admin-border)]/70">
                          {modItems.map((item) => (
                            <li
                              key={item.id}
                              className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="inline-block rounded bg-[var(--admin-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--admin-accent)]">
                                  {badgeLabel(item.itemType)}
                                </span>
                                <p className="mt-0.5 truncate font-medium text-[var(--admin-text)]">
                                  {item.titlePt}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-0.5">
                                <button
                                  type="button"
                                  title="Subir"
                                  aria-label="Subir"
                                  onClick={() => void handleReorder(mod.id, item.id, "UP")}
                                  className="cursor-pointer rounded p-1 hover:bg-[var(--admin-surface-muted)]"
                                >
                                  <ArrowUp className="h-3 w-3" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  title="Descer"
                                  aria-label="Descer"
                                  onClick={() => void handleReorder(mod.id, item.id, "DOWN")}
                                  className="cursor-pointer rounded p-1 hover:bg-[var(--admin-surface-muted)]"
                                >
                                  <ArrowDown className="h-3 w-3" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  title={`${t("deleteCta")}: ${item.titlePt}`}
                                  aria-label={t("deleteCta")}
                                  onClick={() => void handleRemoveItem(item.id)}
                                  className="cursor-pointer rounded p-1 text-[var(--admin-alert)] hover:bg-[var(--admin-alert-soft)]"
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </details>
                );
              })}
            </div>
          </aside>

          {/* Painel Contextual à Direita */}
          <div className="p-5 sm:p-6">
            {editorKind === "lesson" ? (
              <form onSubmit={(e) => void handleCreateLesson(e)} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-[var(--admin-text)]">
                      {t("addLessonCta")}
                    </h2>
                    {selectedModule ? (
                      <p className="text-xs text-[var(--admin-text-muted)]">
                        {selectedModule.titlePt}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setLessonLocale("pt")}
                      className={`min-h-[32px] cursor-pointer rounded-full border px-3 text-xs font-medium ${
                        lessonLocale === "pt"
                          ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                          : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)]"
                      }`}
                    >
                      {t("versionPtTab")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setLessonLocale("it")}
                      className={`min-h-[32px] cursor-pointer rounded-full border px-3 text-xs font-medium ${
                        lessonLocale === "it"
                          ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                          : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)]"
                      }`}
                    >
                      {t("versionItTab")}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder={`${t("titleLabel")} (${lessonLocale.toUpperCase()})`}
                    value={lessonLocale === "pt" ? lessonTitlePt : lessonTitleIt}
                    onChange={(e) =>
                      lessonLocale === "pt"
                        ? setLessonTitlePt(e.target.value)
                        : setLessonTitleIt(e.target.value)
                    }
                    className="jp-input text-sm"
                  />
                  <input
                    type="url"
                    aria-label={t("materials.videoUrlLabel")}
                    placeholder={t("materials.videoUrlPlaceholder")}
                    value={lessonVideoId}
                    onChange={(e) => setLessonVideoId(e.target.value)}
                    className="jp-input text-xs"
                  />
                </div>

                <input
                  type="text"
                  placeholder={`${t("excerptLabel")} (${lessonLocale.toUpperCase()})`}
                  value={lessonLocale === "pt" ? lessonSumPt : lessonSumIt}
                  onChange={(e) =>
                    lessonLocale === "pt"
                      ? setLessonSumPt(e.target.value)
                      : setLessonSumIt(e.target.value)
                  }
                  className="jp-input text-xs"
                />

                <EditorialTiptapEditor
                  key={`cb-lesson-${lessonLocale}`}
                  initialBlocks={[]}
                  minHeightClass="min-h-[260px]"
                  onChange={(_blocks: readonly EditorialBlock[], richDoc?: RichTextDoc) => {
                    const plain = richDoc ? richTextDocToPlainText(richDoc) : "";
                    if (lessonLocale === "pt") setLessonNotesPt(plain);
                    else setLessonNotesIt(plain);
                  }}
                />

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={lessonDuration}
                      onKeyDown={handleIntegerKeyDown}
                      onChange={(e) => setLessonDuration(sanitizeIntegerInput(e.target.value))}
                      className="jp-input w-[100px] py-1 text-xs tabular-nums"
                    />
                    <span>{tCb("durationSecondsLabel")}</span>
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={lessonFreePreview}
                      onChange={(e) => setLessonFreePreview(e.target.checked)}
                      className="accent-[var(--admin-accent)]"
                    />
                    <span>{t("freeAreaToggleLabel")}</span>
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={lessonIndexTutor}
                      onChange={(e) => setLessonIndexTutor(e.target.checked)}
                      className="accent-[var(--admin-accent)]"
                    />
                    <span>{t("indexInTutorLabel")}</span>
                  </label>
                </div>

                <div className="flex gap-2">
                  <Button type="submit" disabled={savingLesson} className="min-h-[40px]">
                    {savingLesson ? t("savingCta") : t("addLessonCta")}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setEditorKind(null)}>
                    {t("cancelCta")}
                  </Button>
                </div>
              </form>
            ) : editorKind === "assessment" ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-[var(--admin-text)]">
                      {tCb("attachAssessmentTitle")}
                    </h2>
                    {selectedModule ? (
                      <p className="text-xs text-[var(--admin-text-muted)]">
                        {selectedModule.titlePt}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href="/admin/exercicios"
                      className="inline-flex min-h-[36px] items-center rounded-[10px] border border-[var(--admin-border)] px-3 text-xs font-medium hover:bg-[var(--admin-surface-muted)]"
                    >
                      {tCb("manageExercisesLink")} ↗
                    </Link>
                    <Button type="button" variant="outline" size="sm" onClick={() => setEditorKind(null)}>
                      {t("cancelCta")}
                    </Button>
                  </div>
                </div>

                <AdminSearchableEntityPicker
                  searchValue={assessSearch}
                  onSearchChange={setAssessSearch}
                  searchPlaceholder={tCb("searchAssessmentsPlaceholder")}
                  clearSearchLabel={t("toolbar.clearSearch")}
                  resultsCountLabel={t("toolbar.resultsCount", {
                    count: filteredAssessmentPickerItems.length,
                  })}
                  selectLabel={tCb("attachToModuleCta")}
                  alreadyLinkedLabel={tCb("alreadyInModuleBadge")}
                  emptyLabel={tCb("emptyAssessmentsPicker")}
                  busyId={attachingId}
                  onSelect={(id) => void handleAttachAssessmentById(id)}
                  filters={
                    <>
                      <select
                        aria-label={t("exercises.kindLabel")}
                        title={t("exercises.kindLabel")}
                        value={assessKindFilter}
                        onChange={(e) => setAssessKindFilter(e.target.value as "ALL" | AssessmentKind)}
                        className="jp-input jp-toolbar-select py-1.5 text-xs"
                      >
                        <option value="ALL">{t("exercises.allTypes")}</option>
                        <option value="QUIZ">{tCb("itemQuiz")}</option>
                        <option value="EXERCISE_LIST">{tCb("itemExerciseList")}</option>
                      </select>
                      <select
                        aria-label={t("taxonomy.disciplineLabel")}
                        title={t("taxonomy.disciplineLabel")}
                        value={assessDiscFilter}
                        onChange={(e) => setAssessDiscFilter(e.target.value)}
                        className="jp-input jp-toolbar-select py-1.5 text-xs"
                      >
                        <option value="">{t("exercises.allDisciplines")}</option>
                        {taxonomy.disciplines.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.namePt}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={t("exercises.cefrLabel")}
                        title={t("exercises.cefrLabel")}
                        value={assessCefrFilter}
                        onChange={(e) => setAssessCefrFilter(e.target.value as "" | CefrLevel)}
                        className="jp-input jp-toolbar-select py-1.5 text-xs"
                      >
                        <option value="">{t("exercises.allLevels")}</option>
                        {CEFR_ORDER.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    </>
                  }
                  items={filteredAssessmentPickerItems}
                />
              </div>
            ) : editorKind === "material" ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-[var(--admin-text)]">
                      {tCb("attachMaterialTitle")}
                    </h2>
                    {selectedModule ? (
                      <p className="text-xs text-[var(--admin-text-muted)]">
                        {selectedModule.titlePt}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href="/admin/conteudo"
                      className="inline-flex min-h-[36px] items-center rounded-[10px] border border-[var(--admin-border)] px-3 text-xs font-medium hover:bg-[var(--admin-surface-muted)]"
                    >
                      {tCb("manageMaterialsLink")} ↗
                    </Link>
                    <Button type="button" variant="outline" size="sm" onClick={() => setEditorKind(null)}>
                      {t("cancelCta")}
                    </Button>
                  </div>
                </div>

                <AdminSearchableEntityPicker
                  searchValue={matSearch}
                  onSearchChange={setMatSearch}
                  searchPlaceholder={tCb("searchMaterialsPlaceholder")}
                  clearSearchLabel={t("toolbar.clearSearch")}
                  resultsCountLabel={t("toolbar.resultsCount", {
                    count: filteredMaterialPickerItems.length,
                  })}
                  selectLabel={tCb("attachToModuleCta")}
                  alreadyLinkedLabel={tCb("alreadyInModuleBadge")}
                  emptyLabel={tCb("emptyMaterialsPicker")}
                  busyId={attachingId}
                  onSelect={(id) => void handleAttachMaterialById(id)}
                  filters={
                    <>
                      <select
                        aria-label="Tipo"
                        title="Tipo"
                        value={matTypeFilter}
                        onChange={(e) => setMatTypeFilter(e.target.value as MaterialFilterType)}
                        className="jp-input jp-toolbar-select py-1.5 text-xs"
                      >
                        <option value="ALL">{t("exercises.allTypes")}</option>
                        <option value="PDF_GUIDE">{t("materials.typeFile")}</option>
                        <option value="VIDEO_LESSON">{t("materials.typeVideo")}</option>
                        <option value="AUDIO">{t("materials.typeAudio")}</option>
                        <option value="EXTERNAL_LINK">{t("materials.typeExternalLink")}</option>
                      </select>
                      <select
                        aria-label={t("taxonomy.disciplineLabel")}
                        title={t("taxonomy.disciplineLabel")}
                        value={matDiscFilter}
                        onChange={(e) => setMatDiscFilter(e.target.value)}
                        className="jp-input jp-toolbar-select py-1.5 text-xs"
                      >
                        <option value="">{t("exercises.allDisciplines")}</option>
                        {taxonomy.disciplines.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.namePt}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={t("exercises.cefrLabel")}
                        title={t("exercises.cefrLabel")}
                        value={matCefrFilter}
                        onChange={(e) => setMatCefrFilter(e.target.value as "" | CefrLevel)}
                        className="jp-input jp-toolbar-select py-1.5 text-xs"
                      >
                        <option value="">{t("exercises.allLevels")}</option>
                        {CEFR_ORDER.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    </>
                  }
                  items={filteredMaterialPickerItems}
                />
              </div>
            ) : (
              <div className="flex min-h-[280px] flex-col items-center justify-center rounded-[12px] border border-dashed border-[var(--admin-border)] p-8 text-center">
                <BookOpen className="mb-2 h-6 w-6 text-[var(--admin-text-muted)]" aria-hidden="true" />
                <p className="text-sm font-semibold text-[var(--admin-text)]">{tCb("emptySelectionTitle")}</p>
                <p className="mt-1 max-w-[42ch] text-xs text-[var(--admin-text-muted)]">
                  {tCb("emptySelectionBody")}
                </p>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* ABA CONFIGURAÇÕES & GRATUITO */}
      {tab === "settings" ? (
        <form onSubmit={(e) => void handleSaveCourseMeta(e)} className="max-w-[560px] space-y-5 p-6">
          <div className="space-y-2 rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/50 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[var(--admin-text)]">
                {t("freeAreaToggleLabel")}
              </span>
              <ModuleSwitch
                checked={courseIsFree}
                label={t("freeAreaToggleLabel")}
                onChange={setCourseIsFree}
              />
            </div>
            <p className="text-xs text-[var(--admin-text-muted)]">{t("freeAreaToggleHint")}</p>
            {courseIsFree ? (
              <select
                aria-label={t("freeAreaToggleLabel")}
                value={courseFreeGate}
                onChange={(e) => setCourseFreeGate(e.target.value as AccessGate)}
                className="jp-input text-xs"
              >
                <option value="PUBLIC">{t("accessGatePublic")}</option>
                <option value="FREE_ACCOUNT">{t("accessGateAccount")}</option>
              </select>
            ) : null}
          </div>

          <TaxonomyInlinePicker
            disciplines={taxonomy.disciplines}
            categories={taxonomy.categories}
            tags={taxonomy.tags}
            selectedDisciplineId={courseDiscId}
            selectedCategoryIds={courseCatIds}
            selectedTagIds={courseTagIds}
            onDisciplineChange={setCourseDiscId}
            onCategoryIdsChange={setCourseCatIds}
            onTagIdsChange={setCourseTagIds}
            onTagCreated={(tag) =>
              onTaxonomyChange({
                ...taxonomy,
                tags: taxonomy.tags.some((tg) => tg.id === tag.id)
                  ? taxonomy.tags
                  : [...taxonomy.tags, tag],
              })
            }
            onCategoryCreated={(cat) =>
              onTaxonomyChange({ ...taxonomy, categories: [...taxonomy.categories, cat] })
            }
          />

          <Button type="submit" disabled={savingMeta}>
            {savingMeta ? t("savingCta") : t("saveCta")}
          </Button>
        </form>
      ) : null}

      {/* ABA TURMAS AO VIVO */}
      {tab === "cohorts" ? (
        <div className="space-y-5 p-6">
          <form
            onSubmit={(e) => void handleCreateCohort(e)}
            className="grid grid-cols-1 gap-3 rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/45 p-4 md:grid-cols-3"
          >
            <input
              type="text"
              required
              placeholder={tCb("cohortNamePlaceholder")}
              value={cohortName}
              onChange={(e) => setCohortName(e.target.value)}
              className="jp-input text-xs"
            />
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={cohortSeats}
              onKeyDown={handleIntegerKeyDown}
              onChange={(e) => setCohortSeats(sanitizeIntegerInput(e.target.value))}
              className="jp-input text-xs tabular-nums"
            />
            <input
              type="text"
              placeholder={tCb("cohortSchedulePlaceholder")}
              value={cohortSchedulePt}
              onChange={(e) => setCohortSchedulePt(e.target.value)}
              className="jp-input text-xs"
            />
            <input
              type="datetime-local"
              value={cohortStart}
              onChange={(e) => setCohortStart(e.target.value)}
              className="jp-input text-xs"
            />
            <input
              type="datetime-local"
              value={cohortEnd}
              onChange={(e) => setCohortEnd(e.target.value)}
              className="jp-input text-xs"
            />
            <Button type="submit" disabled={savingCohort} size="sm" className="min-h-[38px]">
              {t("addCohortCta")}
            </Button>
          </form>

          <ul className="divide-y divide-[var(--admin-border)] rounded-[12px] border border-[var(--admin-border)]">
            {product.cohorts.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div className="inline-flex items-center gap-2">
                  <Users className="h-4 w-4 text-[var(--admin-accent)]" aria-hidden="true" />
                  <span className="font-medium">{c.name}</span>
                </div>
                <span className="text-xs text-[var(--admin-text-muted)] tabular-nums">
                  {c.enrolledCount} / {c.maxSeats}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
