"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { CourseBuilderPanel } from "@/components/admin/CourseBuilderPanel";
import { SegmentedControl } from "@/components/admin/ui";
import type {
  AdminCommentModerationItem,
  AdminCommercialRuleRecord,
  AdminLibraryLessonRecord,
  AdminPagedResult,
  AdminProductCourseSummary,
  AdminSubmissionQueueItem,
} from "@/domain/admin/types";
import type { AdminEssayQueueItem, AssessmentRecord } from "@/domain/assessments/types";
import type { SupportedLocale, UserRole } from "@/domain/identity/types";
import type { SupportMaterialRecord, TaxonomySnapshot } from "@/domain/taxonomy/types";
import { CoursesCatalogPanel } from "./courses/CoursesCatalogPanel";
import { CoursesCommentsPanel } from "./courses/CoursesCommentsPanel";
import { CoursesLessonsPanel } from "./courses/CoursesLessonsPanel";
import { CoursesSubmissionsPanel } from "./courses/CoursesSubmissionsPanel";

const EMPTY_LESSONS_PAGE: AdminPagedResult<AdminLibraryLessonRecord> = {
  items: [],
  total: 0,
  page: 1,
  pageSize: 10,
};

export interface AdminCoursesClientProps {
  readonly locale: SupportedLocale;
  readonly actorRole: UserRole;
  readonly initialProducts: readonly AdminProductCourseSummary[];
  readonly initialCommercialRules?: readonly AdminCommercialRuleRecord[];
  readonly initialSubmissions: readonly AdminSubmissionQueueItem[];
  readonly initialComments: readonly AdminCommentModerationItem[];
  readonly initialLessons?: AdminPagedResult<AdminLibraryLessonRecord>;
  readonly initialTaxonomy?: TaxonomySnapshot;
  readonly initialMaterials?: readonly SupportMaterialRecord[];
  readonly initialAssessments?: readonly AssessmentRecord[];
  readonly initialEssays?: readonly AdminEssayQueueItem[];
}

/**
 * Painel de Cursos (`/admin/cursos`): orquestrador das abas "Cursos e Turmas", "Aulas"
 * (biblioteca reutilizável entre cursos), "Fila de Correções" e "Moderação de Dúvidas" (DT-07).
 *
 * Mantém no nível superior os dados que alimentam os badges das abas, a listagem de produtos
 * compartilhada com o `CourseBuilderPanel` (currículo completo) e o estado de taxonomia por ele
 * editado; cada aba é renderizada pelo seu painel em `src/components/admin/courses/`.
 *
 * @param props Dados iniciais carregados pelo Server Component.
 * @returns `CourseBuilderPanel` quando há currículo aberto; caso contrário, seletor de abas + painel ativo.
 * @throws Nunca lança.
 * @example
 * <AdminCoursesClient locale={locale} actorRole={role} initialProducts={p} initialSubmissions={s} initialComments={c} />
 */
export function AdminCoursesClient({
  locale,
  actorRole,
  initialProducts,
  initialCommercialRules = [],
  initialSubmissions,
  initialComments,
  initialLessons = EMPTY_LESSONS_PAGE,
  initialTaxonomy = { disciplines: [], categories: [], tags: [] },
  initialMaterials = [],
  initialAssessments = [],
  initialEssays = [],
}: AdminCoursesClientProps) {
  const t = useTranslations();
  const isAdmin = actorRole === "ADMIN";

  const [tab, setTab] = useState<"courses" | "lessons" | "submissions" | "comments">(
    isAdmin ? "courses" : "comments",
  );
  const [products, setProducts] = useState<readonly AdminProductCourseSummary[]>(initialProducts);
  const [lessonsTotal, setLessonsTotal] = useState(initialLessons.total);
  const [showTrashCourses, setShowTrashCourses] = useState(false);
  const [submissions, setSubmissions] =
    useState<readonly AdminSubmissionQueueItem[]>(initialSubmissions);
  const [essays, setEssays] = useState<readonly AdminEssayQueueItem[]>(initialEssays);
  const [taxonomy, setTaxonomy] = useState<TaxonomySnapshot>(initialTaxonomy);
  const [comments, setComments] = useState<readonly AdminCommentModerationItem[]>(initialComments);
  const [managingProductId, setManagingProductId] = useState<string | null>(null);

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

  const pendingSubmissionsCount = submissions.filter((s) => s.status === "SUBMITTED").length;
  const flaggedCommentsCount = comments.filter((c) => c.status === "FLAGGED").length;

  const activeBuilderProduct =
    tab === "courses" && isAdmin && managingProductId
      ? products.find((p) => p.id === managingProductId && Boolean(p.courseId)) ?? null
      : null;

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
          value: "lessons" as const,
          label: t("adminStudio.tabLessons"),
          badge: lessonsTotal,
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

      {tab === "courses" && isAdmin ? (
        <CoursesCatalogPanel
          locale={locale}
          products={products}
          setProducts={setProducts}
          showTrashCourses={showTrashCourses}
          setShowTrashCourses={setShowTrashCourses}
          refreshCoursesList={refreshCoursesList}
          initialCommercialRules={initialCommercialRules}
          managingProductId={managingProductId}
          setManagingProductId={setManagingProductId}
        />
      ) : null}

      {tab === "lessons" && isAdmin ? (
        <CoursesLessonsPanel
          initialData={initialLessons}
          products={products}
          locale={locale}
          onTotalChange={setLessonsTotal}
        />
      ) : null}

      {tab === "submissions" && isAdmin ? (
        <CoursesSubmissionsPanel
          locale={locale}
          submissions={submissions}
          setSubmissions={setSubmissions}
          essays={essays}
          setEssays={setEssays}
        />
      ) : null}

      {tab === "comments" ? (
        <CoursesCommentsPanel locale={locale} comments={comments} setComments={setComments} />
      ) : null}
    </div>
  );
}
