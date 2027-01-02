"use client";

import { GraduationCap, Pencil, Plus, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  AdminActionButton,
  ConfirmInlineAction,
  EmptyStateCard,
  FreeAreaBadge,
  useAdminApi,
  useAdminToast,
} from "@/components/admin/ui";
import type { AdminSellableOption } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { useTranslateKey } from "@/i18n/translate-key";
import { FormationCoursesEditor } from "./FormationCoursesEditor";
import { FormationForm } from "./FormationForm";
import {
  buildFormationUpsertPayload,
  formationCourseIds,
  formationFormValuesFrom,
  formationStatusBadgeClasses,
  formationStatusLabelKey,
  formationTitle,
  moveCourseOrder,
  type FormationFormErrors,
  type FormationFormValues,
  type FormationPanelRecord,
} from "./formations-helpers";

const FORMATIONS_API = "/api/admin/formations";

/** Chave i18n do 422 `FORMATION_MIN_COURSES` devolvido por `PATCH /api/admin/formations/[id]` (`publish`). */
const MIN_COURSES_ERROR_KEY = "teaching.errors.formationMinCourses";

/** Corpo das ações de `PATCH /api/admin/formations/[formationId]`. */
type FormationActionBody =
  | { readonly action: "publish" }
  | { readonly action: "add_course"; readonly courseId: string }
  | { readonly action: "remove_course"; readonly courseId: string }
  | { readonly action: "reorder_courses"; readonly courseIds: readonly string[] };

/** Props do painel de Formações (`/admin/ensino/formacoes`). */
export interface FormationsPanelProps {
  /** Formações carregadas no Server Component (`GET /api/admin/formations`). */
  readonly initialFormations: readonly FormationPanelRecord[];
  /** Catálogo de cursos (`listSellableOptions`) para vincular às formações. */
  readonly courses: readonly AdminSellableOption[];
  /** Locale da interface (`pt` | `it`). */
  readonly locale: SupportedLocale;
  /** Id de formação a abrir já em edição (SSR/deep-link); ignorado se não existir. */
  readonly initialEditingId?: string | null;
}

/**
 * Resolve a chave i18n de erro de uma ação da Formação: usa o `messageKey` devolvido pelo
 * servidor (no `publish` com < 2 cursos é `teaching.errors.formationMinCourses`, 422) e cai
 * em `errors.generic` quando o erro não traz chave; um 422 sem chave é tratado como
 * `FORMATION_MIN_COURSES`.
 *
 * @param result Resposta normalizada da API (`status` HTTP + `messageKey`).
 * @returns Chave de mensagem a exibir no aviso da linha e no toast.
 * @throws Nunca lança.
 * @example
 * resolveFormationActionErrorKey({ status: 422, messageKey: "teaching.errors.formationMinCourses" }); // => "teaching.errors.formationMinCourses"
 */
export function resolveFormationActionErrorKey(result: {
  readonly status: number;
  readonly messageKey?: string | null;
}): string {
  if (typeof result.messageKey === "string" && result.messageKey.length > 0) {
    return result.messageKey;
  }
  return result.status === 422 ? MIN_COURSES_ERROR_KEY : "errors.generic";
}

/**
 * Painel real de `/admin/ensino/formacoes` (Estúdio IA v2, Fase 6b — `juliapontes#117`; v3,
 * Fase E — `juliapontes#125`): lista as formações, cria/edita (ao editar, o formulário usa
 * `EntityDetailTabs` com `Dados`, `Pré-requisitos`, `Cursos`, `Materiais de Apoio`, `Listas de
 * Exercícios` e `Quizzes`; ao criar, só `Dados`), exclui (soft delete), publica (exigindo ≥ 2
 * cursos — o 422 `FORMATION_MIN_COURSES` aparece como aviso na linha) e gerencia os cursos
 * vinculados (`formation_courses`: adicionar, remover e reordenar).
 *
 * @param props Formações iniciais, catálogo de cursos, locale e id opcional a abrir em edição.
 * @returns Lista de formações com formulário em abas e editor de cursos por formação.
 * @throws Nunca lança — falhas de API viram toast + aviso na linha (`role="alert"`).
 * @example
 * <FormationsPanel initialFormations={formations} courses={courseOptions} locale="pt" />
 */
