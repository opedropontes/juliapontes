"use client";

import { Pencil, Plus, Save, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import {
  AdminActionButton,
  AdminRestoreButton,
  AdminTitleEditButton,
  AdminTrashToggle,
  ConfirmInlineAction,
  useAdminToast,
} from "@/components/admin/ui";
import type {
  CategoryRecord,
  DisciplineRecord,
  TagRecord,
  TaxonomySnapshot,
} from "@/domain/taxonomy/types";
import {
  flattenCategoryTree,
  wouldCreateCategoryCycle,
} from "@/domain/taxonomy/category-tree";

/** Seção exibida pelo `TaxonomyPanel` (páginas dedicadas mostram só a sua coluna). */
export type TaxonomyPanelSection = "all" | "disciplines" | "categories" | "keywords";

export interface TaxonomyPanelProps {
  readonly disciplines: readonly DisciplineRecord[];
  readonly categories: readonly CategoryRecord[];
  readonly tags: readonly TagRecord[];
  readonly onRefresh: () => Promise<void>;
  /** `all` (padrão) exibe as 3 colunas; páginas dedicadas passam a própria seção. */
  readonly section?: TaxonomyPanelSection;
}

/**
 * Painel de gestão da Taxonomia Compartilhada (Disciplinas, Categorias em árvore e Palavras-chave).
 * Os mesmos cadastros alimentam Artigos, Materiais, Cursos, Perguntas e Listas.
 * Clicar no título de qualquer item abre sua edição no formulário da respectiva coluna.
 */
export function TaxonomyPanel({
  disciplines,
  categories,
  tags,
  onRefresh,
  section = "all",
}: TaxonomyPanelProps) {
  const showDisciplines = section === "all" || section === "disciplines";
  const showCategories = section === "all" || section === "categories";
  const showKeywords = section === "all" || section === "keywords";
  const t = useTranslations("adminStudio.taxonomy");
  const tStudio = useTranslations("adminStudio");
  const { pushToast } = useAdminToast();

  // Disciplina form (criação e edição)
  const [editingDiscId, setEditingDiscId] = useState<string | null>(null);
  const [discNamePt, setDiscNamePt] = useState("");
  const [discNameIt, setDiscNameIt] = useState("");
  const [savingDisc, setSavingDisc] = useState(false);

  // Categoria form (criação e edição)
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catNamePt, setCatNamePt] = useState("");
  const [catNameIt, setCatNameIt] = useState("");
  const [catDiscId, setCatDiscId] = useState("");
  const [catParentId, setCatParentId] = useState("");
  const [savingCat, setSavingCat] = useState(false);

  // Tag form (criação e edição)
  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [tagNamePt, setTagNamePt] = useState("");
  const [tagNameIt, setTagNameIt] = useState("");
  const [savingTag, setSavingTag] = useState(false);

  // Lixeira compartilhada de taxonomia
  const [showTrash, setShowTrash] = useState(false);
  const [loadingTrash, setLoadingTrash] = useState(false);
  const [trashSnapshot, setTrashSnapshot] = useState<TaxonomySnapshot | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  async function loadTrashSnapshot() {
    const res = await fetch("/api/admin/taxonomy?includeDeleted=1", { cache: "no-store" });
    if (res.ok) {
      setTrashSnapshot((await res.json()) as TaxonomySnapshot);
    }
  }

  async function handleToggleTrash() {
    const next = !showTrash;
    setLoadingTrash(true);
    try {
      if (next) {
        setEditingDiscId(null);
        setEditingCatId(null);
        setEditingTagId(null);
        await loadTrashSnapshot();
      } else {
        await onRefresh();
      }
      setShowTrash(next);
    } finally {
      setLoadingTrash(false);
    }
  }

  async function handleRestoreTaxonomy(entityType: "DISCIPLINE" | "CATEGORY" | "TAG", id: string) {
    setRestoringId(id);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType, id }),
      });
      if (res.ok) {
        await Promise.all([loadTrashSnapshot(), onRefresh()]);
        pushToast({ tone: "success", title: tStudio("trash.restoredSuccess") });
      } else {
        pushToast({ tone: "error", title: t("deleteError") });
      }
    } finally {
      setRestoringId(null);
    }
  }

  function openEditDiscipline(d: DisciplineRecord) {
    setEditingDiscId(d.id);
    setDiscNamePt(d.namePt);
    setDiscNameIt(d.nameIt);
  }

  function resetDisciplineForm() {
    setEditingDiscId(null);
    setDiscNamePt("");
    setDiscNameIt("");
  }

  async function handleSaveDiscipline(e: FormEvent) {
    e.preventDefault();
    if (!discNamePt.trim()) return;
    setSavingDisc(true);
    try {
      const url = editingDiscId
        ? `/api/admin/taxonomy/disciplines/${editingDiscId}`
        : "/api/admin/taxonomy/disciplines";
      const res = await fetch(url, {
        method: editingDiscId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          namePt: discNamePt.trim(),
          nameIt: discNameIt.trim() || discNamePt.trim(),
          position: editingDiscId
            ? (disciplines.find((d) => d.id === editingDiscId)?.position ?? 0)
            : disciplines.length + 1,
        }),
      });
      if (res.ok) {
        resetDisciplineForm();
        await onRefresh();
        pushToast({ tone: "success", title: tStudio("savedSuccess") });
      } else {
        pushToast({ tone: "error", title: t("createError") });
      }
    } finally {
      setSavingDisc(false);
    }
  }

  async function handleDeleteDiscipline(id: string) {
    const res = await fetch(`/api/admin/taxonomy/disciplines/${id}`, { method: "DELETE" });
    if (res.ok) {
      if (editingDiscId === id) resetDisciplineForm();
      await onRefresh();
      pushToast({ tone: "success", title: tStudio("deletedSuccess") });
    } else {
      pushToast({ tone: "error", title: t("deleteError") });
    }
  }

  function openEditCategory(cat: CategoryRecord) {
    setEditingCatId(cat.id);
    setCatNamePt(cat.namePt);
    setCatNameIt(cat.nameIt);
    setCatDiscId(cat.disciplineId ?? "");
    setCatParentId(cat.parentId ?? "");
  }

  function resetCategoryForm() {
    setEditingCatId(null);
    setCatNamePt("");
    setCatNameIt("");
    setCatDiscId("");
    setCatParentId("");
  }

  async function handleSaveCategory(e: FormEvent) {
    e.preventDefault();
    if (!catNamePt.trim()) return;
    setSavingCat(true);
    try {
      const url = editingCatId
        ? `/api/admin/taxonomy/categories/${editingCatId}`
        : "/api/admin/taxonomy/categories";
      const res = await fetch(url, {
        method: editingCatId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          namePt: catNamePt.trim(),
          nameIt: catNameIt.trim() || catNamePt.trim(),
          disciplineId: catDiscId || null,
          parentId: catParentId || null,
          position: editingCatId
            ? (categories.find((c) => c.id === editingCatId)?.position ?? 0)
            : categories.length + 1,
        }),
      });
      if (res.ok) {
        resetCategoryForm();
        await onRefresh();
        pushToast({ tone: "success", title: tStudio("savedSuccess") });
      } else {
        const data = (await res.json().catch(() => null)) as {
          error?: { messageKey?: string };
        } | null;
        const cycle = data?.error?.messageKey === "adminStudio.errors.categoryCycle";
        pushToast({ tone: "error", title: cycle ? t("categoryCycleError") : t("createError") });
      }
    } finally {
      setSavingCat(false);
    }
  }

  async function handleDeleteCategory(id: string) {
    const res = await fetch(`/api/admin/taxonomy/categories/${id}`, { method: "DELETE" });
    if (res.ok) {
      if (editingCatId === id) resetCategoryForm();
      await onRefresh();
      pushToast({ tone: "success", title: tStudio("deletedSuccess") });
    } else {
      pushToast({ tone: "error", title: t("deleteError") });
    }
  }

  function openEditTag(tag: TagRecord) {
    setEditingTagId(tag.id);
    setTagNamePt(tag.namePt);
    setTagNameIt(tag.nameIt);
  }

  function resetTagForm() {
    setEditingTagId(null);
    setTagNamePt("");
    setTagNameIt("");
  }

  async function handleSaveTag(e: FormEvent) {
    e.preventDefault();
    if (!tagNamePt.trim()) return;
    setSavingTag(true);
    try {
      const url = editingTagId
        ? `/api/admin/taxonomy/tags/${editingTagId}`
        : "/api/admin/taxonomy/tags";
      const res = await fetch(url, {
        method: editingTagId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          namePt: tagNamePt.trim(),
          nameIt: tagNameIt.trim() || tagNamePt.trim(),
        }),
      });
      if (res.ok) {
        resetTagForm();
        await onRefresh();
        pushToast({ tone: "success", title: tStudio("savedSuccess") });
      } else {
        pushToast({ tone: "error", title: t("createError") });
      }
    } finally {
      setSavingTag(false);
    }
  }

  async function handleDeleteTag(id: string) {
    const res = await fetch(`/api/admin/taxonomy/tags/${id}`, { method: "DELETE" });
    if (res.ok) {
      if (editingTagId === id) resetTagForm();
      await onRefresh();
      pushToast({ tone: "success", title: tStudio("deletedSuccess") });
    } else {
      pushToast({ tone: "error", title: t("deleteError") });
    }
  }

  const disciplineName = (id: string | null) =>
    id ? (disciplines.find((d) => d.id === id)?.namePt ?? t("globalScope")) : t("globalScope");

  const visibleDisciplines = showTrash
    ? (trashSnapshot?.disciplines ?? []).filter((d) => Boolean(d.deletedAt))
    : disciplines;
  const visibleCategories = showTrash
    ? (trashSnapshot?.categories ?? []).filter((c) => Boolean(c.deletedAt))
    : categories;
  const visibleTags = showTrash
    ? (trashSnapshot?.tags ?? []).filter((tg) => Boolean(tg.deletedAt))
    : tags;

  // Hierarquia: mapa id → parentId para filtrar mães inválidas (ciclo) e achatar em ordem de árvore.
  const categoryParentById = new Map(categories.map((c) => [c.id, c.parentId]));
  const categoryParentOf = (id: string) => categoryParentById.get(id) ?? null;
  const selectableParents = categories.filter(
    (c) => !editingCatId || !wouldCreateCategoryCycle(editingCatId, c.id, categoryParentOf),
  );
  const flatCategories = flattenCategoryTree(visibleCategories);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-end">
        <AdminTrashToggle
          showingTrash={showTrash}
          loading={loadingTrash}
          onToggle={() => void handleToggleTrash()}
        />
      </div>

      <div className={`grid grid-cols-1 gap-5 ${section === "all" ? "xl:grid-cols-3" : ""}`}>
        {/* Disciplinas */}
        {showDisciplines ? (
        <section className="jp-bento-card flex flex-col overflow-hidden">
          <div className="border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-4">
            <h2 className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
              {t("disciplinesTitle")}
            </h2>
            <p className="mt-0.5 text-meta text-[var(--admin-text-muted)]">{t("disciplinesSubtitle")}</p>
          </div>

          {!showTrash ? (
            <form
              onSubmit={(e) => void handleSaveDiscipline(e)}
              className="space-y-2.5 border-b border-[var(--admin-border)] p-4"
            >
              <input
                type="text"
                required
                aria-label={t("namePtPlaceholder")}
                placeholder={t("namePtPlaceholder")}
                value={discNamePt}
                onChange={(e) => setDiscNamePt(e.target.value)}
                className="jp-input text-meta"
              />
              <input
                type="text"
                aria-label={t("nameItPlaceholder")}
                placeholder={t("nameItPlaceholder")}
                value={discNameIt}
                onChange={(e) => setDiscNameIt(e.target.value)}
                className="jp-input text-meta"
              />
              <div className="flex gap-2">
                <AdminActionButton
                  type="submit"
                  icon={editingDiscId ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  label={editingDiscId ? tStudio("saveCta") : t("addDisciplineCta")}
                  tooltip={editingDiscId ? tStudio("saveCta") : t("addDisciplineCta")}
                  variant="primary"
                  disabled={savingDisc}
                  className="flex-1"
                />
                {editingDiscId ? (
                  <AdminActionButton
                    icon={<X className="h-3.5 w-3.5" />}
                    label={tStudio("cancelCta")}
                    tooltip={tStudio("cancelCta")}
                    onClick={resetDisciplineForm}
                  />
                ) : null}
              </div>
            </form>
          ) : null}

          <ul className="divide-y divide-[var(--admin-border)]/70">
            {visibleDisciplines.length === 0 ? (
              <li className="px-4 py-6 text-center text-meta text-[var(--admin-text-muted)]">
                {showTrash ? tStudio("trash.emptyTrashTitle") : t("disciplinesSubtitle")}
              </li>
            ) : (
              visibleDisciplines.map((d) => (
                <li
                  key={d.id}
                  className={`flex items-center justify-between gap-2 px-4 py-3 text-meta ${
                    editingDiscId === d.id ? "bg-[var(--admin-accent-soft)]/35" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <AdminTitleEditButton
                      label={d.namePt}
                      editTooltipPrefix={tStudio("editCta")}
                      disabled={showTrash}
                      onClick={() => openEditDiscipline(d)}
                      className="block truncate"
                    />
                    <p className="truncate text-[var(--admin-text-muted)]">{d.nameIt}</p>
                  </div>
                  {showTrash ? (
                    <AdminRestoreButton
                      itemLabel={d.namePt}
                      loading={restoringId === d.id}
                      onRestore={() => void handleRestoreTaxonomy("DISCIPLINE", d.id)}
                    />
                  ) : (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <AdminActionButton
                        icon={<Pencil className="h-3 w-3" />}
                        label={tStudio("editCta")}
                        tooltip={`${tStudio("editCta")}: ${d.namePt}`}
                        onClick={() => openEditDiscipline(d)}
                        className="min-h-control-sm px-2.5 text-meta"
                      />
                      {!d.legacyCode ? (
                        <ConfirmInlineAction
                          triggerLabel={tStudio("deleteCta")}
                          confirmMessage={tStudio("confirmDeleteTitle")}
                          confirmLabel={tStudio("confirmDeleteCta")}
                          cancelLabel={tStudio("cancelCta")}
                          onConfirm={() => handleDeleteDiscipline(d.id)}
                          className="min-h-control-sm px-2.5 text-meta"
                        />
                      ) : (
                        <span className="rounded-pill bg-[var(--admin-surface-muted)] px-2 py-0.5 text-meta font-medium text-[var(--admin-text-muted)]">
                          {t("defaultBadge")}
                        </span>
                      )}
                    </div>
                  )}
                </li>
              ))
            )}
          </ul>
        </section>
        ) : null}

        {/* Categorias */}
        {showCategories ? (
        <section className="jp-bento-card flex flex-col overflow-hidden">
          <div className="border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-4">
            <h2 className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
              {t("categoriesLabel")}
            </h2>
            <p className="mt-0.5 text-meta text-[var(--admin-text-muted)]">{t("categoriesSubtitle")}</p>
          </div>

          {!showTrash ? (
            <form
              onSubmit={(e) => void handleSaveCategory(e)}
              className="space-y-2.5 border-b border-[var(--admin-border)] p-4"
            >
              <input
                type="text"
                required
                aria-label={t("namePtPlaceholder")}
                placeholder={t("namePtPlaceholder")}
                value={catNamePt}
                onChange={(e) => setCatNamePt(e.target.value)}
                className="jp-input text-meta"
              />
              <input
                type="text"
                aria-label={t("nameItPlaceholder")}
                placeholder={t("nameItPlaceholder")}
                value={catNameIt}
                onChange={(e) => setCatNameIt(e.target.value)}
                className="jp-input text-meta"
              />
              <select
                aria-label={t("disciplineLabel")}
                value={catDiscId}
                onChange={(e) => setCatDiscId(e.target.value)}
                className="jp-input text-meta"
              >
                <option value="">{t("globalScope")}</option>
                {disciplines.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.namePt}
                  </option>
                ))}
              </select>
              <select
                aria-label={t("parentCategoryLabel")}
                value={catParentId}
                onChange={(e) => setCatParentId(e.target.value)}
                className="jp-input text-meta"
              >
                <option value="">{t("noParentCategory")}</option>
                {selectableParents.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.namePt}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <AdminActionButton
                  type="submit"
                  icon={editingCatId ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  label={editingCatId ? tStudio("saveCta") : t("addCategoryCta")}
                  tooltip={editingCatId ? tStudio("saveCta") : t("addCategoryCta")}
                  variant="primary"
                  disabled={savingCat}
                  className="flex-1"
                />
                {editingCatId ? (
                  <AdminActionButton
                    icon={<X className="h-3.5 w-3.5" />}
                    label={tStudio("cancelCta")}
                    tooltip={tStudio("cancelCta")}
                    onClick={resetCategoryForm}
                  />
                ) : null}
              </div>
            </form>
          ) : null}

          <ul className="divide-y divide-[var(--admin-border)]/70">
            {flatCategories.length === 0 ? (
              <li className="px-4 py-6 text-center text-meta text-[var(--admin-text-muted)]">
                {showTrash ? tStudio("trash.emptyTrashTitle") : t("emptyCategories")}
              </li>
            ) : (
              flatCategories.map(({ category: cat, depth }) => (
                <li
                  key={cat.id}
                  style={{ paddingLeft: `${16 + depth * 20}px` }}
                  className={`flex items-center justify-between gap-2 py-3 pr-4 text-meta ${
                    editingCatId === cat.id ? "bg-[var(--admin-accent-soft)]/35" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      {depth > 0 ? (
                        <span aria-hidden="true" className="shrink-0 text-[var(--admin-text-muted)]">
                          ↳
                        </span>
                      ) : null}
                      <AdminTitleEditButton
                        label={cat.namePt}
                        editTooltipPrefix={tStudio("editCta")}
                        disabled={showTrash}
                        onClick={() => openEditCategory(cat)}
                        className="block truncate"
                      />
                    </div>
                    <p className="truncate text-[var(--admin-text-muted)]">
                      {disciplineName(cat.disciplineId)} · {cat.nameIt}
                    </p>
                  </div>
                  {showTrash ? (
                    <AdminRestoreButton
                      itemLabel={cat.namePt}
                      loading={restoringId === cat.id}
                      onRestore={() => void handleRestoreTaxonomy("CATEGORY", cat.id)}
                    />
                  ) : (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <AdminActionButton
                        icon={<Pencil className="h-3 w-3" />}
                        label={tStudio("editCta")}
                        tooltip={`${tStudio("editCta")}: ${cat.namePt}`}
                        onClick={() => openEditCategory(cat)}
                        className="min-h-control-sm px-2.5 text-meta"
                      />
                      <ConfirmInlineAction
                        triggerLabel={tStudio("deleteCta")}
                        confirmMessage={tStudio("confirmDeleteTitle")}
                        confirmLabel={tStudio("confirmDeleteCta")}
                        cancelLabel={tStudio("cancelCta")}
                        onConfirm={() => handleDeleteCategory(cat.id)}
                        className="min-h-control-sm px-2.5 text-meta"
                      />
                    </div>
                  )}
                </li>
              ))
            )}
          </ul>
        </section>
        ) : null}

        {/* Palavras-chave */}
        {showKeywords ? (
        <section className="jp-bento-card flex flex-col overflow-hidden">
          <div className="border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-4">
            <h2 className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
              {t("tagsLabel")}
            </h2>
            <p className="mt-0.5 text-meta text-[var(--admin-text-muted)]">{t("tagsSubtitle")}</p>
          </div>

          {!showTrash ? (
            <form
              onSubmit={(e) => void handleSaveTag(e)}
              className="space-y-2.5 border-b border-[var(--admin-border)] p-4"
            >
              <input
                type="text"
                required
                aria-label={t("quickTagPlaceholder")}
                placeholder={t("quickTagPlaceholder")}
                value={tagNamePt}
                onChange={(e) => setTagNamePt(e.target.value)}
                className="jp-input text-meta"
              />
              <input
                type="text"
                aria-label={t("nameItPlaceholder")}
                placeholder={t("nameItPlaceholder")}
                value={tagNameIt}
                onChange={(e) => setTagNameIt(e.target.value)}
                className="jp-input text-meta"
              />
              <div className="flex gap-2">
                <AdminActionButton
                  type="submit"
                  icon={editingTagId ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  label={editingTagId ? tStudio("saveCta") : t("addTagCta")}
                  tooltip={editingTagId ? tStudio("saveCta") : t("addTagCta")}
                  variant="primary"
                  disabled={savingTag}
                  className="flex-1"
                />
                {editingTagId ? (
                  <AdminActionButton
                    icon={<X className="h-3.5 w-3.5" />}
                    label={tStudio("cancelCta")}
                    tooltip={tStudio("cancelCta")}
                    onClick={resetTagForm}
                  />
                ) : null}
              </div>
            </form>
          ) : null}

          <ul className="divide-y divide-[var(--admin-border)]/70">
            {visibleTags.length === 0 ? (
              <li className="px-4 py-6 text-center text-meta text-[var(--admin-text-muted)]">
                {showTrash ? tStudio("trash.emptyTrashTitle") : t("emptyTags")}
              </li>
            ) : (
              visibleTags.map((tag) => (
                <li
                  key={tag.id}
                  className={`flex items-center justify-between gap-2 px-4 py-3 text-meta ${
                    editingTagId === tag.id ? "bg-[var(--admin-accent-soft)]/35" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <AdminTitleEditButton
                      label={`#${tag.namePt}`}
                      editTooltipPrefix={tStudio("editCta")}
                      disabled={showTrash}
                      onClick={() => openEditTag(tag)}
                      className="block truncate"
                    />
                    <p className="truncate text-[var(--admin-text-muted)]">{tag.nameIt}</p>
                  </div>
                  {showTrash ? (
                    <AdminRestoreButton
                      itemLabel={tag.namePt}
                      loading={restoringId === tag.id}
                      onRestore={() => void handleRestoreTaxonomy("TAG", tag.id)}
                    />
                  ) : (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <AdminActionButton
                        icon={<Pencil className="h-3 w-3" />}
                        label={tStudio("editCta")}
                        tooltip={`${tStudio("editCta")}: #${tag.namePt}`}
                        onClick={() => openEditTag(tag)}
                        className="min-h-control-sm px-2.5 text-meta"
                      />
                      <ConfirmInlineAction
                        triggerLabel={tStudio("deleteCta")}
                        confirmMessage={tStudio("confirmDeleteTitle")}
                        confirmLabel={tStudio("confirmDeleteCta")}
                        cancelLabel={tStudio("cancelCta")}
                        onConfirm={() => handleDeleteTag(tag.id)}
                        className="min-h-control-sm px-2.5 text-meta"
                      />
                    </div>
                  )}
                </li>
              ))
            )}
          </ul>
        </section>
        ) : null}
      </div>
    </div>
  );
}
