"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { AdminActionButton, AdminInlineFormPanel, FreeAreaFields } from "@/components/admin/ui";
import type { AdminSellableOption } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { ContentLinksEditor } from "./ContentLinksEditor";
import { EntityDetailTabs, type EntityDetailTab } from "./EntityDetailTabs";
import { FormationCoursesEditor } from "./FormationCoursesEditor";
import {
  formationDetailTabs,
  formationTitle,
  isFormationDetailTabId,
  type FormationDetailTabId,
  type FormationFormErrors,
  type FormationFormValues,
  type FormationPanelRecord,
} from "./formations-helpers";
import { PrerequisitesEditor } from "./PrerequisitesEditor";

/** Catálogo e callbacks da aba Cursos do formulário de Formação. */
export interface FormationFormCoursesTab {
  /** Catálogo completo de cursos para o seletor de vínculo. */
  readonly courses: readonly AdminSellableOption[];
  /** `true` enquanto alguma ação da formação está em andamento. */
  readonly busy: boolean;
  /** Id do curso com ação em andamento, se houver. */
  readonly busyCourseId: string | null;
  /** Vincula um curso à formação. */
  readonly onAdd: (courseId: string) => void;
  /** Desvincula um curso da formação. */
  readonly onRemove: (courseId: string) => void;
  /** Move um curso uma posição (`-1` sobe, `+1` desce). */
  readonly onMove: (courseId: string, direction: -1 | 1) => void;
}

/** Props do formulário de criação/edição de Formação (com abas de detalhe na edição). */
export interface FormationFormProps {
  /** `true` quando edita uma formação existente (altera o título do painel). */
  readonly editing: boolean;
  /** Valores iniciais dos inputs (formação em edição ou `EMPTY_FORMATION_FORM`). */
  readonly initialValues: FormationFormValues;
  /** Erros de validação por campo: campo → chave i18n. */
  readonly errors: FormationFormErrors;
  /** Desabilita os botões enquanto a API salva. */
  readonly saving: boolean;
  /** Recebe os valores crus do formulário no envio (o painel valida e chama a API). */
  readonly onSubmit: (values: FormationFormValues) => void;
  /** Fecha o formulário sem salvar. */
  readonly onCancel: () => void;
  /** Formação existente em edição (habilita as 6 abas); `null` ao criar (só `Dados`). */
  readonly formation: FormationPanelRecord | null;
  /** Idioma da interface (`pt` | `it`), usado nos editores das abas de relação. */
  readonly locale: SupportedLocale;
  /** Catálogo e callbacks da aba Cursos. */
  readonly coursesTab: FormationFormCoursesTab;
  /** Aba inicial (padrão `data`; útil em testes/deep-link). */
  readonly initialTab?: FormationDetailTabId;
}

const INPUT_CLASSES = "jp-input text-meta";
const ERROR_CLASSES = "text-meta text-[var(--admin-alert)]";

/**
 * Formulário de criação/edição de Formação (`/admin/ensino/formacoes`, Estúdio IA v2 6b —
 * `juliapontes#117` — e v3 Fase E1 — `juliapontes#125`): ao editar, usa `EntityDetailTabs` com
 * as abas `Dados` (slug, ordem e traduções PT/IT com erros ligados aos campos via
 * `aria-invalid`/`aria-describedby`), `Pré-requisitos` (`PrerequisitesEditor`), `Cursos`
 * (`FormationCoursesEditor`), `Materiais de Apoio`, `Listas de Exercícios` e `Quizzes`
 * (`ContentLinksEditor`). Ao criar, só a aba `Dados` fica ativa e as abas de relação ficam
 * desabilitadas com a dica de salvar o item; as abas de relação gravam na hora e a aba ativa
 * é preservada nos recarregamentos do registro.
 *
 * @param props Valores iniciais, erros por campo, estado de salvamento, formação em edição, locale, aba Cursos e callbacks.
 * @returns Abas de detalhe + `<form>` padrão do Estúdio (`AdminInlineFormPanel`) na aba Dados.
 * @throws Nunca lança — apenas dispara `onSubmit`/`onCancel` e os callbacks da aba Cursos.
 * @example
 * <FormationForm editing={false} formation={null} initialValues={EMPTY_FORMATION_FORM} errors={{}} saving={false} locale="pt" coursesTab={coursesTab} onSubmit={handleSubmit} onCancel={closeForm} />
 */