export function FormationsPanel({
  initialFormations,
  courses,
  locale,
  initialEditingId = null,
}: FormationsPanelProps) {
  const t = useTranslations();
  const translateKey = useTranslateKey();
  const api = useAdminApi();
  const { pushToast } = useAdminToast();

  const initialEditing =
    initialEditingId === null
      ? null
      : (initialFormations.find((formation) => formation.id === initialEditingId) ?? null);

  const [formations, setFormations] = useState<readonly FormationPanelRecord[]>(initialFormations);
  const [formOpen, setFormOpen] = useState(initialEditing !== null);
  const [editingId, setEditingId] = useState<string | null>(initialEditing?.id ?? null);
  const [formErrors, setFormErrors] = useState<FormationFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [busyFormationId, setBusyFormationId] = useState<string | null>(null);
  const [busyCourseId, setBusyCourseId] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Readonly<Record<string, string>>>({});

  const editingFormation =
    editingId === null ? null : (formations.find((formation) => formation.id === editingId) ?? null);

  function replaceFormation(next: FormationPanelRecord): void {
    setFormations((prev) =>
      prev.some((formation) => formation.id === next.id)
        ? prev.map((formation) => (formation.id === next.id ? next : formation))
        : [...prev, next],
    );
  }

  function clearRowError(formationId: string): void {
    setRowErrors((prev) => {
      if (!(formationId in prev)) return prev;
      const next = { ...prev };
      delete next[formationId];
      return next;
    });
  }

  function openCreateForm(): void {
    setEditingId(null);
    setFormErrors({});
    setFormOpen(true);
  }

  function openEditForm(formationId: string): void {
    setEditingId(formationId);
    setFormErrors({});
    setFormOpen(true);
  }

  function closeForm(): void {
    setFormOpen(false);
    setEditingId(null);
    setFormErrors({});
  }

  function notifySaved(): void {
    pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
  }

  async function handleSubmit(values: FormationFormValues): Promise<void> {
    const built = buildFormationUpsertPayload({ id: editingId, values });
    if (!built.ok) {
      setFormErrors(built.errors);
      return;
    }
    setSaving(true);
    try {
      const res = await api.request<{ readonly formation: FormationPanelRecord }>(FORMATIONS_API, {
        method: "POST",
        body: built.payload,
      });
      if (!res.ok || res.data?.formation === undefined) {
        api.errorToast(res);
        return;
      }
      replaceFormation(res.data.formation);
      closeForm();
      notifySaved();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(formationId: string): Promise<void> {
    setBusyFormationId(formationId);
    try {
      const res = await api.request<{ readonly ok: boolean }>(`${FORMATIONS_API}/${formationId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        api.errorToast(res);
        return;
      }
      setFormations((prev) => prev.filter((formation) => formation.id !== formationId));
      clearRowError(formationId);
      if (editingId === formationId) closeForm();
      pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
    } finally {
      setBusyFormationId(null);
    }
  }

  async function runFormationAction(
    formationId: string,
    body: FormationActionBody,
  ): Promise<FormationPanelRecord | null> {
    setBusyFormationId(formationId);
    try {
      const res = await api.request<{ readonly formation: FormationPanelRecord }>(
        `${FORMATIONS_API}/${formationId}`,
        { method: "PATCH", body },
      );
      if (!res.ok || res.data?.formation === undefined) {
        const key = resolveFormationActionErrorKey(res);
        setRowErrors((prev) => ({ ...prev, [formationId]: key }));
        api.errorToast({ messageKey: key });
        return null;
      }
      clearRowError(formationId);
      replaceFormation(res.data.formation);
      return res.data.formation;
    } finally {
      setBusyFormationId(null);
    }
  }

  async function handlePublish(formationId: string): Promise<void> {
    const updated = await runFormationAction(formationId, { action: "publish" });
    if (updated) pushToast({ tone: "success", title: t("adminStudio.formations.publishedSuccess") });
  }

  async function handleAddCourse(formationId: string, courseId: string): Promise<void> {
    setBusyCourseId(courseId);
    try {
      const updated = await runFormationAction(formationId, { action: "add_course", courseId });
      if (updated) notifySaved();
    } finally {
      setBusyCourseId(null);
    }
  }

  async function handleRemoveCourse(formationId: string, courseId: string): Promise<void> {
    setBusyCourseId(courseId);
    try {
      const updated = await runFormationAction(formationId, { action: "remove_course", courseId });
      if (updated) notifySaved();
    } finally {
      setBusyCourseId(null);
    }
  }

  async function handleMoveCourse(
    formationId: string,
    courseId: string,
    direction: -1 | 1,
  ): Promise<void> {
    const formation = formations.find((item) => item.id === formationId);
    if (!formation) return;
    const currentIds = formationCourseIds(formation);
    const nextIds = moveCourseOrder(currentIds, currentIds.indexOf(courseId), direction);
    if (!nextIds) return;
    setBusyCourseId(courseId);
    try {
      const updated = await runFormationAction(formationId, {
        action: "reorder_courses",
        courseIds: nextIds,
      });
      if (updated) notifySaved();
    } finally {
      setBusyCourseId(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <AdminActionButton
          icon={<Plus className="h-3.5 w-3.5" />}
          label={t("adminStudio.formations.newCta")}
          tooltip={t("adminStudio.formations.newCta")}
          variant="primary"
          onClick={openCreateForm}
          disabled={formOpen && editingId === null}
        />
      </div>

      {formOpen ? (
        <section className="jp-bento-card overflow-hidden">
          <FormationForm
            key={editingId ?? "new"}
            editing={editingId !== null}
            formation={editingFormation}
            initialValues={formationFormValuesFrom(editingFormation)}
            errors={formErrors}
            saving={saving}
            locale={locale}
            coursesTab={{
              courses,
              busy: editingFormation !== null && busyFormationId === editingFormation.id,
              busyCourseId,
              onAdd: (courseId) => {
                if (editingFormation) void handleAddCourse(editingFormation.id, courseId);
              },
              onRemove: (courseId) => {
                if (editingFormation) void handleRemoveCourse(editingFormation.id, courseId);
              },
              onMove: (courseId, direction) => {
                if (editingFormation) void handleMoveCourse(editingFormation.id, courseId, direction);
              },
            }}
            onSubmit={(values) => {
              void handleSubmit(values);
            }}
            onCancel={closeForm}
          />
        </section>
      ) : null}

      {formations.length === 0 ? (
        <section className="jp-bento-card overflow-hidden">
          <EmptyStateCard
            icon={<GraduationCap className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
            title={t("adminStudio.formations.emptyTitle")}
            description={t("adminStudio.formations.emptyDescription")}
            action={
              <AdminActionButton
                icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                label={t("adminStudio.formations.newCta")}
                tooltip={t("adminStudio.formations.newCta")}
                variant="primary"
                onClick={openCreateForm}
                disabled={formOpen && editingId === null}
              />
            }
          />
        </section>
      ) : (
        <ul className="flex flex-col gap-4">
          {formations.map((formation) => {
            const title = formationTitle(formation, locale);
            const rowErrorKey = rowErrors[formation.id];
            const busy = busyFormationId === formation.id;
            return (
              <li key={formation.id}>
                <section className="jp-bento-card overflow-hidden" aria-label={title}>
                  <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-4 sm:px-6">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
                          {title}
                        </h2>
                        <span
                          className={`inline-flex items-center rounded-pill px-2 py-1 text-meta font-semibold ${formationStatusBadgeClasses(formation.status)}`}
                        >
                          {t(formationStatusLabelKey(formation.status))}
                        </span>
                        <FreeAreaBadge
                          isFreeArea={formation.isFreeArea}
                          freeAreaUntil={formation.freeAreaUntil}
                        />
                      </div>
                      <p className="mt-0.5 truncate text-meta text-[var(--admin-text-muted)]">
                        {t("adminStudio.slugLabel")}: <span className="font-mono">{formation.slug}</span>
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {formation.status !== "PUBLISHED" ? (
                        <AdminActionButton
                          icon={<Send className="h-3.5 w-3.5" />}
                          label={t("adminStudio.formations.publishCta")}
                          tooltip={t("adminStudio.formations.publishTooltip")}
                          disabled={busy}
                          onClick={() => {
                            void handlePublish(formation.id);
                          }}
                          className="min-h-control-sm px-3 text-meta"
                        />
                      ) : null}
                      <AdminActionButton
                        icon={<Pencil className="h-3 w-3" />}
                        label={t("adminStudio.editCta")}
                        tooltip={`${t("adminStudio.editCta")}: ${title}`}
                        disabled={busy}
                        onClick={() => openEditForm(formation.id)}
                        className="min-h-control-sm px-3 text-meta"
                      />
                      <ConfirmInlineAction
                        triggerLabel={t("adminStudio.deleteCta")}
                        triggerTooltip={`${t("adminStudio.deleteCta")}: ${title}`}
                        confirmMessage={t("adminStudio.formations.confirmDeleteMessage")}
                        confirmLabel={t("adminStudio.confirmDeleteCta")}
                        cancelLabel={t("adminStudio.cancelCta")}
                        loading={busy}
                        onConfirm={() => handleDelete(formation.id)}
                        className="min-h-control-sm px-3 text-meta"
                      />
                    </div>
                  </div>

                  {rowErrorKey ? (
                    <p
                      role="alert"
                      className="border-t border-[var(--admin-alert)]/30 bg-[var(--admin-alert-soft)] px-4 py-2 text-meta text-[var(--admin-alert)] sm:px-6"
                    >
                      {translateKey(rowErrorKey)}
                    </p>
                  ) : null}

                  <FormationCoursesEditor
                    formation={formation}
                    courses={courses}
                    locale={locale}
                    busy={busy}
                    busyCourseId={busyCourseId}
                    onAdd={(courseId) => {
                      void handleAddCourse(formation.id, courseId);
                    }}
                    onRemove={(courseId) => {
                      void handleRemoveCourse(formation.id, courseId);
                    }}
                    onMove={(courseId, direction) => {
                      void handleMoveCourse(formation.id, courseId, direction);
                    }}
                  />
                </section>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
