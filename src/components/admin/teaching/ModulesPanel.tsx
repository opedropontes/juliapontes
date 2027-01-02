"use client";

import { Layers, Pencil, Plus } from "lucide-react";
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
import { ModuleCoursesEditor } from "./ModuleCoursesEditor";
import { ModuleForm } from "./ModuleForm";
import { ModuleLessonsEditor } from "./ModuleLessonsEditor";
import {
  buildModuleUpsertPayload,
  moduleFormValuesFrom,
  moduleStatusBadgeClasses,
  moduleStatusLabelKey,
  moduleTitle,
  type ModuleFormErrors,
  type ModuleFormValues,
  type ModulePanelRecord,
} from "./modules-helpers";

const MODULES_API = "/api/admin/modules";

/** Props do painel de Módulos (`/admin/ensino/modulos`). */
export interface ModulesPanelProps {
  /** Módulos carregados no Server Component (`GET /api/admin/modules`). */
  readonly initialModules: readonly ModulePanelRecord[];
  /** Catálogo de aulas (`listSellableOptions().lessons`) para vincular aos módulos (`module_lessons`). */
  readonly lessons: readonly AdminSellableOption[];
  /** Catálogo de cursos (`listSellableOptions().courses`) para vincular aos módulos (`course_modules`). */
  readonly courses: readonly AdminSellableOption[];
  /** Locale da interface (`pt` | `it`). */
  readonly locale: SupportedLocale;
  /** Id de módulo a abrir já em edição (SSR/deep-link); ignorado se não existir. */
  readonly initialEditingId?: string | null;
}

/**
 * Resolve a chave i18n de erro de uma ação do Módulo: usa o `messageKey` devolvido pelo
 * servidor (ex.: `adminStudio.errors.notFound`, `adminStudio.errors.slugAlreadyExists`) e cai
 * em `errors.generic` quando o erro não traz chave.
 *
 * @param result Resposta normalizada da API (`status` HTTP + `messageKey`).
 * @returns Chave de mensagem a exibir no aviso da linha e no toast.
 * @throws Nunca lança.
 * @example
 * resolveModuleActionErrorKey({ status: 409, messageKey: "adminStudio.errors.slugAlreadyExists" }); // => "adminStudio.errors.slugAlreadyExists"
 */
export function resolveModuleActionErrorKey(result: {
  readonly status: number;
  readonly messageKey?: string | null;
}): string {
  return typeof result.messageKey === "string" && result.messageKey.length > 0
    ? result.messageKey
    : "errors.generic";
}

/**
 * Painel real de `/admin/ensino/modulos` (Estúdio IA v2, Fase 6b — `juliapontes#117`; v3,
 * Fase E4 — `juliapontes#125`): CRUD standalone de módulos reutilizáveis (título PT/IT, slug
 * opcional, status editorial, ordem e exclusão lógica via `deleted_at`), vínculo de aulas
 * (`module_lessons` por `/api/admin/modules/[moduleId]/lessons`) e de cursos (`course_modules`
 * por `PATCH /api/admin/modules/[moduleId]`), atualizando a linha com `GET [moduleId]` após
 * cada ação. Ao editar, o formulário usa `EntityDetailTabs` com `Dados`, `Pré-requisitos`,
 * `Aulas`, `Materiais de Apoio`, `Listas de Exercícios` e `Quizzes`; ao criar, só `Dados`.
 *
 * @param props Módulos iniciais, catálogos de aulas e cursos, locale e id opcional a abrir em edição.
 * @returns Lista de módulos com formulário em abas, editor de aulas e editor de cursos.
 * @throws Nunca lança — falhas de API viram toast + aviso na linha (`role="alert"`).
 * @example
 * <ModulesPanel initialModules={modules} lessons={lessonOptions} courses={courseOptions} locale="pt" />
 */
