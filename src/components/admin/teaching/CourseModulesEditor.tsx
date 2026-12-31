"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AdminActionButton,
  adminApiFetch,
  useAdminApi,
  useAdminToast,
} from "@/components/admin/ui";
import type { SupportedLocale } from "@/domain/identity/types";
import {
  applyModuleCourseLink,
  availableModulesForCourse,
  linkedModulesForCourse,
} from "./course-modules-helpers";
import { moduleTitle, type ModulePanelRecord } from "./modules-helpers";

/** Props do editor de Módulos vinculados a um Curso (aba `Módulos` do formulário de Curso). */
export interface CourseModulesEditorProps {
  /** Id do curso (`courses.id`), dono dos vínculos `course_modules`. */
  readonly courseId: string;
  /** Idioma da interface (`pt` | `it`) para os títulos dos módulos. */
  readonly locale: SupportedLocale;
  /** Catálogo pré-carregado (testes) — quando presente, não busca `GET /api/admin/modules` no mount. */
  readonly initialModules?: readonly ModulePanelRecord[];
  /** Desabilita as ações enquanto o formulário dono salva. */
  readonly disabled?: boolean;
}

/**
 * Editor da aba `Módulos` do formulário de Curso (`/admin/ensino/cursos`, Estúdio IA v3, Fase E3 —
 * `juliapontes#125`): lista os módulos que reutilizam o curso (`course_modules` filtrando
 * `GET /api/admin/modules` pelos vínculos com o `courseId`), permite vincular um módulo ainda não
 * vinculado (`PATCH /api/admin/modules/[moduleId]` → `link_course`) e desvincular
 * (`unlink_course`), atualizando a lista localmente após o `200`. Erros do servidor aparecem em
 * toast traduzindo a `messageKey`; a lista mostra estados de carregamento, permissão, erro e vazio.
 *
 * @param props Curso-alvo, locale e opcionais de pré-carga/disabled.
 * @returns `fieldset` com a lista de módulos vinculados e o formulário de vínculo.
 * @throws Nunca lança — falhas de API viram toasts/estado `unavailable`/`loadError`.
 * @example
 * <CourseModulesEditor courseId="01950000-0000-7000-8000-000000000901" locale="pt" disabled={saving} />
 */
