"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import {
  buildCategorySelectOptions,
  categoryIndentClass,
  taxonomyLabel,
  toggleSelectedId,
} from "@/components/admin/taxonomy-multi-helpers";
import type { SupportedLocale } from "@/domain/identity/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";

export interface TaxonomyMultiPickerProps {
  /** Prefixo único dos `id` dos checkboxes (ex.: `"prod-taxonomy"`), para `<label htmlFor>`. */
  readonly idPrefix: string;
  /** Idioma da interface (`pt` | `it`) — define os nomes exibidos dos itens de taxonomia. */
  readonly locale: SupportedLocale;
  /** Snapshot de taxonomia (disciplinas, categorias em árvore e palavras-chave). */
  readonly taxonomy: TaxonomySnapshot;
  readonly selectedCategoryIds: readonly string[];
  readonly selectedDisciplineIds: readonly string[];
  readonly selectedTagIds: readonly string[];
  readonly onCategoryIdsChange: (ids: readonly string[]) => void;
  readonly onDisciplineIdsChange: (ids: readonly string[]) => void;
  readonly onTagIdsChange: (ids: readonly string[]) => void;
  /** Desabilita todos os checkboxes (ex.: durante salvamento). */
  readonly disabled?: boolean;
}

const CHECKBOX_CLASS = "h-4 w-4 shrink-0 accent-[var(--admin-accent)]";
const LABEL_CLASS =
  "flex cursor-pointer items-center gap-2 rounded-control px-1.5 py-1 text-meta text-[var(--admin-text)] hover:bg-[var(--admin-surface-muted)]";

/**
 * Seletor múltiplo reutilizável de **Disciplinas**, **Categorias** (árvore da Fase 3, com
 * indentação por profundidade) e **Palavras-chave** (Estúdio IA v2, fase 6b — `juliapontes#117`).
 *
 * Cada grupo é um `<fieldset>` com `<legend>` e checkboxes nativos (acessíveis por teclado e
 * leitor de tela); o estado é controlado pelo pai via `selected*Ids` + `on*Change` (a ordem de
 * seleção é preservada). Substitui o `TaxonomyInlinePicker` (disciplina única) nos formulários
 * que passam a gravar taxonomia N-N.
 *
 * @param props Prefixo de ids, locale, snapshot de taxonomia, seleção atual e callbacks de mudança.
 * @returns Três fieldsets com os seletores múltiplos (ou orientação quando a lista está vazia).
 * @throws Nunca lança.
 * @example
 * <TaxonomyMultiPicker
 *   idPrefix="prod-taxonomy"
 *   locale="pt"
 *   taxonomy={taxonomy}
 *   selectedCategoryIds={categoryIds}
 *   selectedDisciplineIds={disciplineIds}
 *   selectedTagIds={tagIds}
 *   onCategoryIdsChange={setCategoryIds}
 *   onDisciplineIdsChange={setDisciplineIds}
 *   onTagIdsChange={setTagIds}
 * />
 */
export function TaxonomyMultiPicker({
  idPrefix,
  locale,
  taxonomy,
  selectedCategoryIds,
  selectedDisciplineIds,
  selectedTagIds,
  onCategoryIdsChange,
  onDisciplineIdsChange,
  onTagIdsChange,
  disabled = false,
}: TaxonomyMultiPickerProps) {
  const t = useTranslations("adminStudio.taxonomy");

  const categoryOptions = useMemo(
    () => buildCategorySelectOptions(taxonomy.categories, locale),
    [taxonomy.categories, locale],
  );
  const selectedCategories = useMemo(
    () => new Set(selectedCategoryIds),
    [selectedCategoryIds],
  );
  const selectedDisciplines = useMemo(
    () => new Set(selectedDisciplineIds),
    [selectedDisciplineIds],
  );
  const selectedTags = useMemo(() => new Set(selectedTagIds), [selectedTagIds]);

  return (
    <div className="space-y-4">
      <fieldset className="space-y-1.5" disabled={disabled}>
        <legend className="text-meta font-semibold text-[var(--admin-text)]">
          {t("disciplinesTitle")}
        </legend>
        {taxonomy.disciplines.length > 0 ? (
          <ul className="grid grid-cols-1 gap-0.5 sm:grid-cols-2">
            {taxonomy.disciplines.map((discipline) => {
              const id = `${idPrefix}-discipline-${discipline.id}`;
              return (
                <li key={discipline.id}>
                  <label htmlFor={id} className={LABEL_CLASS}>
                    <input
                      id={id}
                      type="checkbox"
                      checked={selectedDisciplines.has(discipline.id)}
                      onChange={() =>
                        onDisciplineIdsChange(toggleSelectedId(selectedDisciplineIds, discipline.id))
                      }
                      className={CHECKBOX_CLASS}
                    />
                    <span>{taxonomyLabel(discipline.namePt, discipline.nameIt, locale)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-meta text-[var(--admin-text-muted)]">{t("emptyDisciplines")}</p>
        )}
      </fieldset>

      <fieldset className="space-y-1.5" disabled={disabled}>
        <legend className="text-meta font-semibold text-[var(--admin-text)]">
          {t("categoriesLabel")}
        </legend>
        {categoryOptions.length > 0 ? (
          <ul className="space-y-0.5">
            {categoryOptions.map((option) => {
              const id = `${idPrefix}-category-${option.id}`;
              return (
                <li key={option.id} className={categoryIndentClass(option.depth)}>
                  <label htmlFor={id} className={LABEL_CLASS}>
                    <input
                      id={id}
                      type="checkbox"
                      checked={selectedCategories.has(option.id)}
                      onChange={() =>
                        onCategoryIdsChange(toggleSelectedId(selectedCategoryIds, option.id))
                      }
                      className={CHECKBOX_CLASS}
                    />
                    <span>{option.label}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-meta text-[var(--admin-text-muted)]">{t("emptyCategories")}</p>
        )}
      </fieldset>

      <fieldset className="space-y-1.5" disabled={disabled}>
        <legend className="text-meta font-semibold text-[var(--admin-text)]">
          {t("tagsLabel")}
        </legend>
        {taxonomy.tags.length > 0 ? (
          <ul className="flex flex-wrap gap-1">
            {taxonomy.tags.map((tag) => {
              const id = `${idPrefix}-tag-${tag.id}`;
              return (
                <li key={tag.id}>
                  <label htmlFor={id} className={LABEL_CLASS}>
                    <input
                      id={id}
                      type="checkbox"
                      checked={selectedTags.has(tag.id)}
                      onChange={() => onTagIdsChange(toggleSelectedId(selectedTagIds, tag.id))}
                      className={CHECKBOX_CLASS}
                    />
                    <span>#{taxonomyLabel(tag.namePt, tag.nameIt, locale)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-meta text-[var(--admin-text-muted)]">{t("emptyTags")}</p>
        )}
      </fieldset>
    </div>
  );
}
