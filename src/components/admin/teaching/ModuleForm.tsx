"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { AdminActionButton, AdminInlineFormPanel, FreeAreaFields } from "@/components/admin/ui";
import type { AdminSellableOption } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { TeachingContentStatus } from "@/domain/teaching/types";
import { ContentLinksEditor } from "./ContentLinksEditor";
import { EntityDetailTabs, type EntityDetailTab } from "./EntityDetailTabs";
import { ModuleLessonsEditor } from "./ModuleLessonsEditor";
import {
  isModuleDetailTabId,
  moduleDetailTabs,
  moduleStatusLabelKey,
  moduleTitle,
  type ModuleDetailTabId,
  type ModuleFormErrors,
  type ModuleFormValues,
  type ModulePanelRecord,
} from "./modules-helpers";
import { PrerequisitesEditor } from "./PrerequisitesEditor";

/** Catálogo e callbacks da aba Aulas do formulário de Módulo. */
export interface ModuleFormLessonsTab {
  /** Catálogo completo de aulas (`listSellableOptions().lessons`) para o seletor de vínculo. */
  readonly lessons: readonly AdminSellableOption[];
  /** `true` enquanto alguma ação do módulo está em andamento. */
  readonly busy: boolean;
  /** Id da aula com ação em andamento, se houver. */
  readonly busyLessonId: string | null;
  /** Vincula uma aula ao módulo (`POST /api/admin/modules/[moduleId]/lessons`). */
  readonly onAdd: (lessonId: string) => void;
  /** Desvincula uma aula do módulo (`DELETE /api/admin/modules/[moduleId]/lessons?lessonId=…`). */
  readonly onRemove: (lessonId: string) => void;
}

/** Props do formulário de criação/edição de Módulo (com abas de detalhe na edição). */
export interface ModuleFormProps {
  /** `true` quando edita um módulo existente (altera o título do painel). */
  readonly editing: boolean;
  /** Valores iniciais dos inputs (módulo em edição ou `EMPTY_MODULE_FORM`). */
  readonly initialValues: ModuleFormValues;
  /** Erros de validação por campo: campo → chave i18n. */
  readonly errors: ModuleFormErrors;
  /** Desabilita os botões enquanto a API salva. */
  readonly saving: boolean;
  /** Recebe os valores crus do formulário no envio (o painel valida e chama a API). */
  readonly onSubmit: (values: ModuleFormValues) => void;
  /** Fecha o formulário sem salvar. */
  readonly onCancel: () => void;
  /** Módulo existente em edição (habilita as 6 abas); `null` ao criar (só `Dados`). */
  readonly module: ModulePanelRecord | null;
  /** Idioma da interface (`pt` | `it`), usado nos editores das abas de relação. */
  readonly locale: SupportedLocale;
  /** Catálogo e callbacks da aba Aulas. */
  readonly lessonsTab: ModuleFormLessonsTab;
  /** Aba inicial (padrão `data`; útil em testes/deep-link). */
  readonly initialTab?: ModuleDetailTabId;
}

const INPUT_CLASSES = "jp-input text-meta";
const ERROR_CLASSES = "text-meta text-[var(--admin-alert)]";
const STATUS_OPTIONS: readonly TeachingContentStatus[] = ["DRAFT", "PUBLISHED", "ARCHIVED"];

/**
 * Formulário de criação/edição de Módulo (`/admin/ensino/modulos`, Estúdio IA v2 6b —
 * `juliapontes#117` — e v3 Fase E4 — `juliapontes#125`): ao editar, usa `EntityDetailTabs` com
 * as abas `Dados` (títulos PT/IT, slug opcional, status editorial e ordem, com erros ligados aos
 * campos via `aria-invalid`/`aria-describedby`), `Pré-requisitos` (`PrerequisitesEditor`),
 * `Aulas` (`ModuleLessonsEditor`), `Materiais de Apoio`, `Listas de Exercícios` e `Quizzes`
 * (`ContentLinksEditor`). Ao criar, só a aba `Dados` fica ativa e as abas de relação ficam
 * desabilitadas com a dica de salvar o item; as abas de relação gravam na hora e a aba ativa
 * é preservada nos recarregamentos do registro.
 *
 * @param props Valores iniciais, erros por campo, estado de salvamento, módulo em edição, locale, aba Aulas e callbacks.
 * @returns Abas de detalhe + `<form>` padrão do Estúdio (`AdminInlineFormPanel`) na aba Dados.
 * @throws Nunca lança — apenas dispara `onSubmit`/`onCancel` e os callbacks da aba Aulas.
 * @example
 * <ModuleForm editing={false} module={null} initialValues={EMPTY_MODULE_FORM} errors={{}} saving={false} locale="pt" lessonsTab={lessonsTab} onSubmit={handleSubmit} onCancel={closeForm} />
 */
