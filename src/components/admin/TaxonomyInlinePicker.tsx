"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { useAdminToast } from "@/components/admin/ui";
import type { CategoryRecord, DisciplineRecord, TagRecord } from "@/domain/taxonomy/types";

export interface TaxonomyInlinePickerProps {
  readonly disciplines: readonly DisciplineRecord[];
  readonly categories: readonly CategoryRecord[];
  readonly tags: readonly TagRecord[];
  readonly selectedDisciplineId: string | null;
  readonly selectedCategoryIds: readonly string[];
  readonly selectedTagIds: readonly string[];
  readonly onDisciplineChange: (id: string | null) => void;
  readonly onCategoryIdsChange: (ids: readonly string[]) => void;
  readonly onTagIdsChange: (ids: readonly string[]) => void;
  readonly onTagCreated: (tag: TagRecord) => void;
  readonly onCategoryCreated?: (category: CategoryRecord) => void;
}

/**
 * Seletor reutilizável de Disciplina, Categorias (globais + da disciplina selecionada)
 * e Palavras-chave com criação rápida inline (`+ Nova`).
 * Compartilhado entre Blog, Materiais de Apoio, Cursos, Perguntas e Listas.
 */
export function TaxonomyInlinePicker({
  disciplines,
  categories,
  tags,
  selectedDisciplineId,
  selectedCategoryIds,
  selectedTagIds,
  onDisciplineChange,
  onCategoryIdsChange,
  onTagIdsChange,
  onTagCreated,
  onCategoryCreated,
}: TaxonomyInlinePickerProps) {
  const t = useTranslations("adminStudio.taxonomy");
  const { pushToast } = useAdminToast();
  const [newTagName, setNewTagName] = useState("");
  const [creatingTag, setCreatingTag] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [creatingCat, setCreatingCat] = useState(false);

  const visibleCategories = useMemo(() => {
    return categories.filter(
      (c) => c.disciplineId === null || !selectedDisciplineId || c.disciplineId === selectedDisciplineId,
    );
  }, [categories, selectedDisciplineId]);

  function toggleCategory(id: string) {
    if (selectedCategoryIds.includes(id)) {
      onCategoryIdsChange(selectedCategoryIds.filter((c) => c !== id));
    } else {
      onCategoryIdsChange([...selectedCategoryIds, id]);
    }
  }

  function toggleTag(id: string) {
    if (selectedTagIds.includes(id)) {
      onTagIdsChange(selectedTagIds.filter((tg) => tg !== id));
    } else {
      onTagIdsChange([...selectedTagIds, id]);
    }
  }

  async function handleQuickCreateTag() {
    const clean = newTagName.trim();
    if (!clean) return;
    setCreatingTag(true);
    try {
      const res = await fetch("/api/admin/taxonomy/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ namePt: clean, nameIt: clean }),
      });
      const data = (await res.json()) as { tag?: TagRecord };
      if (res.ok && data.tag) {
        onTagCreated(data.tag);
        if (!selectedTagIds.includes(data.tag.id)) {
          onTagIdsChange([...selectedTagIds, data.tag.id]);
        }
        setNewTagName("");
      } else {
        pushToast({ tone: "error", title: t("createError") });
      }
    } finally {
      setCreatingTag(false);
    }
  }

  async function handleQuickCreateCategory() {
    const clean = newCatName.trim();
    if (!clean) return;
    setCreatingCat(true);
    try {
      const res = await fetch("/api/admin/taxonomy/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          namePt: clean,
          nameIt: clean,
          disciplineId: selectedDisciplineId ?? null,
        }),
      });
      const data = (await res.json()) as { category?: CategoryRecord };
      if (res.ok && data.category) {
        onCategoryCreated?.(data.category);
        if (!selectedCategoryIds.includes(data.category.id)) {
          onCategoryIdsChange([...selectedCategoryIds, data.category.id]);
        }
        setNewCatName("");
      } else {
        pushToast({ tone: "error", title: t("createError") });
      }
    } finally {
      setCreatingCat(false);
    }
  }

  return (
    <div className="space-y-3.5">
      {/* Disciplina */}
      <div className="flex flex-col gap-1">
        <label htmlFor="tax-discipline" className="text-meta font-medium text-[var(--admin-text)]">
          {t("disciplineLabel")}
        </label>
        <select
          id="tax-discipline"
          value={selectedDisciplineId ?? ""}
          onChange={(e) => onDisciplineChange(e.target.value || null)}
          className="jp-input text-meta"
        >
          <option value="">{t("disciplineSelectPlaceholder")}</option>
          {disciplines.map((d) => (
            <option key={d.id} value={d.id}>
              {d.namePt}
            </option>
          ))}
        </select>
      </div>

      {/* Categorias */}
      <div className="space-y-1.5">
        <p className="text-meta font-medium text-[var(--admin-text)]">{t("categoriesLabel")}</p>
        {visibleCategories.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {visibleCategories.map((cat) => {
              const active = selectedCategoryIds.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleCategory(cat.id)}
                  className={`cursor-pointer rounded-pill border px-2.5 py-1 text-meta font-medium transition-colors ${
                    active
                      ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                      : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                  }`}
                >
                  {cat.namePt}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-meta text-[var(--admin-text-muted)]">{t("emptyCategories")}</p>
        )}
        {onCategoryCreated ? (
          <div className="flex gap-1.5 pt-1">
            <input
              type="text"
              placeholder={t("quickCategoryPlaceholder")}
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleQuickCreateCategory();
                }
              }}
              className="jp-input py-1 text-meta"
            />
            <button
              type="button"
              disabled={creatingCat || !newCatName.trim()}
              onClick={() => void handleQuickCreateCategory()}
              aria-label={t("quickAddCategory")}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2 text-meta text-[var(--admin-text)] hover:bg-[var(--admin-surface-muted)] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>

      {/* Palavras-chave */}
      <div className="space-y-1.5">
        <p className="text-meta font-medium text-[var(--admin-text)]">{t("tagsLabel")}</p>
        {tags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag) => {
              const active = selectedTagIds.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleTag(tag.id)}
                  className={`cursor-pointer rounded-pill border px-2.5 py-1 text-meta font-medium transition-colors ${
                    active
                      ? "border-[var(--admin-positive)] bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                      : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                  }`}
                >
                  #{tag.namePt}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-meta text-[var(--admin-text-muted)]">{t("emptyTags")}</p>
        )}
        <div className="flex gap-1.5 pt-1">
          <input
            type="text"
            placeholder={t("quickTagPlaceholder")}
            value={newTagName}
            onChange={(e) => setNewTagName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleQuickCreateTag();
              }
            }}
            className="jp-input py-1 text-meta"
          />
          <button
            type="button"
            disabled={creatingTag || !newTagName.trim()}
            onClick={() => void handleQuickCreateTag()}
            aria-label={t("quickAddTag")}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2 text-meta text-[var(--admin-text)] hover:bg-[var(--admin-surface-muted)] disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