export function ModulesPanel({
  initialModules,
  lessons,
  courses,
  locale,
  initialEditingId = null,
}: ModulesPanelProps) {
  const t = useTranslations();
  const translateKey = useTranslateKey();
  const api = useAdminApi();
  const { pushToast } = useAdminToast();

  const initialEditing =
    initialEditingId === null
      ? null
      : (initialModules.find((module) => module.id === initialEditingId) ?? null);

  const [modules, setModules] = useState<readonly ModulePanelRecord[]>(initialModules);
  const [formOpen, setFormOpen] = useState(initialEditing !== null);
  const [editingId, setEditingId] = useState<string | null>(initialEditing?.id ?? null);
  const [formErrors, setFormErrors] = useState<ModuleFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [busyModuleId, setBusyModuleId] = useState<string | null>(null);
  const [busyLessonId, setBusyLessonId] = useState<string | null>(null);
  const [busyCourseId, setBusyCourseId] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Readonly<Record<string, string>>>({});

  const editingModule =
    editingId === null ? null : (modules.find((module) => module.id === editingId) ?? null);

  function replaceModule(next: ModulePanelRecord): void {
    setModules((prev) =>
      prev.some((module) => module.id === next.id)
        ? prev.map((module) => (module.id === next.id ? next : module))
        : [...prev, next],
    );
  }

  function clearRowError(moduleId: string): void {
    setRowErrors((prev) => {
      if (!(moduleId in prev)) return prev;
      const next = { ...prev };
      delete next[moduleId];
      return next;
    });
  }

  function openCreateForm(): void {
    setEditingId(null);
    setFormErrors({});
    setFormOpen(true);
  }

  function openEditForm(moduleId: string): void {
    setEditingId(moduleId);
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

  function failRow(
    moduleId: string,
    result: { readonly status: number; readonly messageKey?: string | null },
  ): void {
    const key = resolveModuleActionErrorKey(result);
    setRowErrors((prev) => ({ ...prev, [moduleId]: key }));
    api.errorToast({ messageKey: key });
  }

  async function refreshModule(moduleId: string): Promise<ModulePanelRecord | null> {
    const res = await api.request<{ readonly module: ModulePanelRecord }>(
      `${MODULES_API}/${moduleId}`,
    );
    if (!res.ok || res.data?.module === undefined) {
      api.errorToast(res);
      return null;
    }
    replaceModule(res.data.module);
    return res.data.module;
  }

  async function handleSubmit(values: ModuleFormValues): Promise<void> {
    const built = buildModuleUpsertPayload({ id: editingId, values });
    if (!built.ok) {
      setFormErrors(built.errors);
      return;
    }
    setSaving(true);
    try {
      const res = await api.request<{ readonly module: ModulePanelRecord }>(MODULES_API, {
        method: "POST",
        body: built.payload,
      });
      if (!res.ok || res.data?.module === undefined) {
        api.errorToast(res);
        if (res.status === 409) setFormErrors({ slug: resolveModuleActionErrorKey(res) });
        return;
      }
      replaceModule(res.data.module);
      closeForm();
      notifySaved();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(moduleId: string): Promise<void> {
    setBusyModuleId(moduleId);
    try {
      const res = await api.request<{ readonly ok: boolean }>(`${MODULES_API}/${moduleId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        api.errorToast(res);
        return;
      }
      setModules((prev) => prev.filter((module) => module.id !== moduleId));
      clearRowError(moduleId);
      if (editingId === moduleId) closeForm();
      pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
    } finally {
      setBusyModuleId(null);
    }
  }

  async function handleLessonAction(
    moduleId: string,
    lessonId: string,
    action: "link" | "unlink",
  ): Promise<void> {
    setBusyLessonId(lessonId);
    try {
      const url =
        action === "link"
          ? `${MODULES_API}/${moduleId}/lessons`
          : `${MODULES_API}/${moduleId}/lessons?lessonId=${encodeURIComponent(lessonId)}`;
      const res = await api.request<{ readonly ok: boolean }>(url, {
        method: action === "link" ? "POST" : "DELETE",
        ...(action === "link" ? { body: { lessonId } } : {}),
      });
      if (!res.ok) {
        failRow(moduleId, res);
        return;
      }
      clearRowError(moduleId);
      if (await refreshModule(moduleId)) notifySaved();
    } finally {
      setBusyLessonId(null);
    }
  }

  async function handleCourseAction(
    moduleId: string,
    courseId: string,
    action: "link_course" | "unlink_course",
  ): Promise<void> {
    setBusyCourseId(courseId);
    try {
      const res = await api.request<{ readonly ok: boolean }>(`${MODULES_API}/${moduleId}`, {
        method: "PATCH",
        body: { action, courseId },
      });
      if (!res.ok) {
        failRow(moduleId, res);
        return;
      }
      clearRowError(moduleId);
      if (await refreshModule(moduleId)) notifySaved();
    } finally {
      setBusyCourseId(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <AdminActionButton
          icon={<Plus className="h-3.5 w-3.5" />}
          label={t("adminStudio.modules.newCta")}
          tooltip={t("adminStudio.modules.newCta")}
          variant="primary"
          onClick={openCreateForm}
          disabled={formOpen && editingId === null}
        />
      </div>

      {formOpen ? (
        <section className="jp-bento-card overflow-hidden">
          <ModuleForm
            key={editingId ?? "new"}
            editing={editingId !== null}
            module={editingModule}
            initialValues={moduleFormValuesFrom(editingModule)}
            errors={formErrors}
            saving={saving}
            locale={locale}
            lessonsTab={{
              lessons,
              busy: editingModule !== null && busyModuleId === editingModule.id,
              busyLessonId,
              onAdd: (lessonId) => {
                if (editingModule) void handleLessonAction(editingModule.id, lessonId, "link");
              },
              onRemove: (lessonId) => {
                if (editingModule) void handleLessonAction(editingModule.id, lessonId, "unlink");
              },
            }}
            onSubmit={(values) => {
              void handleSubmit(values);
            }}
            onCancel={closeForm}
          />
        </section>
      ) : null}

      {modules.length === 0 ? (
        <section className="jp-bento-card overflow-hidden">
          <EmptyStateCard
            icon={<Layers className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
            title={t("adminStudio.modules.emptyTitle")}
            description={t("adminStudio.modules.emptyDescription")}
          />
        </section>
      ) : (
        <ul className="flex flex-col gap-4">
          {modules.map((module) => {
            const title = moduleTitle(module, locale);
            const rowErrorKey = rowErrors[module.id];
            const busy = busyModuleId === module.id;
            return (
              <li key={module.id}>
                <section className="jp-bento-card overflow-hidden" aria-label={title}>
                  <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-4 sm:px-6">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
                          {title}
                        </h2>
                        <span
                          className={`inline-flex items-center rounded-pill px-2 py-1 text-meta font-semibold ${moduleStatusBadgeClasses(module.status)}`}
                        >
                          {t(moduleStatusLabelKey(module.status))}
                        </span>
                        <FreeAreaBadge
                          isFreeArea={module.isFreeArea}
                          freeAreaUntil={module.freeAreaUntil}
                        />
                      </div>
                      {module.slug ? (
                        <p className="mt-0.5 truncate text-meta text-[var(--admin-text-muted)]">
                          {t("adminStudio.slugLabel")}:{" "}
                          <span className="font-mono">{module.slug}</span>
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <AdminActionButton
                        icon={<Pencil className="h-3 w-3" />}
                        label={t("adminStudio.editCta")}
                        tooltip={`${t("adminStudio.editCta")}: ${title}`}
                        disabled={busy}
                        onClick={() => openEditForm(module.id)}
                        className="min-h-control-sm px-3 text-meta"
                      />
                      <ConfirmInlineAction
                        triggerLabel={t("adminStudio.deleteCta")}
                        triggerTooltip={`${t("adminStudio.deleteCta")}: ${title}`}
                        confirmMessage={t("adminStudio.modules.confirmDeleteMessage")}
                        confirmLabel={t("adminStudio.confirmDeleteCta")}
                        cancelLabel={t("adminStudio.cancelCta")}
                        loading={busy}
                        onConfirm={() => handleDelete(module.id)}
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

                  <ModuleLessonsEditor
                    module={module}
                    lessons={lessons}
                    locale={locale}
                    busy={busy}
                    busyLessonId={busyLessonId}
                    onAdd={(lessonId) => {
                      void handleLessonAction(module.id, lessonId, "link");
                    }}
                    onRemove={(lessonId) => {
                      void handleLessonAction(module.id, lessonId, "unlink");
                    }}
                  />

                  <ModuleCoursesEditor
                    module={module}
                    courses={courses}
                    locale={locale}
                    busy={busy}
                    busyCourseId={busyCourseId}
                    onAdd={(courseId) => {
                      void handleCourseAction(module.id, courseId, "link_course");
                    }}
                    onRemove={(courseId) => {
                      void handleCourseAction(module.id, courseId, "unlink_course");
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