export function ModuleForm({
  editing,
  initialValues,
  errors,
  saving,
  onSubmit,
  onCancel,
  module,
  locale,
  lessonsTab,
  initialTab = "data",
}: ModuleFormProps) {
  const t = useTranslations();
  const [values, setValues] = useState<ModuleFormValues>(initialValues);
  const [activeTab, setActiveTab] = useState<ModuleDetailTabId>(initialTab);
  const saveFirstHint = t("adminStudio.entityTabs.saveFirstHint");
  const tabs: readonly EntityDetailTab[] = moduleDetailTabs({
    editing: module !== null,
    labelFor: (id) => t(`adminStudio.entityTabs.${id}`),
    saveFirstHint,
  });
  const editingExisting = module !== null && activeTab !== "data";

  const update =
    (field: "titlePt" | "titleIt" | "slug" | "position") =>
    (event: { readonly target: { readonly value: string } }): void => {
      const next = event.target.value;
      setValues((prev) => ({ ...prev, [field]: next }));
    };

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onSubmit(values);
  }

  return (
    <EntityDetailTabs
      tabs={tabs}
      active={activeTab}
      onChange={(id) => {
        if (isModuleDetailTabId(id)) setActiveTab(id);
      }}
      hint={module === null ? saveFirstHint : undefined}
    >
      {module === null || activeTab === "data" ? (
        <AdminInlineFormPanel
          title={editing ? t("adminStudio.modules.editTitle") : t("adminStudio.modules.newTitle")}
          subtitle={t("adminStudio.modules.formSubtitle")}
          onSubmit={handleSubmit}
          onCancel={onCancel}
          cancelLabel={t("adminStudio.cancelCta")}
          submitLabel={t("adminStudio.saveCta")}
          savingLabel={t("adminStudio.savingCta")}
          saving={saving}
          noValidate
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="module-title-pt" className="text-meta font-medium text-[var(--admin-text)]">
                {t("adminStudio.modules.titleLabelPt")}
              </label>
              <input
                id="module-title-pt"
                type="text"
                required
                value={values.titlePt}
                onChange={update("titlePt")}
                aria-invalid={Boolean(errors.titlePt)}
                aria-describedby={errors.titlePt ? "module-title-pt-error" : undefined}
                className={INPUT_CLASSES}
              />
              {errors.titlePt ? (
                <p id="module-title-pt-error" role="alert" className={ERROR_CLASSES}>
                  {t(errors.titlePt)}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="module-title-it" className="text-meta font-medium text-[var(--admin-text)]">
                {t("adminStudio.modules.titleLabelIt")}
              </label>
              <input
                id="module-title-it"
                type="text"
                required
                value={values.titleIt}
                onChange={update("titleIt")}
                aria-invalid={Boolean(errors.titleIt)}
                aria-describedby={errors.titleIt ? "module-title-it-error" : undefined}
                className={INPUT_CLASSES}
              />
              {errors.titleIt ? (
                <p id="module-title-it-error" role="alert" className={ERROR_CLASSES}>
                  {t(errors.titleIt)}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_160px_140px]">
            <div className="flex flex-col gap-1">
              <label htmlFor="module-slug" className="text-meta font-medium text-[var(--admin-text)]">
                {t("adminStudio.slugLabel")}
              </label>
              <input
                id="module-slug"
                type="text"
                value={values.slug}
                onChange={update("slug")}
                aria-invalid={Boolean(errors.slug)}
                aria-describedby={errors.slug ? "module-slug-error" : "module-slug-hint"}
                placeholder={t("adminStudio.modules.slugPlaceholder")}
                className={INPUT_CLASSES}
              />
              {errors.slug ? (
                <p id="module-slug-error" role="alert" className={ERROR_CLASSES}>
                  {t(errors.slug)}
                </p>
              ) : (
                <p id="module-slug-hint" className="text-meta text-[var(--admin-text-muted)]">
                  {t("adminStudio.modules.slugOptionalHint")}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="module-status" className="text-meta font-medium text-[var(--admin-text)]">
                {t("adminStudio.modules.statusLabel")}
              </label>
              <select
                id="module-status"
                value={values.status}
                onChange={(event) =>
                  setValues((prev) => ({ ...prev, status: event.target.value as TeachingContentStatus }))
                }
                className={INPUT_CLASSES}
              >
                {STATUS_OPTIONS.map((status) => (
                  <option key={status} value={status}>
                    {t(moduleStatusLabelKey(status))}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="module-position" className="text-meta font-medium text-[var(--admin-text)]">
                {t("adminStudio.modules.positionLabel")}
              </label>
              <input
                id="module-position"
                type="number"
                min={1}
                max={200}
                step={1}
                value={values.position}
                onChange={update("position")}
                aria-invalid={Boolean(errors.position)}
                aria-describedby={errors.position ? "module-position-error" : undefined}
                className={INPUT_CLASSES}
              />
              {errors.position ? (
                <p id="module-position-error" role="alert" className={ERROR_CLASSES}>
                  {t(errors.position)}
                </p>
              ) : null}
            </div>
          </div>

          <fieldset className="rounded-card border border-[var(--admin-border)] p-4">
            <legend className="px-1 text-meta font-semibold text-[var(--admin-text)]">
              {t("adminStudio.freeAreaLegend")}
            </legend>
            <FreeAreaFields
              idPrefix="module"
              isFreeArea={values.isFreeArea}
              freeAreaUntil={values.freeAreaUntil}
              onIsFreeAreaChange={(checked) =>
                setValues((prev) => ({ ...prev, isFreeArea: checked }))
              }
              onFreeAreaUntilChange={(value) =>
                setValues((prev) => ({ ...prev, freeAreaUntil: value }))
              }
              disabled={saving}
            />
          </fieldset>
        </AdminInlineFormPanel>
      ) : editingExisting ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--admin-border)] px-4 py-3 sm:px-6">
            <p className="min-w-0 truncate text-meta text-[var(--admin-text-muted)]">
              {t("adminStudio.modules.editTitle")}:{" "}
              <span className="font-medium text-[var(--admin-text)]">
                {moduleTitle(module, locale)}
              </span>
            </p>
            <AdminActionButton
              icon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
              label={t("adminStudio.entityTabs.closeCta")}
              tooltip={t("adminStudio.entityTabs.closeCta")}
              variant="outline"
              disabled={saving}
              onClick={onCancel}
              className="min-h-control-sm px-3 text-meta"
            />
          </div>
          {activeTab === "prerequisites" ? (
            <div className="p-4 sm:p-6">
              <PrerequisitesEditor
                entityType="MODULE"
                entityId={module.id}
                locale={locale}
                disabled={saving}
              />
            </div>
          ) : activeTab === "lessons" ? (
            <ModuleLessonsEditor
              module={module}
              lessons={lessonsTab.lessons}
              locale={locale}
              busy={lessonsTab.busy}
              busyLessonId={lessonsTab.busyLessonId}
              onAdd={lessonsTab.onAdd}
              onRemove={lessonsTab.onRemove}
            />
          ) : (
            <div className="p-4 sm:p-6">
              <ContentLinksEditor
                parentType="MODULE"
                parentId={module.id}
                kind={
                  activeTab === "materials"
                    ? "MATERIAL"
                    : activeTab === "lists"
                      ? "EXERCISE_LIST"
                      : "QUIZ"
                }
                locale={locale}
                disabled={saving}
              />
            </div>
          )}
        </>
      ) : null}
    </EntityDetailTabs>
  );
}
