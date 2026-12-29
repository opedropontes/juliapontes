"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { AdminInlineFormPanel } from "@/components/admin/ui";
import type { TeachingContentStatus } from "@/domain/teaching/types";
import {
  moduleStatusLabelKey,
  type ModuleFormErrors,
  type ModuleFormValues,
} from "./modules-helpers";

/** Props do formulário inline de criação/edição de Módulo. */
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
}

const INPUT_CLASSES = "jp-input text-meta";
const ERROR_CLASSES = "text-meta text-[var(--admin-alert)]";
const STATUS_OPTIONS: readonly TeachingContentStatus[] = ["DRAFT", "PUBLISHED", "ARCHIVED"];

/**
 * Formulário inline de criação/edição de Módulo (`/admin/ensino/modulos`, Estúdio IA v2,
 * Fase 6b — `juliapontes#117`): títulos PT/IT, slug opcional, status editorial e ordem, com
 * erros de validação ligados aos campos via `aria-invalid`/`aria-describedby`.
 *
 * @param props Valores iniciais, erros por campo, estado de salvamento e callbacks.
 * @returns `<form>` padrão do Estúdio (`AdminInlineFormPanel`) com os campos do módulo.
 * @throws Nunca lança — apenas dispara `onSubmit`/`onCancel`.
 * @example
 * <ModuleForm editing={false} initialValues={EMPTY_MODULE_FORM} errors={{}} saving={false} onSubmit={handleSubmit} onCancel={closeForm} />
 */
export function ModuleForm({
  editing,
  initialValues,
  errors,
  saving,
  onSubmit,
  onCancel,
}: ModuleFormProps) {
  const t = useTranslations();
  const [values, setValues] = useState<ModuleFormValues>(initialValues);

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
    </AdminInlineFormPanel>
  );
}
