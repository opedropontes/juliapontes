"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { AdminInlineFormPanel } from "@/components/admin/ui";
import type { FormationFormErrors, FormationFormValues } from "./formations-helpers";

/** Props do formulário inline de criação/edição de Formação. */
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
}

const INPUT_CLASSES = "jp-input text-meta";
const ERROR_CLASSES = "text-meta text-[var(--admin-alert)]";

/**
 * Formulário inline de criação/edição de Formação (`/admin/ensino/formacoes`, Estúdio IA v2,
 * Fase 6b — `juliapontes#117`): slug, ordem e traduções PT/IT (título, resumo e descrição) com
 * erros de validação ligados aos campos via `aria-invalid`/`aria-describedby`.
 *
 * @param props Valores iniciais, erros por campo, estado de salvamento e callbacks.
 * @returns `<form>` padrão do Estúdio (`AdminInlineFormPanel`) com os campos PT/IT.
 * @throws Nunca lança — apenas dispara `onSubmit`/`onCancel`.
 * @example
 * <FormationForm editing={false} initialValues={EMPTY_FORMATION_FORM} errors={{}} saving={false} onSubmit={handleSubmit} onCancel={closeForm} />
 */
export function FormationForm({
  editing,
  initialValues,
  errors,
  saving,
  onSubmit,
  onCancel,
}: FormationFormProps) {
  const t = useTranslations();
  const [values, setValues] = useState<FormationFormValues>(initialValues);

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
    <AdminInlineFormPanel
      title={editing ? t("adminStudio.formations.editTitle") : t("adminStudio.formations.newTitle")}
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

      {errors.translations ? (
        <p role="alert" className={ERROR_CLASSES}>
          {t(errors.translations)}
        </p>
      ) : null}
    </AdminInlineFormPanel>
  );
}