export function CourseModulesEditor({
  courseId,
  locale,
  initialModules,
  disabled = false,
}: CourseModulesEditorProps) {
  const t = useTranslations("adminStudio.courseModules");
  const api = useAdminApi();
  const { pushToast } = useAdminToast();
  const hasInitial = initialModules !== undefined;

  const [modules, setModules] = useState<readonly ModulePanelRecord[]>(initialModules ?? []);
  const [loading, setLoading] = useState(!hasInitial);
  const [unavailable, setUnavailable] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [selectedModuleId, setSelectedModuleId] = useState("");
  const [busyModuleId, setBusyModuleId] = useState<string | null>(null);

  useEffect(() => {
    if (hasInitial) return;
    let cancelled = false;

    void (async () => {
      const res = await adminApiFetch<{ readonly modules?: readonly ModulePanelRecord[] }>(
        "/api/admin/modules",
      );
      if (cancelled) return;
      if (!res.ok) {
        if (res.status === 403) setUnavailable(true);
        else setLoadError(true);
      } else {
        setModules(res.data?.modules ?? []);
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [hasInitial]);

  const linked = useMemo(() => linkedModulesForCourse(modules, courseId), [modules, courseId]);
  const available = useMemo(() => availableModulesForCourse(modules, courseId), [modules, courseId]);

  async function runModuleAction(
    moduleId: string,
    action: "link_course" | "unlink_course",
  ): Promise<boolean> {
    setBusyModuleId(moduleId);
    try {
      const res = await api.request<{ readonly ok?: boolean }>(`/api/admin/modules/${moduleId}`, {
        method: "PATCH",
        body: { action, courseId },
      });
      if (!res.ok) {
        api.errorToast(res);
        return false;
      }
      setModules((prev) => applyModuleCourseLink(prev, moduleId, courseId, action === "link_course"));
      pushToast({ tone: "success", title: t(action === "link_course" ? "saved" : "removed") });
      return true;
    } finally {
      setBusyModuleId(null);
    }
  }

  async function handleAdd(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (selectedModuleId === "") return;
    const moduleId = selectedModuleId;
    if (await runModuleAction(moduleId, "link_course")) setSelectedModuleId("");
  }

  return (
    <fieldset
      className="space-y-3 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4"
      aria-busy={loading && !hasInitial}
    >
      <legend className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
        {t("legend")}
      </legend>

      {unavailable ? (
        <p role="status" className="text-meta text-[var(--admin-text-muted)]">
          {t("unavailable")}
        </p>
      ) : loading && !hasInitial ? (
        <p role="status" className="text-meta text-[var(--admin-text-muted)]">
          {t("loading")}
        </p>
      ) : (
        <>
          {loadError ? (
            <p role="alert" className="text-meta text-[var(--admin-alert)]">
              {t("loadError")}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-meta text-[var(--admin-text-muted)]">{t("hint")}</p>
            <span className="text-meta tabular-nums text-[var(--admin-text-muted)]">
              {t("linkedCount", { count: linked.length })}
            </span>
          </div>

          {linked.length === 0 ? (
            <p className="text-meta text-[var(--admin-text-muted)]">{t("empty")}</p>
          ) : (
            <ol
              aria-label={t("linkedListLabel")}
              className="divide-y divide-[var(--admin-border)]/70 rounded-card border border-[var(--admin-border)]"
            >
              {linked.map((entry, index) => {
                const title = moduleTitle(entry.module, locale);
                const rowBusy = disabled || busyModuleId === entry.module.id;
                return (
                  <li
                    key={entry.module.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-meta"
                  >
                    <span className="min-w-0 truncate font-medium text-[var(--admin-text)]">
                      <span
                        aria-hidden="true"
                        className="mr-1.5 tabular-nums text-[var(--admin-text-muted)]"
                      >
                        {index + 1}.
                      </span>
                      {title}
                    </span>
                    <AdminActionButton
                      icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      label={t("unlinkCta")}
                      tooltip={`${t("unlinkCta")}: ${title}`}
                      variant="outline"
                      disabled={rowBusy}
                      onClick={() => {
                        void runModuleAction(entry.module.id, "unlink_course");
                      }}
                      className="min-h-control-sm px-2.5 text-meta"
                    />
                  </li>
                );
              })}
            </ol>
          )}

          {modules.length === 0 ? (
            <p className="text-meta text-[var(--admin-text-muted)]">{t("emptyCatalog")}</p>
          ) : available.length === 0 ? (
            <p className="text-meta text-[var(--admin-text-muted)]">{t("noAvailable")}</p>
          ) : (
            <form
              onSubmit={(event) => {
                void handleAdd(event);
              }}
              className="flex flex-wrap items-end gap-2"
            >
              <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-meta text-[var(--admin-text-muted)]">
                <span>{t("addLabel")}</span>
                <select
                  aria-label={t("addLabel")}
                  value={selectedModuleId}
                  onChange={(event) => setSelectedModuleId(event.target.value)}
                  disabled={disabled}
                  className="jp-input text-meta"
                >
                  <option value="">{t("addPlaceholder")}</option>
                  {available.map((module) => (
                    <option key={module.id} value={module.id}>
                      {moduleTitle(module, locale)}
                    </option>
                  ))}
                </select>
              </label>
              <AdminActionButton
                type="submit"
                icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                label={t("linkCta")}
                tooltip={t("linkCta")}
                variant="primary"
                disabled={disabled || selectedModuleId === ""}
              />
            </form>
          )}
        </>
      )}
    </fieldset>
  );
}