export function FormationForm({
  editing,
  initialValues,
  errors,
  saving,
  onSubmit,
  onCancel,
  formation,
  locale,
  coursesTab,
  initialTab = "data",
}: FormationFormProps) {
  const t = useTranslations();
  const [values, setValues] = useState<FormationFormValues>(initialValues);
  const [activeTab, setActiveTab] = useState<FormationDetailTabId>(initialTab);
  const saveFirstHint = t("adminStudio.entityTabs.saveFirstHint");
  const tabs: readonly EntityDetailTab[] = formationDetailTabs({
    editing: formation !== null,
    labelFor: (id) => t(`adminStudio.entityTabs.${id}`),
    saveFirstHint,
  });
  const editingExisting = formation !== null && activeTab !== "data";

  const update =
    (field: keyof FormationFormValues) =>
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
        if (isFormationDetailTabId(id)) setActiveTab(id);
      }}
      hint={formation === null ? saveFirstHint : undefined}
    >
      {formation === null || activeTab === "data" ? (
        <AdminInlineFormPanel
          title={
            editing ? t("adminStudio.formations.editTitle") : t("adminStudio.formations.newTitle")
          }
          subtitle={t("adminStudio.formations.formSubtitle")}
          onSubmit={handleSubmit}
          onCancel={onCancel}
          cancelLabel={t("adminStudio.cancelCta")}
          submitLabel={t("adminStudio.saveCta")}
          savingLabel={t("adminStudio.savingCta")}
          saving={saving}
          noValidate
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_140px]">
            <div className="flex flex-col gap-1">
              <label htmlFor="formation-slug" className="text-meta font-medium text-[var(--admin-text)]">
                {t("adminStudio.slugLabel")}
              </label>
              <input
                id="formation-slug"
                type="text"
                required
                value={values.slug}
                onChange={update("slug")}
                aria-invalid={Boolean(errors.slug)}
                aria-describedby={errors.slug ? "formation-slug-error" : undefined}
                placeholder={t("adminStudio.formations.slugPlaceholder")}
                className={INPUT_CLASSES}
              />
              {errors.slug ? (
                <p id="formation-slug-error" role="alert" className={ERROR_CLASSES}>
                  {t(errors.slug)}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="formation-position" className="text-meta font-medium text-[var(--admin-text)]">
                {t("adminStudio.formations.positionLabel")}
              </label>
              <input
                id="formation-position"
                type="number"
                min={0}
                max={999}
                step={1}
                value={values.position}
                onChange={update("position")}
                aria-invalid={Boolean(errors.position)}
                aria-describedby={errors.position ? "formation-position-error" : undefined}
                className={INPUT_CLASSES}
              />
              {errors.position ? (
                <p id="formation-position-error" role="alert" className={ERROR_CLASSES}>
                  {t(errors.position)}
                </p>
              ) : null}
            </div>
          </div>

          <fieldset className="rounded-card border border-[var(--admin-border)] p-4">
            <legend className="px-1 text-meta font-semibold text-[var(--admin-text)]">
              {t("adminStudio.formations.ptSection")}
            </legend>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="formation-pt-title" className="text-meta font-medium text-[var(--admin-text)]">
                  {t("adminStudio.formations.titleLabelPt")}
                </label>
                <input
                  id="formation-pt-title"
                  type="text"
                  value={values.titlePt}
                  onChange={update("titlePt")}
                  aria-invalid={Boolean(errors.pt)}
                  aria-describedby={errors.pt ? "formation-pt-error" : undefined}
                  className={INPUT_CLASSES}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="formation-pt-summary" className="text-meta font-medium text-[var(--admin-text)]">
                  {t("adminStudio.formations.summaryLabelPt")}
                </label>
                <textarea
                  id="formation-pt-summary"
                  rows={2}
                  value={values.summaryPt}
                  onChange={update("summaryPt")}
                  aria-invalid={Boolean(errors.pt)}
                  aria-describedby={errors.pt ? "formation-pt-error" : undefined}
                  className={INPUT_CLASSES}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="formation-pt-description" className="text-meta font-medium text-[var(--admin-text)]">
                  {t("adminStudio.formations.descriptionLabelPt")}
                </label>
                <textarea
                  id="formation-pt-description"
                  rows={4}
                  value={values.descriptionPt}
                  onChange={update("descriptionPt")}
                  aria-invalid={Boolean(errors.pt)}
                  aria-describedby={errors.pt ? "formation-pt-error" : undefined}
                  className={INPUT_CLASSES}
                />
              </div>
              {errors.pt ? (
                <p id="formation-pt-error" role="alert" className={ERROR_CLASSES}>
                  {t(errors.pt)}
                </p>
              ) : null}
            </div>
          </fieldset>

          <fieldset className="rounded-card border border-[var(--admin-border)] p-4">
            <legend className="px-1 text-meta font-semibold text-[var(--admin-text)]">
              {t("adminStudio.formations.itSection")}
            </legend>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="formation-it-title" className="text-meta font-medium text-[var(--admin-text)]">
                  {t("adminStudio.formations.titleLabelIt")}
                </label>
                <input
                  id="formation-it-title"
                  type="text"
                  value={values.titleIt}
                  onChange={update("titleIt")}
                  aria-invalid={Boolean(errors.it)}
                  aria-describedby={errors.it ? "formation-it-error" : undefined}
                  className={INPUT_CLASSES}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="formation-it-summary" className="text-meta font-medium text-[var(--admin-text)]">
                  {t("adminStudio.formations.summaryLabelIt")}
                </label>
                <textarea
                  id="formation-it-summary"
                  rows={2}
                  value={values.summaryIt}
                  onChange={update("summaryIt")}
                  aria-invalid={Boolean(errors.it)}
                  aria-describedby={errors.it ? "formation-it-error" : undefined}
                  className={INPUT_CLASSES}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="formation-it-description" className="text-meta font-medium text-[var(--admin-text)]">
                  {t("adminStudio.formations.descriptionLabelIt")}
                </label>
                <textarea
                  id="formation-it-description"
                  rows={4}
                  value={values.descriptionIt}
                  onChange={update("descriptionIt")}
                  aria-invalid={Boolean(errors.it)}
                  aria-describedby={errors.it ? "formation-it-error" : undefined}
                  className={INPUT_CLASSES}
                />
              </div>
              {errors.it ? (
                <p id="formation-it-error" role="alert" className={ERROR_CLASSES}>
                  {t(errors.it)}
                </p>
              ) : null}
            </div>
          </fieldset>

          <fieldset className="rounded-card border border-[var(--admin-border)] p-4">
            <legend className="px-1 text-meta font-semibold text-[var(--admin-text)]">
              {t("adminStudio.freeAreaLegend")}
            </legend>
            <FreeAreaFields
              idPrefix="formation"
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

          {errors.translations ? (
            <p role="alert" className={ERROR_CLASSES}>
              {t(errors.translations)}
            </p>
          ) : null}
        </AdminInlineFormPanel>
      ) : editingExisting ? (
        <>
          <div
            className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6 ${
              activeTab === "courses" ? "" : "border-b border-[var(--admin-border)]"
            }`}
          >
            <p className="min-w-0 truncate text-meta text-[var(--admin-text-muted)]">
              {t("adminStudio.formations.editTitle")}:{" "}
              <span className="font-medium text-[var(--admin-text)]">
                {formationTitle(formation, locale)}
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
                entityType="FORMATION"
                entityId={formation.id}
                locale={locale}
                disabled={saving}
              />
            </div>
          ) : activeTab === "courses" ? (
            <FormationCoursesEditor
              formation={formation}
              courses={coursesTab.courses}
              locale={locale}
              busy={coursesTab.busy}
              busyCourseId={coursesTab.busyCourseId}
              onAdd={coursesTab.onAdd}
              onRemove={coursesTab.onRemove}
              onMove={coursesTab.onMove}
            />
          ) : (
            <div className="p-4 sm:p-6">
              <ContentLinksEditor
                parentType="FORMATION"
                parentId={formation.id}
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
