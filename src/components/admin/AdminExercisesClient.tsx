"use client";

import {
  ArrowDown,
  ArrowUp,
  ClipboardList,
  ExternalLink,
  ImagePlus,
  Pencil,
  Plus,
  Shuffle,
  Sparkles,
  Trash2,
  Video,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, type FormEvent } from "react";
import { MediaLibraryModal } from "@/components/admin/MediaLibraryModal";
import { TaxonomyInlinePicker } from "@/components/admin/TaxonomyInlinePicker";
import {
  AdminActionButton,
  AdminActionLink,
  AdminInlineFormPanel,
  AdminListToolbar,
  AdminPagination,
  AdminRestoreButton,
  AdminSearchableEntityPicker,
  AdminTitleEditButton,
  AdminTrashToggle,
  ConfirmInlineAction,
  EmptyStateCard,
  handleIntegerKeyDown,
  ModuleSwitch,
  sanitizeIntegerInput,
  SegmentedControl,
  useAdminToast,
  type AdminPickerItem,
} from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import type { MediaAssetRecord } from "@/domain/admin/types";
import type {
  AssessmentKind,
  AssessmentRecord,
  AssessmentSelectionMode,
  BankQuestionType,
  QuestionBankItemRecord,
  QuestionMediaKind,
  QuestionOptionItem,
} from "@/domain/assessments/types";
import type { AccessGate, ContentStatus } from "@/domain/content/types";
import { parseYouTubeVideoInput } from "@/domain/media/media-embed";
import { slugifyEditorialText } from "@/domain/media/media-security";
import type { CefrLevel, QuestionDifficulty, TaxonomySnapshot } from "@/domain/taxonomy/types";

export interface AdminExercisesClientProps {
  readonly initialQuestions: readonly QuestionBankItemRecord[];
  readonly initialAssessments: readonly AssessmentRecord[];
  readonly initialTaxonomy: TaxonomySnapshot;
}

const CEFR_LEVELS: readonly CefrLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];
const DIFFICULTIES: readonly QuestionDifficulty[] = ["EASY", "MEDIUM", "HARD"];
const QUESTION_TYPES: readonly BankQuestionType[] = [
  "MULTIPLE_CHOICE",
  "TRUE_FALSE",
  "FILL_BLANK",
  "ESSAY",
];

interface DraftMedia {
  readonly mediaKind: QuestionMediaKind;
  readonly mediaAssetId: string | null;
  readonly publicUrl: string | null;
  readonly videoExternalId: string | null;
  readonly label: string;
}

interface DraftRule {
  readonly disciplineId: string | null;
  readonly cefrLevels: readonly CefrLevel[];
  readonly difficulties: readonly QuestionDifficulty[];
  readonly questionTypes: readonly BankQuestionType[];
  readonly categoryIds: readonly string[];
  readonly tagIds: readonly string[];
  readonly questionCount: number;
}

const DEFAULT_OPTIONS: readonly QuestionOptionItem[] = [
  { key: "A", labelPt: "", labelIt: "" },
  { key: "B", labelPt: "", labelIt: "" },
  { key: "C", labelPt: "", labelIt: "" },
  { key: "D", labelPt: "", labelIt: "" },
];

function optionKeyAt(index: number): string {
  return String.fromCharCode(65 + index);
}

/**
 * Estúdio de Exercícios (`/admin/exercicios`):
 * - Banco de Perguntas (4 tipos: Múltipla Escolha, Verdadeiro/Falso, Lacunas e Dissertativa),
 *   abas PT/IT (1 idioma obrigatório), CEFR, Dificuldade, Taxonomia e Mídia (Áudio/Imagem/Vídeo);
 * - Listas & Quizzes com 3 modos: Manual, Sorteio Automático Fixo (revisável) e Dinâmico por Tentativa.
 */
