"use client";

import { useAdminToast, type AdminPickerItem } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardList,
  FileText,
  Plus,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { AdminProductCourseSummary } from "@/domain/admin/types";
import type { AssessmentKind, AssessmentRecord } from "@/domain/assessments/types";
import type { FreeResourceType } from "@/domain/content/types";
import { parseYouTubeVideoInput } from "@/domain/media/media-embed";
import type { CefrLevel, SupportMaterialRecord, TaxonomySnapshot } from "@/domain/taxonomy/types";
import type { HydratedModuleItem } from "@/infrastructure/lms/module-items.repository";
import {
  CourseBuilderContextPanel,
  type CourseBuilderContextPanelModel,
} from "./CourseBuilderContextPanel";
import type { EditorKind, MaterialFilterType } from "./types";

function normalizeMaterialFilterType(type: FreeResourceType): Exclude<MaterialFilterType, "ALL"> {
  if (type === "VIDEO_LESSON" || type === "AUDIO" || type === "EXTERNAL_LINK") return type;
  return "PDF_GUIDE";
}

export interface CourseBuilderCurriculumTabProps {
  readonly product: AdminProductCourseSummary;
  readonly taxonomy: TaxonomySnapshot;
  readonly assessments: readonly AssessmentRecord[];
  readonly materials: readonly SupportMaterialRecord[];
  readonly onRefreshCourses: () => Promise<void>;
}

/**
 * Aba "Currículo" do Construtor de Cursos (`/admin/cursos` → currículo): árvore de módulos em
 * accordion à esquerda (novo módulo, trilha de itens reordenável/removível) e editor contextual
 * à direita (aula com Tiptap/vídeo/flag gratuita, anexar avaliação ou material do banco).
 *
 * @param props Produto em edição, taxonomia (filtros CEFR), avaliações e materiais disponíveis e recarga do catálogo.
 * @returns Grid de duas colunas (árvore de módulos + painel contextual).
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <CourseBuilderCurriculumTab product={product} taxonomy={taxonomy} assessments={assessments}
 *   materials={materials} onRefreshCourses={onRefreshCourses} />
 */
export function CourseBuilderCurriculumTab({
  product,
  taxonomy,
  assessments,
  materials,
  onRefreshCourses,
}: CourseBuilderCurriculumTabProps) {
  const t = useTranslations("adminStudio");
  const tCb = useTranslations("adminStudio.courseBuilder");
  const { pushToast } = useAdminToast();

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
            ? t("exercises.randomQuestionsPerAttemptShort", {
                count: a.randomRules.reduce((s, r) => s + r.questionCount, 0),
              })
            : t("exercises.questionsCount", { count: a.items.length });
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
    t,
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


  const contextPanel: CourseBuilderContextPanelModel = {
    taxonomy,
    editorKind,
    setEditorKind,
    selectedModule,
    lessonLocale,
    setLessonLocale,
    lessonTitlePt,
    setLessonTitlePt,
    lessonTitleIt,
    setLessonTitleIt,
    lessonSumPt,
    setLessonSumPt,
    lessonSumIt,
    setLessonSumIt,
    setLessonNotesPt,
    setLessonNotesIt,
    lessonVideoId,
    setLessonVideoId,
    lessonDuration,
    setLessonDuration,
    lessonFreePreview,
    setLessonFreePreview,
    lessonIndexTutor,
    setLessonIndexTutor,
    savingLesson,
    handleCreateLesson,
    attachingId,
    assessSearch,
    setAssessSearch,
    assessKindFilter,
    setAssessKindFilter,
    assessDiscFilter,
    setAssessDiscFilter,
    assessCefrFilter,
    setAssessCefrFilter,
    filteredAssessmentPickerItems,
    handleAttachAssessmentById,
    matSearch,
    setMatSearch,
    matTypeFilter,
    setMatTypeFilter,
    matDiscFilter,
    setMatDiscFilter,
    matCefrFilter,
    setMatCefrFilter,
    filteredMaterialPickerItems,
    handleAttachMaterialById,
  };

  return (
    <div className="grid flex-1 grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] lg:divide-x lg:divide-[var(--admin-border)]">
          {/* Árvore de Módulos em Accordion (<details>) */}
          <aside className="flex flex-col gap-3.5 bg-[var(--admin-surface-muted)]/40 p-4">
            <form
              onSubmit={(e) => void handleCreateModule(e)}
              className="space-y-2 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3"
            >
              <p className="text-meta font-semibold text-[var(--admin-text)]">{tCb("newModuleTitle")}</p>
              <input
                type="text"
                required
                placeholder={tCb("moduleNamePtPlaceholder")}
                value={newModPt}
                onChange={(e) => setNewModPt(e.target.value)}
                className="jp-input py-1.5 text-meta"
              />
              <input
                type="text"
                placeholder={tCb("moduleNameItPlaceholder")}
                value={newModIt}
                onChange={(e) => setNewModIt(e.target.value)}
                className="jp-input py-1.5 text-meta"
              />
              <Button type="submit" size="sm" disabled={creatingMod} className="min-h-[34px] w-full">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("addModuleCta")}</span>
              </Button>
            </form>

            {product.modules.length > 1 ? (
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-meta font-semibold uppercase tracking-[0.06em] text-[var(--admin-text-muted)]">
                  {product.modules.length} {tCb("modulesWord")}
                </span>
                <button
                  type="button"
                  aria-expanded={allModulesExpanded}
                  title={allModulesExpanded ? tCb("collapseAllModules") : tCb("expandAllModules")}
                  onClick={handleToggleAllModules}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-pill border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2.5 py-1 text-meta font-medium text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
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
                    className={`group overflow-hidden rounded-card border bg-[var(--admin-surface)] transition-colors ${
                      isSelectedMod
                        ? "border-[var(--admin-accent)]"
                        : "border-[var(--admin-border)]"
                    }`}
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 bg-[var(--admin-surface-muted)]/60 px-3 py-2.5 text-meta font-semibold text-[var(--admin-text)] hover:bg-[var(--admin-surface-muted)] [&::-webkit-details-marker]:hidden">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <ChevronDown
                          className="h-3.5 w-3.5 shrink-0 text-[var(--admin-text-muted)] transition-transform duration-150 -rotate-90 group-open:rotate-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          {mIdx + 1}. {mod.titlePt}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-pill border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 py-0.5 text-meta font-medium text-[var(--admin-text-muted)] tabular-nums">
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
                          className="inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-pill border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2 py-0.5 text-meta font-medium hover:bg-[var(--admin-accent-soft)] hover:text-[var(--admin-accent)]"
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
                          className="inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-pill border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2 py-0.5 text-meta font-medium hover:bg-[var(--admin-accent-soft)] hover:text-[var(--admin-accent)]"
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
                          className="inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-pill border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2 py-0.5 text-meta font-medium hover:bg-[var(--admin-accent-soft)] hover:text-[var(--admin-accent)]"
                        >
                          <FileText className="h-3 w-3" aria-hidden="true" />
                          + {tCb("itemMaterial")}
                        </button>
                      </div>

                      {modItems.length === 0 ? (
                        <p className="px-3 py-3 text-meta text-[var(--admin-text-muted)]">
                          {tCb("emptyModule")}
                        </p>
                      ) : (
                        <ul className="divide-y divide-[var(--admin-border)]/70">
                          {modItems.map((item) => (
                            <li
                              key={item.id}
                              className="flex items-center justify-between gap-2 px-3 py-2 text-meta"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="inline-block rounded-pill bg-[var(--admin-accent-soft)] px-1.5 py-0.5 text-meta font-semibold text-[var(--admin-accent)]">
                                  {badgeLabel(item.itemType)}
                                </span>
                                <p className="mt-0.5 truncate font-medium text-[var(--admin-text)]">
                                  {item.titlePt}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-0.5">
                                <button
                                  type="button"
                                  title={t("moveUpCta")}
                                  aria-label={t("moveUpCta")}
                                  onClick={() => void handleReorder(mod.id, item.id, "UP")}
                                  className="cursor-pointer rounded-control p-1 hover:bg-[var(--admin-surface-muted)]"
                                >
                                  <ArrowUp className="h-3 w-3" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  title={t("moveDownCta")}
                                  aria-label={t("moveDownCta")}
                                  onClick={() => void handleReorder(mod.id, item.id, "DOWN")}
                                  className="cursor-pointer rounded-control p-1 hover:bg-[var(--admin-surface-muted)]"
                                >
                                  <ArrowDown className="h-3 w-3" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  title={`${t("deleteCta")}: ${item.titlePt}`}
                                  aria-label={t("deleteCta")}
                                  onClick={() => void handleRemoveItem(item.id)}
                                  className="cursor-pointer rounded-control p-1 text-[var(--admin-alert)] hover:bg-[var(--admin-alert-soft)]"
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
          <CourseBuilderContextPanel model={contextPanel} />
        </div>
  );
}