export function AdminExercisesClient({
  initialQuestions,
  initialAssessments,
  initialTaxonomy,
}: AdminExercisesClientProps) {
  const t = useTranslations("adminStudio");
  const tEx = useTranslations("adminStudio.exercises");
  const { pushToast } = useAdminToast();

  const [tab, setTab] = useState<"bank" | "lists">("bank");
  const [questions, setQuestions] = useState<readonly QuestionBankItemRecord[]>(initialQuestions);
  const [assessments, setAssessments] = useState<readonly AssessmentRecord[]>(initialAssessments);
  const [taxonomy, setTaxonomy] = useState<TaxonomySnapshot>(initialTaxonomy);

  // Filtros do Banco
  const [filterDisc, setFilterDisc] = useState("");
  const [filterCefr, setFilterCefr] = useState("");
  const [filterDiff, setFilterDiff] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterSearch, setFilterSearch] = useState("");

  // Form Pergunta
  const [qFormOpen, setQFormOpen] = useState(false);
  const [editingQId, setEditingQId] = useState<string | null>(null);
  const [qLocale, setQLocale] = useState<"pt" | "it">("pt");
  const [qDiscId, setQDiscId] = useState<string | null>(initialTaxonomy.disciplines[0]?.id ?? null);
  const [qType, setQType] = useState<BankQuestionType>("MULTIPLE_CHOICE");
  const [qCefr, setQCefr] = useState<CefrLevel>("A1");
  const [qDiff, setQDiff] = useState<QuestionDifficulty>("MEDIUM");
  const [qPromptPt, setQPromptPt] = useState("");
  const [qPromptIt, setQPromptIt] = useState("");
  const [qOptions, setQOptions] = useState<readonly QuestionOptionItem[]>(DEFAULT_OPTIONS);
  const [qCorrect, setQCorrect] = useState("A");
  const [qExplPt, setQExplPt] = useState("");
  const [qExplIt, setQExplIt] = useState("");
  const [qCatIds, setQCatIds] = useState<readonly string[]>([]);
  const [qTagIds, setQTagIds] = useState<readonly string[]>([]);
  const [qMedia, setQMedia] = useState<readonly DraftMedia[]>([]);
  const [qYoutubeId, setQYoutubeId] = useState("");
  const [savingQ, setSavingQ] = useState(false);
  const [mediaModalOpen, setMediaModalOpen] = useState(false);

  // Form Lista / Quiz
  const [aFormOpen, setAFormOpen] = useState(false);
  const [editingAId, setEditingAId] = useState<string | null>(null);
  const [aLocale, setALocale] = useState<"pt" | "it">("pt");
  const [aKind, setAKind] = useState<AssessmentKind>("EXERCISE_LIST");
  const [aMode, setAMode] = useState<AssessmentSelectionMode>("MANUAL");
  const [aDiscId, setADiscId] = useState<string | null>(initialTaxonomy.disciplines[0]?.id ?? null);
  const [aCefr, setACefr] = useState<CefrLevel | "">("A1");
  const [aTitlePt, setATitlePt] = useState("");
  const [aTitleIt, setATitleIt] = useState("");
  const [aDescPt, setADescPt] = useState("");
  const [aDescIt, setADescIt] = useState("");
  const [aSlug, setASlug] = useState("");
  const [aPassing, setAPassing] = useState("70");
  const [aIsFree, setAIsFree] = useState(false);
  const [aGate, setAGate] = useState<AccessGate>("PUBLIC");
  const [aStatus, setAStatus] = useState<ContentStatus>("PUBLISHED");
  const [aCatIds, setACatIds] = useState<readonly string[]>([]);
  const [aTagIds, setATagIds] = useState<readonly string[]>([]);
  const [aSelectedQIds, setASelectedQIds] = useState<readonly string[]>([]);
  const [aRules, setARules] = useState<readonly DraftRule[]>([
    {
      disciplineId: initialTaxonomy.disciplines[0]?.id ?? null,
      cefrLevels: ["A1"],
      difficulties: ["EASY"],
      questionTypes: [],
      categoryIds: [],
      tagIds: [],
      questionCount: 5,
    },
  ]);
  const [drawing, setDrawing] = useState(false);
  const [drawWarnings, setDrawWarnings] = useState<readonly string[]>([]);
  const [savingA, setSavingA] = useState(false);

  // Buscador robusto do Banco de Perguntas dentro da criação/edição de Lista/Quiz
  const [bankPickerOpen, setBankPickerOpen] = useState(true);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerDisc, setPickerDisc] = useState("");
  const [pickerCefr, setPickerCefr] = useState<"" | CefrLevel>("");
  const [pickerDiff, setPickerDiff] = useState<"" | QuestionDifficulty>("");
  const [pickerType, setPickerType] = useState<"" | BankQuestionType>("");
  const [pickerCat, setPickerCat] = useState("");

  // Pagination & Lists filters
  const [qPage, setQPage] = useState(1);
  const [qPageSize, setQPageSize] = useState(10);
  const [showTrashQuestions, setShowTrashQuestions] = useState(false);
  const [loadingTrashQuestions, setLoadingTrashQuestions] = useState(false);
  const [restoringQId, setRestoringQId] = useState<string | null>(null);
  const [aSearch, setASearch] = useState("");
  const [aKindFilter, setAKindFilter] = useState<"ALL" | AssessmentKind>("ALL");
  const [aPage, setAPage] = useState(1);
  const [aPageSize, setAPageSize] = useState(10);
  const [showTrashAssessments, setShowTrashAssessments] = useState(false);
  const [loadingTrashAssessments, setLoadingTrashAssessments] = useState(false);
  const [restoringAId, setRestoringAId] = useState<string | null>(null);

  const filteredQuestions = useMemo(() => {
    const term = filterSearch.trim().toLowerCase();
    return questions.filter((q) => {
      if (showTrashQuestions ? !q.deletedAt : Boolean(q.deletedAt)) return false;
      if (filterDisc && q.disciplineId !== filterDisc) return false;
      if (filterCefr && q.cefrLevel !== filterCefr) return false;
      if (filterDiff && q.difficulty !== filterDiff) return false;
      if (filterType && q.questionType !== filterType) return false;
      if (term) {
        const hay = `${q.promptPt ?? ""} ${q.promptIt ?? ""}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [questions, showTrashQuestions, filterDisc, filterCefr, filterDiff, filterType, filterSearch]);

  const pagedQuestions = useMemo(() => {
    const safePage = Math.min(qPage, Math.max(1, Math.ceil(filteredQuestions.length / qPageSize)));
    return filteredQuestions.slice((safePage - 1) * qPageSize, safePage * qPageSize);
  }, [filteredQuestions, qPage, qPageSize]);

  const filteredAssessments = useMemo(() => {
    const term = aSearch.trim().toLowerCase();
    return assessments.filter((a) => {
      if (showTrashAssessments ? !a.deletedAt : Boolean(a.deletedAt)) return false;
      if (aKindFilter !== "ALL" && a.kind !== aKindFilter) return false;
      if (term) {
        const hay = `${a.titlePt ?? ""} ${a.titleIt ?? ""} ${a.slug}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [assessments, showTrashAssessments, aSearch, aKindFilter]);

  const pagedAssessments = useMemo(() => {
    const safePage = Math.min(aPage, Math.max(1, Math.ceil(filteredAssessments.length / aPageSize)));
    return filteredAssessments.slice((safePage - 1) * aPageSize, safePage * aPageSize);
  }, [filteredAssessments, aPage, aPageSize]);

  const typeLabel = (qt: BankQuestionType) => tEx(`questionTypes.${qt}`);
  const diffLabel = (d: QuestionDifficulty) => tEx(`difficulties.${d}`);
  const modeLabel = (m: AssessmentSelectionMode) => tEx(`selectionModes.${m}`);

  function handleAddOption() {
    setQOptions((prev) => {
      if (prev.length >= 26) return prev;
      return [...prev, { key: optionKeyAt(prev.length), labelPt: "", labelIt: "" }];
    });
  }

  function handleRemoveOption(removeIdx: number) {
    setQOptions((prev) => {
      if (prev.length <= 2) return prev;
      const removedKey = prev[removeIdx]?.key;
      const next = prev
        .filter((_, idx) => idx !== removeIdx)
        .map((item, idx) => ({ ...item, key: optionKeyAt(idx) }));

      setQCorrect((curr) => {
        if (!removedKey || curr === removedKey) return next[0]?.key ?? "A";
        const oldIdx = prev.findIndex((o) => o.key === curr);
        if (oldIdx === -1) return next[0]?.key ?? "A";
        const shiftedIdx = oldIdx > removeIdx ? oldIdx - 1 : oldIdx;
        return optionKeyAt(shiftedIdx);
      });

      return next;
    });
  }

  function resetQuestionForm() {
    setEditingQId(null);
    setQLocale("pt");
    setQDiscId(taxonomy.disciplines[0]?.id ?? null);
    setQType("MULTIPLE_CHOICE");
    setQCefr("A1");
    setQDiff("MEDIUM");
    setQPromptPt("");
    setQPromptIt("");
    setQOptions(DEFAULT_OPTIONS);
    setQCorrect("A");
    setQExplPt("");
    setQExplIt("");
    setQCatIds([]);
    setQTagIds([]);
    setQMedia([]);
    setQYoutubeId("");
  }

  function openEditQuestion(q: QuestionBankItemRecord) {
    setEditingQId(q.id);
    setQLocale(q.promptPt ? "pt" : "it");
    setQDiscId(q.disciplineId);
    setQType(q.questionType);
    setQCefr(q.cefrLevel);
    setQDiff(q.difficulty);
    setQPromptPt(q.promptPt ?? "");
    setQPromptIt(q.promptIt ?? "");
    setQOptions(q.options.length > 0 ? q.options : DEFAULT_OPTIONS);
    setQCorrect(q.correctAnswer ?? (q.questionType === "TRUE_FALSE" ? "TRUE" : "A"));
    setQExplPt(q.explanationPt ?? "");
    setQExplIt(q.explanationIt ?? "");
    setQCatIds(q.categoryIds);
    setQTagIds(q.tagIds);
    setQMedia(
      q.media.map((m) => ({
        mediaKind: m.mediaKind,
        mediaAssetId: m.mediaAssetId,
        publicUrl: m.publicUrl,
        videoExternalId: m.videoExternalId,
        label: m.captionPt ?? m.videoExternalId ?? m.mediaKind,
      })),
    );
    setQYoutubeId("");
    setQFormOpen(true);
  }

  async function refreshQuestions(includeDeleted = showTrashQuestions) {
    const res = await fetch(
      includeDeleted ? "/api/admin/questions?includeDeleted=1" : "/api/admin/questions",
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { questions?: readonly QuestionBankItemRecord[] };
      setQuestions(data.questions ?? []);
    }
  }

  async function refreshAssessments(includeDeleted = showTrashAssessments) {
    const res = await fetch(
      includeDeleted ? "/api/admin/assessments?includeDeleted=1" : "/api/admin/assessments",
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { assessments?: readonly AssessmentRecord[] };
      setAssessments(data.assessments ?? []);
    }
  }

  async function handleToggleQuestionsTrash() {
    const next = !showTrashQuestions;
    setLoadingTrashQuestions(true);
    try {
      if (next) setQFormOpen(false);
      await refreshQuestions(next);
      setShowTrashQuestions(next);
      setQPage(1);
    } finally {
      setLoadingTrashQuestions(false);
    }
  }

  async function handleRestoreQuestion(id: string) {
    setRestoringQId(id);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "QUESTION", id }),
      });
      if (res.ok) {
        await refreshQuestions(showTrashQuestions);
        pushToast({ tone: "success", title: t("trash.restoredSuccess") });
      }
    } finally {
      setRestoringQId(null);
    }
  }

  async function handleToggleAssessmentsTrash() {
    const next = !showTrashAssessments;
    setLoadingTrashAssessments(true);
    try {
      if (next) setAFormOpen(false);
      await refreshAssessments(next);
      setShowTrashAssessments(next);
      setAPage(1);
    } finally {
      setLoadingTrashAssessments(false);
    }
  }

  async function handleRestoreAssessment(id: string) {
    setRestoringAId(id);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "ASSESSMENT", id }),
      });
      if (res.ok) {
        await refreshAssessments(showTrashAssessments);
        pushToast({ tone: "success", title: t("trash.restoredSuccess") });
      }
    } finally {
      setRestoringAId(null);
    }
  }

  async function handleSaveQuestion(e: FormEvent) {
    e.preventDefault();
    setSavingQ(true);
    try {
      const filteredOptions =
        qType === "MULTIPLE_CHOICE"
          ? qOptions.filter((o) => o.labelPt?.trim() || o.labelIt?.trim())
          : [];
      const payload = {
        ...(editingQId ? { id: editingQId } : {}),
        disciplineId: qDiscId,
        questionType: qType,
        cefrLevel: qCefr,
        difficulty: qDiff,
        promptPt: qPromptPt.trim() || null,
        promptIt: qPromptIt.trim() || null,
        options: filteredOptions,
        correctAnswer: qType === "ESSAY" ? (qCorrect.trim() || null) : qCorrect.trim(),
        explanationPt: qExplPt.trim() || null,
        explanationIt: qExplIt.trim() || null,
        isActive: true,
        categoryIds: qCatIds,
        tagIds: qTagIds,
        media: qMedia.map((m, idx) => ({
          mediaKind: m.mediaKind,
          mediaAssetId: m.mediaAssetId,
          videoProvider: m.videoExternalId ? "YOUTUBE" : null,
          videoExternalId: m.videoExternalId,
          captionPt: m.label,
          position: idx + 1,
        })),
      };

      const url = editingQId ? `/api/admin/questions/${editingQId}` : "/api/admin/questions";
      const res = await fetch(url, {
        method: editingQId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        pushToast({ tone: "error", title: tEx("saveQuestionError") });
        return;
      }
      await refreshQuestions();
      resetQuestionForm();
      setQFormOpen(false);
      pushToast({ tone: "success", title: t("savedSuccess") });
    } finally {
      setSavingQ(false);
    }
  }

  async function handleDeleteQuestion(id: string) {
    const res = await fetch(`/api/admin/questions/${id}`, { method: "DELETE" });
    if (res.ok) {
      setQuestions((prev) => prev.filter((q) => q.id !== id));
      pushToast({ tone: "success", title: t("deletedSuccess") });
    }
  }

  function resetAssessmentForm() {
    setEditingAId(null);
    setALocale("pt");
    setAKind("EXERCISE_LIST");
    setAMode("MANUAL");
    setADiscId(taxonomy.disciplines[0]?.id ?? null);
    setACefr("A1");
    setATitlePt("");
    setATitleIt("");
    setADescPt("");
    setADescIt("");
    setASlug("");
    setAPassing("70");
    setAIsFree(false);
    setAGate("PUBLIC");
    setAStatus("PUBLISHED");
    setACatIds([]);
    setATagIds([]);
    setASelectedQIds([]);
    setDrawWarnings([]);
    setBankPickerOpen(true);
    setPickerSearch("");
    setPickerDisc("");
    setPickerCefr("");
    setPickerDiff("");
    setPickerType("");
    setPickerCat("");
  }

  function openEditAssessment(a: AssessmentRecord) {
    setEditingAId(a.id);
    setALocale(a.titlePt ? "pt" : "it");
    setAKind(a.kind);
    setAMode(a.selectionMode);
    setADiscId(a.disciplineId);
    setACefr(a.cefrLevel ?? "");
    setATitlePt(a.titlePt ?? "");
    setATitleIt(a.titleIt ?? "");
    setADescPt(a.descriptionPt ?? "");
    setADescIt(a.descriptionIt ?? "");
    setASlug(a.slug);
    setAPassing(String(a.passingScorePct));
    setAIsFree(a.isFreeArea);
    setAGate(a.freeAccessGate);
    setAStatus(a.status);
    setACatIds(a.categoryIds);
    setATagIds(a.tagIds);
    setASelectedQIds(a.items.map((i) => i.questionId));
    setBankPickerOpen(a.items.length === 0);
    setPickerSearch("");
    setARules(
      a.randomRules.length > 0
        ? a.randomRules.map((r) => ({
            disciplineId: r.disciplineId,
            cefrLevels: r.cefrLevels,
            difficulties: r.difficulties,
            questionTypes: r.questionTypes,
            categoryIds: r.categoryIds,
            tagIds: r.tagIds,
            questionCount: r.questionCount,
          }))
        : [
            {
              disciplineId: a.disciplineId,
              cefrLevels: ["A1"],
              difficulties: ["EASY"],
              questionTypes: [],
              categoryIds: [],
              tagIds: [],
              questionCount: 5,
            },
          ],
    );
    setDrawWarnings([]);
    setAFormOpen(true);
  }

  async function handleDrawQuestions() {
    setDrawing(true);
    try {
      const res = await fetch("/api/admin/assessments/draw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules: aRules }),
      });
      const data = (await res.json()) as {
        questions?: readonly QuestionBankItemRecord[];
        warnings?: readonly string[];
      };
      if (res.ok && data.questions) {
        setASelectedQIds(data.questions.map((q) => q.id));
        setDrawWarnings(data.warnings ?? []);
        pushToast({
          tone: "info",
          title: tEx("drawSuccess", { count: data.questions.length }),
        });
      }
    } finally {
      setDrawing(false);
    }
  }

  async function handleSaveAssessment(e: FormEvent) {
    e.preventDefault();
    setSavingA(true);
    try {
      const baseTitle = aTitlePt.trim() || aTitleIt.trim();
      const payload = {
        ...(editingAId ? { id: editingAId } : {}),
        kind: aKind,
        selectionMode: aMode,
        disciplineId: aDiscId,
        cefrLevel: aCefr || null,
        slug: aSlug.trim() || slugifyEditorialText(baseTitle) || undefined,
        titlePt: aTitlePt.trim() || null,
        titleIt: aTitleIt.trim() || null,
        descriptionPt: aDescPt.trim() || null,
        descriptionIt: aDescIt.trim() || null,
        passingScorePct: Number(aPassing) || 70,
        showModelAnswerImmediately: true,
        isFreeArea: aIsFree,
        freeAccessGate: aGate,
        status: aStatus,
        categoryIds: aCatIds,
        tagIds: aTagIds,
        items:
          aMode === "RANDOM_PER_ATTEMPT"
            ? []
            : aSelectedQIds.map((qId, idx) => ({
                questionId: qId,
                position: idx + 1,
                points: 1,
              })),
        randomRules: aMode === "MANUAL" ? [] : aRules,
      };

      const url = editingAId
        ? `/api/admin/assessments/${editingAId}`
        : "/api/admin/assessments";
      const res = await fetch(url, {
        method: editingAId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        pushToast({ tone: "error", title: tEx("saveAssessmentError") });
        return;
      }
      const listRes = await fetch("/api/admin/assessments", { cache: "no-store" });
      if (listRes.ok) {
        const data = (await listRes.json()) as { assessments?: readonly AssessmentRecord[] };
        setAssessments(data.assessments ?? []);
      }
      resetAssessmentForm();
      setAFormOpen(false);
      pushToast({ tone: "success", title: t("savedSuccess") });
    } finally {
      setSavingA(false);
    }
  }

  async function handleDeleteAssessment(id: string) {
    const res = await fetch(`/api/admin/assessments/${id}`, { method: "DELETE" });
    if (res.ok) {
      setAssessments((prev) => prev.filter((a) => a.id !== id));
      pushToast({ tone: "success", title: t("deletedSuccess") });
    }
  }

  function moveQuestion(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= aSelectedQIds.length) return;
    const next = [...aSelectedQIds];
    const tmp = next[idx]!;
    next[idx] = next[target]!;
    next[target] = tmp;
    setASelectedQIds(next);
  }

  const questionById = useMemo(
    () => new Map(questions.map((q) => [q.id, q])),
    [questions],
  );

  const filteredBankPickerItems = useMemo<readonly AdminPickerItem[]>(() => {
    const qTerm = pickerSearch.trim().toLowerCase();
    return questions
      .filter((q) => {
        if (q.deletedAt) return false;
        if (pickerDisc && q.disciplineId !== pickerDisc) return false;
        if (pickerCefr && q.cefrLevel !== pickerCefr) return false;
        if (pickerDiff && q.difficulty !== pickerDiff) return false;
        if (pickerType && q.questionType !== pickerType) return false;
        if (pickerCat && !q.categoryIds.includes(pickerCat)) return false;
        if (qTerm) {
          const hay = `${q.promptPt ?? ""} ${q.promptIt ?? ""} ${q.explanationPt ?? ""} ${q.explanationIt ?? ""}`.toLowerCase();
          if (!hay.includes(qTerm)) return false;
        }
        return true;
      })
      .map((q) => {
        const discName = taxonomy.disciplines.find((d) => d.id === q.disciplineId)?.namePt;
        return {
          id: q.id,
          title: q.promptPt ?? q.promptIt ?? q.id,
          subtitle: q.explanationPt ?? q.explanationIt ?? null,
          alreadyLinked: aSelectedQIds.includes(q.id),
          badges: [
            { label: tEx(`questionTypes.${q.questionType}`), tone: "accent" },
            ...(discName ? [{ label: discName, tone: "positive" as const }] : []),
            { label: q.cefrLevel, tone: "neutral" },
            { label: tEx(`difficulties.${q.difficulty}`), tone: "neutral" },
            ...(q.media.length > 0
              ? [{ label: `${q.media.length} mídia(s)`, tone: "positive" as const }]
              : []),
          ],
        };
      });
  }, [
    questions,
    pickerSearch,
    pickerDisc,
    pickerCefr,
    pickerDiff,
    pickerType,
    pickerCat,
    aSelectedQIds,
    taxonomy.disciplines,
    tEx,
  ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label={tEx("title")}
          value={tab}
          onChange={setTab}
          options={[
            { value: "bank", label: tEx("tabBank"), badge: questions.length },
            { value: "lists", label: tEx("tabLists"), badge: assessments.length },
          ]}
        />
      </div>

      {/* BANCO DE PERGUNTAS */}
      {tab === "bank" ? (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={filterSearch}
            onSearchChange={(val) => {
              setFilterSearch(val);
              setQPage(1);
            }}
            searchPlaceholder={tEx("searchPlaceholder")}
            totalCount={filteredQuestions.length}
            filters={
              <>
                <select
                  value={filterDisc}
                  onChange={(e) => {
                    setFilterDisc(e.target.value);
                    setQPage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                  aria-label={t("taxonomy.disciplineLabel")}
                  title={t("taxonomy.disciplineLabel")}
                >
                  <option value="">{tEx("allDisciplines")}</option>
                  {taxonomy.disciplines.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.namePt}
                    </option>
                  ))}
                </select>
                <select
                  value={filterCefr}
                  onChange={(e) => {
                    setFilterCefr(e.target.value);
                    setQPage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                  aria-label={tEx("cefrLabel")}
                  title={tEx("cefrLabel")}
                >
                  <option value="">{tEx("allLevels")}</option>
                  {CEFR_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
                <select
                  value={filterDiff}
                  onChange={(e) => {
                    setFilterDiff(e.target.value);
                    setQPage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                  aria-label={tEx("difficultyLabel")}
                  title={tEx("difficultyLabel")}
                >
                  <option value="">{tEx("allDifficulties")}</option>
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {diffLabel(d)}
                    </option>
                  ))}
                </select>
                <select
                  value={filterType}
                  onChange={(e) => {
                    setFilterType(e.target.value);
                    setQPage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                  aria-label={tEx("questionTypeLabel")}
                  title={tEx("questionTypeLabel")}
                >
                  <option value="">{tEx("allTypes")}</option>
                  {QUESTION_TYPES.map((qt) => (
                    <option key={qt} value={qt}>
                      {typeLabel(qt)}
                    </option>
                  ))}
                </select>
              </>
            }
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <AdminTrashToggle
                  showingTrash={showTrashQuestions}
                  loading={loadingTrashQuestions}
                  onToggle={() => void handleToggleQuestionsTrash()}
                />
                {!showTrashQuestions && (!qFormOpen || editingQId) ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={tEx("newQuestionCta")}
                    tooltip={tEx("newQuestionCta")}
                    variant="primary"
                    onClick={() => {
                      resetQuestionForm();
                      setQFormOpen(true);
                    }}
                  />
                ) : null}
              </div>
            }
          />

          {qFormOpen ? (
            <AdminInlineFormPanel
              title={editingQId ? tEx("editQuestionTitle") : tEx("newQuestionCta")}
              onSubmit={(e) => void handleSaveQuestion(e)}
              onCancel={() => {
                setQFormOpen(false);
                resetQuestionForm();
              }}
              cancelLabel={t("cancelCta")}
              submitLabel={t("saveCta")}
              savingLabel={t("savingCta")}
              saving={savingQ}
            >
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setQLocale("pt")}
                    className={`min-h-[34px] cursor-pointer rounded-full border px-3 text-xs font-medium ${
                      qLocale === "pt"
                        ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                        : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)]"
                    }`}
                  >
                    {t("versionPtTab")} {qPromptPt.trim() ? "✓" : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => setQLocale("it")}
                    className={`min-h-[34px] cursor-pointer rounded-full border px-3 text-xs font-medium ${
                      qLocale === "it"
                        ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                        : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)]"
                    }`}
                  >
                    {t("versionItTab")} {qPromptIt.trim() ? "✓" : ""}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="q-type" className="text-xs font-medium">
                      {tEx("questionTypeLabel")}
                    </label>
                    <select
                      id="q-type"
                      value={qType}
                      onChange={(e) => {
                        const next = e.target.value as BankQuestionType;
                        setQType(next);
                        if (next === "TRUE_FALSE") setQCorrect("TRUE");
                        else if (next === "MULTIPLE_CHOICE") setQCorrect("A");
                        else setQCorrect("");
                      }}
                      className="jp-input text-xs"
                    >
                      {QUESTION_TYPES.map((qt) => (
                        <option key={qt} value={qt}>
                          {typeLabel(qt)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="q-cefr" className="text-xs font-medium">
                      {tEx("cefrLabel")}
                    </label>
                    <select
                      id="q-cefr"
                      value={qCefr}
                      onChange={(e) => setQCefr(e.target.value as CefrLevel)}
                      className="jp-input text-xs"
                    >
                      {CEFR_LEVELS.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="q-diff" className="text-xs font-medium">
                      {tEx("difficultyLabel")}
                    </label>
                    <select
                      id="q-diff"
                      value={qDiff}
                      onChange={(e) => setQDiff(e.target.value as QuestionDifficulty)}
                      className="jp-input text-xs"
                    >
                      {DIFFICULTIES.map((d) => (
                        <option key={d} value={d}>
                          {diffLabel(d)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="q-prompt" className="text-xs font-medium">
                    {tEx("promptLabel")} ({qLocale.toUpperCase()})
                  </label>
                  <textarea
                    id="q-prompt"
                    rows={3}
                    value={qLocale === "pt" ? qPromptPt : qPromptIt}
                    onChange={(e) =>
                      qLocale === "pt" ? setQPromptPt(e.target.value) : setQPromptIt(e.target.value)
                    }
                    className="jp-input text-sm"
                  />
                </div>

                {qType === "MULTIPLE_CHOICE" ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-medium">
                        {tEx("optionsLabel")} ({qOptions.length})
                      </p>
                      <AdminActionButton
                        icon={<Plus className="h-3.5 w-3.5" />}
                        label={tEx("addOptionCta")}
                        tooltip={tEx("addOptionCta")}
                        disabled={qOptions.length >= 26}
                        onClick={handleAddOption}
                        className="min-h-[32px] px-2.5 text-[11px]"
                      />
                    </div>
                    {qOptions.map((opt, idx) => (
                      <div key={opt.key} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="q-correct-mc"
                          checked={qCorrect === opt.key}
                          onChange={() => setQCorrect(opt.key)}
                          aria-label={`${opt.key}`}
                          title={`${tEx("markCorrectOptionTooltip")}: ${opt.key}`}
                          className="h-4 w-4 accent-[var(--admin-positive)]"
                        />
                        <span className="w-6 text-xs font-semibold">{opt.key}</span>
                        <input
                          type="text"
                          placeholder={`${tEx("optionPlaceholder")} ${opt.key}`}
                          value={qLocale === "pt" ? (opt.labelPt ?? "") : (opt.labelIt ?? "")}
                          onChange={(e) => {
                            const val = e.target.value;
                            setQOptions((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? qLocale === "pt"
                                    ? { ...item, labelPt: val }
                                    : { ...item, labelIt: val }
                                  : item,
                              ),
                            );
                          }}
                          className="jp-input flex-1 text-xs"
                        />
                        {qOptions.length > 2 ? (
                          <button
                            type="button"
                            title={`${tEx("removeOptionCta")} ${opt.key}`}
                            aria-label={`${tEx("removeOptionCta")} ${opt.key}`}
                            onClick={() => handleRemoveOption(idx)}
                            className="cursor-pointer rounded p-1.5 text-[var(--admin-alert)] hover:bg-[var(--admin-alert-soft)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : qType === "TRUE_FALSE" ? (
                  <div className="flex items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-xs font-medium">
                      <input
                        type="radio"
                        name="q-tf"
                        checked={qCorrect === "TRUE"}
                        onChange={() => setQCorrect("TRUE")}
                        className="accent-[var(--admin-accent)]"
                      />
                      {tEx("trueLabel")}
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-medium">
                      <input
                        type="radio"
                        name="q-tf"
                        checked={qCorrect === "FALSE"}
                        onChange={() => setQCorrect("FALSE")}
                        className="accent-[var(--admin-accent)]"
                      />
                      {tEx("falseLabel")}
                    </label>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1">
                    <label htmlFor="q-correct-text" className="text-xs font-medium">
                      {qType === "FILL_BLANK"
                        ? tEx("fillBlankAnswerLabel")
                        : tEx("essayModelAnswerLabel")}
                    </label>
                    <input
                      id="q-correct-text"
                      type="text"
                      value={qCorrect}
                      onChange={(e) => setQCorrect(e.target.value)}
                      className="jp-input text-xs"
                    />
                  </div>
                )}

                <div className="flex flex-col gap-1">
                  <label htmlFor="q-expl" className="text-xs font-medium">
                    {tEx("explanationLabel")} ({qLocale.toUpperCase()})
                  </label>
                  <textarea
                    id="q-expl"
                    rows={2}
                    value={qLocale === "pt" ? qExplPt : qExplIt}
                    onChange={(e) =>
                      qLocale === "pt" ? setQExplPt(e.target.value) : setQExplIt(e.target.value)
                    }
                    className="jp-input text-xs"
                  />
                </div>

                {/* Mídia vinculada */}
                <div className="space-y-2 rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold">{tEx("attachedMediaLabel")}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-[34px]"
                      onClick={() => setMediaModalOpen(true)}
                    >
                      <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tEx("attachMediaCta")}</span>
                    </Button>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="url"
                      aria-label={t("materials.videoUrlLabel")}
                      placeholder={t("materials.videoUrlPlaceholder")}
                      value={qYoutubeId}
                      onChange={(e) => setQYoutubeId(e.target.value)}
                      className="jp-input text-xs"
                    />
                    <AdminActionButton
                      icon={<Video className="h-3.5 w-3.5" />}
                      label={t("materials.typeVideo")}
                      tooltip={t("materials.videoUrlLabel")}
                      disabled={!qYoutubeId.trim()}
                      onClick={() => {
                        const vid = parseYouTubeVideoInput(qYoutubeId);
                        if (!vid) {
                          pushToast({ tone: "error", title: t("materials.videoUrlInvalid") });
                          return;
                        }
                        setQMedia((prev) => [
                          ...prev,
                          {
                            mediaKind: "VIDEO",
                            mediaAssetId: null,
                            publicUrl: null,
                            videoExternalId: vid,
                            label: `YouTube: https://youtu.be/${vid}`,
                          },
                        ]);
                        setQYoutubeId("");
                      }}
                    />
                  </div>

                  {qMedia.length > 0 ? (
                    <ul className="space-y-2">
                      {qMedia.map((m, idx) => (
                        <li
                          key={`${m.mediaAssetId ?? m.videoExternalId}-${idx}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-medium">{m.mediaKind} · {m.label}</p>
                            {m.mediaKind === "AUDIO" && m.publicUrl ? (
                              <audio controls preload="metadata" src={m.publicUrl} className="mt-1 h-8 w-full max-w-[320px]" />
                            ) : null}
                          </div>
                          <button
                            type="button"
                            onClick={() => setQMedia((prev) => prev.filter((_, i) => i !== idx))}
                            className="cursor-pointer rounded p-1 text-[var(--admin-alert)] hover:bg-[var(--admin-alert-soft)]"
                            aria-label={t("deleteCta")}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>

              <div className="space-y-4">
                <TaxonomyInlinePicker
                  disciplines={taxonomy.disciplines}
                  categories={taxonomy.categories}
                  tags={taxonomy.tags}
                  selectedDisciplineId={qDiscId}
                  selectedCategoryIds={qCatIds}
                  selectedTagIds={qTagIds}
                  onDisciplineChange={setQDiscId}
                  onCategoryIdsChange={setQCatIds}
                  onTagIdsChange={setQTagIds}
                  onTagCreated={(tag) =>
                    setTaxonomy((prev) => ({
                      ...prev,
                      tags: prev.tags.some((tg) => tg.id === tag.id) ? prev.tags : [...prev.tags, tag],
                    }))
                  }
                  onCategoryCreated={(cat) =>
                    setTaxonomy((prev) => ({ ...prev, categories: [...prev.categories, cat] }))
                  }
                />
              </div>
              </div>
            </AdminInlineFormPanel>
          ) : null}

          {filteredQuestions.length === 0 ? (
            <EmptyStateCard
              icon={<ClipboardList className="h-5 w-5" aria-hidden="true" />}
              title={tEx("emptyBank")}
              description={tEx("subtitle")}
            />
          ) : (
            <>
              <ul className="divide-y divide-[var(--admin-border)]">
                {pagedQuestions.map((q) => (
                  <li key={q.id} className="flex flex-col justify-between gap-3 p-5 md:flex-row md:items-center">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em]">
                        <span className="rounded-full bg-[var(--admin-accent-soft)] px-2 py-0.5 text-[var(--admin-accent)]">
                          {typeLabel(q.questionType)}
                        </span>
                        <span className="rounded-full border border-[var(--admin-border)] px-2 py-0.5 text-[var(--admin-text)]">
                          {q.cefrLevel}
                        </span>
                        <span className="rounded-full bg-[var(--admin-surface-muted)] px-2 py-0.5 text-[var(--admin-text-muted)]">
                          {diffLabel(q.difficulty)}
                        </span>
                        {q.media.length > 0 ? (
                          <span className="rounded-full bg-[var(--admin-positive-soft)] px-2 py-0.5 text-[var(--admin-positive)]">
                            {q.media.length} mídia(s)
                          </span>
                        ) : null}
                      </div>
                      <p className="text-sm font-semibold text-[var(--admin-text)]">
                        <AdminTitleEditButton
                          label={q.promptPt ?? q.promptIt ?? q.id}
                          editTooltipPrefix={t("editCta")}
                          disabled={Boolean(q.deletedAt)}
                          onClick={() => openEditQuestion(q)}
                        />
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] text-[var(--admin-text-muted)]">
                        <span className="font-medium">{t("materials.linkedInLabel")}</span>
                        {(q.linkedReferences ?? []).length === 0 ? (
                          <span>{tEx("linkedQuestionEmpty")}</span>
                        ) : (
                          (q.linkedReferences ?? []).map((ref) => (
                            <span
                              key={ref.id}
                              className="rounded-full border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-2.5 py-0.5 font-medium text-[var(--admin-text)]"
                            >
                              {ref.kind === "QUIZ" ? tEx("kindQuiz") : tEx("kindExerciseList")}:{" "}
                              {ref.title}
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {q.deletedAt ? (
                        <AdminRestoreButton
                          itemLabel={q.promptPt ?? q.promptIt ?? ""}
                          loading={restoringQId === q.id}
                          onRestore={() => void handleRestoreQuestion(q.id)}
                        />
                      ) : (
                        <>
                          <AdminActionButton
                            icon={<Pencil className="h-3.5 w-3.5" />}
                            label={t("editCta")}
                            tooltip={`${t("editCta")}: ${q.promptPt ?? q.promptIt ?? ""}`}
                            onClick={() => openEditQuestion(q)}
                          />
                          <ConfirmInlineAction
                            triggerLabel={t("deleteCta")}
                            confirmMessage={t("confirmDeleteTitle")}
                            confirmLabel={t("confirmDeleteCta")}
                            cancelLabel={t("cancelCta")}
                            onConfirm={() => handleDeleteQuestion(q.id)}
                          />
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <AdminPagination
                totalItems={filteredQuestions.length}
                page={qPage}
                pageSize={qPageSize}
                onPageChange={setQPage}
                onPageSizeChange={setQPageSize}
              />
            </>
          )}
        </section>
      ) : null}

      {/* LISTAS & QUIZZES */}
      {tab === "lists" ? (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={aSearch}
            onSearchChange={(val) => {
              setASearch(val);
              setAPage(1);
            }}
            searchPlaceholder={t("toolbar.searchPlaceholder")}
            totalCount={filteredAssessments.length}
            filters={
              <select
                aria-label={tEx("kindLabel")}
                title={tEx("kindLabel")}
                value={aKindFilter}
                onChange={(e) => {
                  setAKindFilter(e.target.value as "ALL" | AssessmentKind);
                  setAPage(1);
                }}
                className="jp-input jp-toolbar-select"
              >
                <option value="ALL">{tEx("allTypes")}</option>
                <option value="EXERCISE_LIST">{tEx("kindExerciseList")}</option>
                <option value="QUIZ">{tEx("kindQuiz")}</option>
              </select>
            }
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <AdminTrashToggle
                  showingTrash={showTrashAssessments}
                  loading={loadingTrashAssessments}
                  onToggle={() => void handleToggleAssessmentsTrash()}
                />
                {!showTrashAssessments && (!aFormOpen || editingAId) ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={tEx("newAssessmentCta")}
                    tooltip={tEx("newAssessmentCta")}
                    variant="primary"
                    onClick={() => {
                      resetAssessmentForm();
                      setAFormOpen(true);
                    }}
                  />
                ) : null}
              </div>
            }
          />

          {aFormOpen ? (
            <AdminInlineFormPanel
              title={editingAId ? tEx("editAssessmentTitle") : tEx("newAssessmentCta")}
              onSubmit={(e) => void handleSaveAssessment(e)}
              onCancel={() => {
                setAFormOpen(false);
                resetAssessmentForm();
              }}
              cancelLabel={t("cancelCta")}
              submitLabel={t("saveCta")}
              savingLabel={t("savingCta")}
              saving={savingA}
            >
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setALocale("pt")}
                    className={`min-h-[34px] cursor-pointer rounded-full border px-3 text-xs font-medium ${
                      aLocale === "pt"
                        ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                        : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)]"
                    }`}
                  >
                    {t("versionPtTab")} {aTitlePt.trim() ? "✓" : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => setALocale("it")}
                    className={`min-h-[34px] cursor-pointer rounded-full border px-3 text-xs font-medium ${
                      aLocale === "it"
                        ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                        : "border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)]"
                    }`}
                  >
                    {t("versionItTab")} {aTitleIt.trim() ? "✓" : ""}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="a-kind" className="text-xs font-medium">
                      {tEx("kindLabel")}
                    </label>
                    <select
                      id="a-kind"
                      value={aKind}
                      onChange={(e) => setAKind(e.target.value as AssessmentKind)}
                      className="jp-input text-xs"
                    >
                      <option value="EXERCISE_LIST">{tEx("kindExerciseList")}</option>
                      <option value="QUIZ">{tEx("kindQuiz")}</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="a-mode" className="text-xs font-medium">
                      {tEx("modeLabel")}
                    </label>
                    <select
                      id="a-mode"
                      value={aMode}
                      onChange={(e) => setAMode(e.target.value as AssessmentSelectionMode)}
                      className="jp-input text-xs"
                    >
                      <option value="MANUAL">{tEx("selectionModes.MANUAL")}</option>
                      <option value="RANDOM_FIXED">{tEx("selectionModes.RANDOM_FIXED")}</option>
                      <option value="RANDOM_PER_ATTEMPT">
                        {tEx("selectionModes.RANDOM_PER_ATTEMPT")}
                      </option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="a-cefr" className="text-xs font-medium">
                      {tEx("cefrLabel")}
                    </label>
                    <select
                      id="a-cefr"
                      value={aCefr}
                      onChange={(e) => setACefr(e.target.value as CefrLevel | "")}
                      className="jp-input text-xs"
                    >
                      <option value="">{tEx("allLevels")}</option>
                      {CEFR_LEVELS.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="a-title" className="text-xs font-medium">
                    {t("titleLabel")} ({aLocale.toUpperCase()})
                  </label>
                  <input
                    id="a-title"
                    type="text"
                    value={aLocale === "pt" ? aTitlePt : aTitleIt}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (aLocale === "pt") setATitlePt(val);
                      else setATitleIt(val);
                    }}
                    className="jp-input text-sm"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--admin-text-muted)]">
                  <span>/gratis/exercicios/</span>
                  <input
                    type="text"
                    value={aSlug}
                    onChange={(e) => setASlug(e.target.value)}
                    className="min-w-[160px] flex-1 rounded-[7px] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 py-1 text-xs text-[var(--admin-text)]"
                  />
                  <button
                    type="button"
                    onClick={() => setASlug(slugifyEditorialText(aTitlePt || aTitleIt))}
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[7px] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2.5 text-[11px]"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    <span>{t("generateSlugAutoCta")}</span>
                  </button>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="a-desc" className="text-xs font-medium">
                    {t("excerptLabel")} ({aLocale.toUpperCase()})
                  </label>
                  <textarea
                    id="a-desc"
                    rows={2}
                    value={aLocale === "pt" ? aDescPt : aDescIt}
                    onChange={(e) =>
                      aLocale === "pt" ? setADescPt(e.target.value) : setADescIt(e.target.value)
                    }
                    className="jp-input text-xs"
                  />
                </div>

                {/* Regras de sorteio (modos automático fixo e dinâmico) */}
                {aMode !== "MANUAL" ? (
                  <div className="space-y-3 rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold">{tEx("rulesTitle")}</p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setARules((prev) => [
                            ...prev,
                            {
                              disciplineId: aDiscId,
                              cefrLevels: ["A2"],
                              difficulties: ["MEDIUM"],
                              questionTypes: [],
                              categoryIds: [],
                              tagIds: [],
                              questionCount: 3,
                            },
                          ])
                        }
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tEx("addRuleCta")}</span>
                      </Button>
                    </div>

                    {aRules.map((rule, idx) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center gap-2 rounded-[8px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 p-2.5 text-xs"
                      >
                        <select
                          aria-label={tEx("cefrLabel")}
                          value={rule.cefrLevels[0] ?? ""}
                          onChange={(e) =>
                            setARules((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? {
                                      ...r,
                                      cefrLevels: e.target.value ? [e.target.value as CefrLevel] : [],
                                    }
                                  : r,
                              ),
                            )
                          }
                          className="jp-input w-auto py-1 text-xs"
                        >
                          <option value="">{tEx("allLevels")}</option>
                          {CEFR_LEVELS.map((l) => (
                            <option key={l} value={l}>
                              {l}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={tEx("difficultyLabel")}
                          value={rule.difficulties[0] ?? ""}
                          onChange={(e) =>
                            setARules((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? {
                                      ...r,
                                      difficulties: e.target.value
                                        ? [e.target.value as QuestionDifficulty]
                                        : [],
                                    }
                                  : r,
                              ),
                            )
                          }
                          className="jp-input w-auto py-1 text-xs"
                        >
                          <option value="">{tEx("allDifficulties")}</option>
                          {DIFFICULTIES.map((d) => (
                            <option key={d} value={d}>
                              {diffLabel(d)}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={tEx("questionTypeLabel")}
                          value={rule.questionTypes[0] ?? ""}
                          onChange={(e) =>
                            setARules((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? {
                                      ...r,
                                      questionTypes: e.target.value
                                        ? [e.target.value as BankQuestionType]
                                        : [],
                                    }
                                  : r,
                              ),
                            )
                          }
                          className="jp-input w-auto py-1 text-xs"
                        >
                          <option value="">{tEx("allTypes")}</option>
                          {QUESTION_TYPES.map((qt) => (
                            <option key={qt} value={qt}>
                              {typeLabel(qt)}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={String(rule.questionCount)}
                          onKeyDown={handleIntegerKeyDown}
                          onChange={(e) => {
                            const clean = sanitizeIntegerInput(e.target.value);
                            setARules((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, questionCount: Number.parseInt(clean, 10) || 1 }
                                  : r,
                              ),
                            );
                          }}
                          className="jp-input w-[72px] py-1 text-xs tabular-nums"
                        />
                        <span className="text-[var(--admin-text-muted)]">qtd</span>
                        {aRules.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => setARules((prev) => prev.filter((_, i) => i !== idx))}
                            className="ms-auto cursor-pointer p-1 text-[var(--admin-alert)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    ))}

                    {aMode === "RANDOM_FIXED" ? (
                      <div className="space-y-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={drawing}
                          onClick={() => void handleDrawQuestions()}
                        >
                          <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{tEx("drawNowCta")}</span>
                        </Button>
                        {drawWarnings.map((w, i) => (
                          <p key={i} className="text-xs text-[var(--color-warning-text)]">
                            {w}
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {/* Lista selecionada / revisável + Buscador robusto do Banco (MANUAL ou RANDOM_FIXED) */}
                {aMode !== "RANDOM_PER_ATTEMPT" ? (
                  <div className="space-y-3 rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold">
                        {tEx("selectedQuestionsTitle")} ({aSelectedQIds.length})
                      </p>
                      <AdminActionButton
                        icon={<Plus className="h-3.5 w-3.5" />}
                        label={
                          bankPickerOpen
                            ? tEx("hideBankSearchCta")
                            : tEx("openBankSearchCta")
                        }
                        tooltip={tEx("openBankSearchCta")}
                        variant={bankPickerOpen ? "outline" : "primary"}
                        onClick={() => setBankPickerOpen((prev) => !prev)}
                        className="min-h-[34px] px-3 text-xs"
                      />
                    </div>

                    {bankPickerOpen ? (
                      <AdminSearchableEntityPicker
                        searchValue={pickerSearch}
                        onSearchChange={setPickerSearch}
                        searchPlaceholder={tEx("searchBankPickerPlaceholder")}
                        clearSearchLabel={t("toolbar.clearSearch")}
                        resultsCountLabel={t("toolbar.resultsCount", {
                          count: filteredBankPickerItems.length,
                        })}
                        selectLabel={tEx("includeQuestionCta")}
                        alreadyLinkedLabel={tEx("alreadyInListBadge")}
                        emptyLabel={tEx("emptyBankPicker")}
                        onSelect={(qId) => {
                          if (!aSelectedQIds.includes(qId)) {
                            setASelectedQIds((prev) => [...prev, qId]);
                          }
                        }}
                        filters={
                          <>
                            <select
                              aria-label={t("taxonomy.disciplineLabel")}
                              title={t("taxonomy.disciplineLabel")}
                              value={pickerDisc}
                              onChange={(e) => setPickerDisc(e.target.value)}
                              className="jp-input jp-toolbar-select py-1.5 text-xs"
                            >
                              <option value="">{tEx("allDisciplines")}</option>
                              {taxonomy.disciplines.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.namePt}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label={tEx("cefrLabel")}
                              title={tEx("cefrLabel")}
                              value={pickerCefr}
                              onChange={(e) => setPickerCefr(e.target.value as "" | CefrLevel)}
                              className="jp-input jp-toolbar-select py-1.5 text-xs"
                            >
                              <option value="">{tEx("allLevels")}</option>
                              {CEFR_LEVELS.map((l) => (
                                <option key={l} value={l}>
                                  {l}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label={tEx("difficultyLabel")}
                              title={tEx("difficultyLabel")}
                              value={pickerDiff}
                              onChange={(e) =>
                                setPickerDiff(e.target.value as "" | QuestionDifficulty)
                              }
                              className="jp-input jp-toolbar-select py-1.5 text-xs"
                            >
                              <option value="">{tEx("allDifficulties")}</option>
                              {DIFFICULTIES.map((d) => (
                                <option key={d} value={d}>
                                  {diffLabel(d)}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label={tEx("questionTypeLabel")}
                              title={tEx("questionTypeLabel")}
                              value={pickerType}
                              onChange={(e) =>
                                setPickerType(e.target.value as "" | BankQuestionType)
                              }
                              className="jp-input jp-toolbar-select py-1.5 text-xs"
                            >
                              <option value="">{tEx("allTypes")}</option>
                              {QUESTION_TYPES.map((qt) => (
                                <option key={qt} value={qt}>
                                  {typeLabel(qt)}
                                </option>
                              ))}
                            </select>
                            {taxonomy.categories.length > 0 ? (
                              <select
                                aria-label={t("taxonomy.categoriesLabel")}
                                title={t("taxonomy.categoriesLabel")}
                                value={pickerCat}
                                onChange={(e) => setPickerCat(e.target.value)}
                                className="jp-input jp-toolbar-select py-1.5 text-xs"
                              >
                                <option value="">{t("taxonomy.categoriesLabel")}</option>
                                {taxonomy.categories.map((cat) => (
                                  <option key={cat.id} value={cat.id}>
                                    {cat.namePt}
                                  </option>
                                ))}
                              </select>
                            ) : null}
                          </>
                        }
                        items={filteredBankPickerItems}
                      />
                    ) : null}

                    <ul className="divide-y divide-[var(--admin-border)]/70">
                      {aSelectedQIds.map((qId, idx) => {
                        const q = questionById.get(qId);
                        if (!q) return null;
                        return (
                          <li key={qId} className="flex items-center justify-between gap-2 py-2 text-xs">
                            <span className="min-w-0 flex-1 truncate">
                              <strong>{idx + 1}.</strong> [{q.cefrLevel} · {typeLabel(q.questionType)}]{" "}
                              {q.promptPt ?? q.promptIt}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => moveQuestion(idx, -1)}
                                className="cursor-pointer rounded p-1 hover:bg-[var(--admin-surface-muted)]"
                                aria-label="Subir"
                              >
                                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveQuestion(idx, 1)}
                                className="cursor-pointer rounded p-1 hover:bg-[var(--admin-surface-muted)]"
                                aria-label="Descer"
                              >
                                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setASelectedQIds((prev) => prev.filter((id) => id !== qId))}
                                className="cursor-pointer rounded p-1 text-[var(--admin-alert)]"
                                aria-label={t("deleteCta")}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}
              </div>

              <div className="space-y-4">
                {aKind === "QUIZ" ? (
                  <div className="flex flex-col gap-1">
                    <label htmlFor="a-passing" className="text-xs font-medium">
                      {tEx("passingScoreLabel")}
                    </label>
                    <input
                      id="a-passing"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={aPassing}
                      onKeyDown={handleIntegerKeyDown}
                      onChange={(e) => setAPassing(sanitizeIntegerInput(e.target.value))}
                      className="jp-input text-xs tabular-nums"
                    />
                  </div>
                ) : null}

                <div className="space-y-2 rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium">{t("freeAreaToggleLabel")}</span>
                    <ModuleSwitch
                      checked={aIsFree}
                      label={t("freeAreaToggleLabel")}
                      onChange={setAIsFree}
                    />
                  </div>
                  {aIsFree ? (
                    <select
                      aria-label={t("freeAreaToggleLabel")}
                      value={aGate}
                      onChange={(e) => setAGate(e.target.value as AccessGate)}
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
                  selectedDisciplineId={aDiscId}
                  selectedCategoryIds={aCatIds}
                  selectedTagIds={aTagIds}
                  onDisciplineChange={setADiscId}
                  onCategoryIdsChange={setACatIds}
                  onTagIdsChange={setATagIds}
                  onTagCreated={(tag) =>
                    setTaxonomy((prev) => ({
                      ...prev,
                      tags: prev.tags.some((tg) => tg.id === tag.id) ? prev.tags : [...prev.tags, tag],
                    }))
                  }
                  onCategoryCreated={(cat) =>
                    setTaxonomy((prev) => ({ ...prev, categories: [...prev.categories, cat] }))
                  }
                />
              </div>
              </div>
            </AdminInlineFormPanel>
          ) : null}

          {filteredAssessments.length === 0 ? (
            <EmptyStateCard
              icon={<ClipboardList className="h-5 w-5" aria-hidden="true" />}
              title={tEx("emptyLists")}
              description={tEx("subtitle")}
            />
          ) : (
            <>
              <ul className="divide-y divide-[var(--admin-border)]">
                {pagedAssessments.map((a) => (
                  <li key={a.id} className="flex flex-col justify-between gap-3 p-5 md:flex-row md:items-center">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em]">
                        <span className="rounded-full bg-[var(--admin-accent-soft)] px-2 py-0.5 text-[var(--admin-accent)]">
                          {a.kind === "QUIZ" ? tEx("kindQuiz") : tEx("kindExerciseList")}
                        </span>
                        <span className="rounded-full bg-[var(--admin-surface-muted)] px-2 py-0.5 text-[var(--admin-text-muted)]">
                          {modeLabel(a.selectionMode)}
                        </span>
                        {a.isFreeArea ? (
                          <span className="rounded-full bg-[var(--admin-positive-soft)] px-2 py-0.5 text-[var(--admin-positive)]">
                            {t("freeAreaToggleLabel")}
                          </span>
                        ) : null}
                      </div>
                      <h3 className="text-base font-semibold text-[var(--admin-text)]">
                        <AdminTitleEditButton
                          label={a.titlePt ?? a.titleIt ?? a.slug}
                          editTooltipPrefix={t("editCta")}
                          disabled={Boolean(a.deletedAt)}
                          onClick={() => openEditAssessment(a)}
                        />
                      </h3>
                      <p className="text-xs text-[var(--admin-text-muted)] tabular-nums">
                        {a.selectionMode === "RANDOM_PER_ATTEMPT"
                          ? `${a.randomRules.reduce((s, r) => s + r.questionCount, 0)} questões sorteadas por tentativa`
                          : `${a.items.length} questões`}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] text-[var(--admin-text-muted)]">
                        <span className="font-medium">{t("materials.linkedInLabel")}</span>
                        {(a.linkedReferences ?? []).length === 0 ? (
                          <span>{t("materials.linkedEmpty")}</span>
                        ) : (
                          (a.linkedReferences ?? []).map((ref, refIdx) => (
                            <span
                              key={`${ref.id}-${refIdx}`}
                              className="rounded-full border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-2.5 py-0.5 font-medium text-[var(--admin-text)]"
                            >
                              {t("materials.linkedCoursePrefix")} {ref.title}
                              {ref.moduleTitle ? ` · ${ref.moduleTitle}` : ""}
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {a.deletedAt ? (
                        <AdminRestoreButton
                          itemLabel={a.titlePt ?? a.titleIt ?? ""}
                          loading={restoringAId === a.id}
                          onRestore={() => void handleRestoreAssessment(a.id)}
                        />
                      ) : (
                        <>
                          {a.isFreeArea ? (
                            <AdminActionLink
                              href={`/pt/gratis/exercicios/${a.slug}`}
                              external
                              icon={<ExternalLink className="h-3.5 w-3.5" />}
                              label={t("viewPublicCta")}
                              tooltip={`${t("viewPublicCta")}: ${a.titlePt ?? a.titleIt ?? ""}`}
                            />
                          ) : null}
                          <AdminActionButton
                            icon={<Pencil className="h-3.5 w-3.5" />}
                            label={t("editCta")}
                            tooltip={`${t("editCta")}: ${a.titlePt ?? a.titleIt ?? ""}`}
                            onClick={() => openEditAssessment(a)}
                          />
                          <ConfirmInlineAction
                            triggerLabel={t("deleteCta")}
                            confirmMessage={t("confirmDeleteTitle")}
                            confirmLabel={t("confirmDeleteCta")}
                            cancelLabel={t("cancelCta")}
                            onConfirm={() => handleDeleteAssessment(a.id)}
                          />
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <AdminPagination
                totalItems={filteredAssessments.length}
                page={aPage}
                pageSize={aPageSize}
                onPageChange={setAPage}
                onPageSizeChange={setAPageSize}
              />
            </>
          )}
        </section>
      ) : null}

      {/* Modal fora de qualquer <form> */}
      <MediaLibraryModal
        open={mediaModalOpen}
        onClose={() => setMediaModalOpen(false)}
        onSelectAsset={(asset: MediaAssetRecord) => {
          const mediaKind: QuestionMediaKind =
            asset.kind === "AUDIO_CLIP"
              ? "AUDIO"
              : asset.kind === "VIDEO_CLIP"
                ? "VIDEO"
                : "IMAGE";
          setQMedia((prev) => [
            ...prev,
            {
              mediaKind,
              mediaAssetId: asset.id.startsWith("local-") ? null : asset.id,
              publicUrl: asset.publicUrl,
              videoExternalId: null,
              label: asset.altPt,
            },
          ]);
        }}
      />
    </div>
  );
}
