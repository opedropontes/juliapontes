"use client";

import { EditorialTiptapEditor } from "@/components/admin/EditorialTiptapEditor";
import { SideDrawer } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import type { ContentStatus } from "@/domain/content/types";
import {
  PAGE_SLUG_PATTERN,
  type PageDraft,
  type PageFieldKey,
  type PageTranslationDraft,
} from "./types";

export interface PageEditorDrawerProps {
  readonly draft: PageDraft;
  readonly saving: boolean;
  readonly onChange: (next: PageDraft) => void;
  readonly onClose: () => void;
  readonly onSave: (draft: PageDraft) => void | Promise<void>;
}

/**
 * Drawer lateral de criação/edição de página institucional: slug único, status editorial,
 * abas PT/IT com título, resumo, SEO e editor rico (Tiptap — mesmo renderer do blog).
 * Valida o contrato no cliente antes de enviar (`slug`, título ≥ 2, resumo ≥ 10, ≥ 1 idioma).
 *
 * @param props Draft atual, estado de salvamento e handlers de mudança/fechamento/salvamento.
 * @returns `SideDrawer` com o formulário da página.
 * @throws Nunca lança — falhas de API são tratadas pelo orquestrador (`PagesStudioClient`).
 * @example
 * <PageEditorDrawer draft={draft} saving={saving} onChange={setDraft} onClose={close} onSave={save} />
 */
export function PageEditorDrawer({
  draft,
  saving,
  onChange,
  onClose,
  onSave,
}: PageEditorDrawerProps) {
  const t = useTranslations("adminStudio.pages");
  const tStudio = useTranslations("adminStudio");
  const [activeLocale, setActiveLocale] = useState<"pt" | "it">("pt");
  const [errors, setErrors] = useState<Partial<Record<PageFieldKey, string>>>({});

  const activeTr = draft[activeLocale];
  const titleErrorKey: PageFieldKey = activeLocale === "pt" ? "ptTitle" : "itTitle";
  const summaryErrorKey: PageFieldKey = activeLocale === "pt" ? "ptSummary" : "itSummary";

  function clearError(key: PageFieldKey) {
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function updateTranslation(patch: Partial<PageTranslationDraft>) {
    onChange(
      activeLocale === "pt"
        ? { ...draft, pt: { ...draft.pt, ...patch } }
        : { ...draft, it: { ...draft.it, ...patch } },
    );
  }

  function validate(): Partial<Record<PageFieldKey, string>> {
    const next: Partial<Record<PageFieldKey, string>> = {};
    const slug = draft.slug.trim();
    if (slug.length < 2 || slug.length > 100 || !PAGE_SLUG_PATTERN.test(slug)) {
      next.slug = t("slugInvalid");
    }
    const checkTranslation = (tr: PageTranslationDraft, prefix: "pt" | "it"): boolean => {
      const started = Boolean(tr.title.trim() || tr.summary.trim() || tr.richContent);
      if (!started) return false;
      if (tr.title.trim().length < 2) next[`${prefix}Title`] = t("titleRequired");
      if (tr.summary.trim().length < 10) next[`${prefix}Summary`] = t("summaryRequired");
      return true;
    };
    const hasPt = checkTranslation(draft.pt, "pt");
    const hasIt = checkTranslation(draft.it, "it");
    if (!hasPt && !hasIt) {
      next.translations = t("translationRequired");
    }
    return next;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.itTitle || nextErrors.itSummary) setActiveLocale("it");
      return;
    }
    await onSave(draft);
  }

  return (
    <SideDrawer
      open
      onClose={onClose}
      title={draft.id ? t("editTitle") : t("newTitle")}
      subtitle={t("drawerSubtitle")}
      icon={<FileText className="h-5 w-5" aria-hidden="true" />}
      closeLabel={tStudio("cancelCta")}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4" noValidate>
        {errors.translations ? (
          <p role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
            {errors.translations}
          </p>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_170px]">
          <div className="flex flex-col gap-1">
            <label htmlFor="page-slug-input" className="text-meta font-medium">
              {t("slugLabel")}
            </label>
            <input
              id="page-slug-input"
              type="text"
              required
              minLength={2}
              maxLength={100}
              aria-invalid={Boolean(errors.slug)}
              aria-describedby={errors.slug ? "page-slug-error" : "page-slug-hint"}
              value={draft.slug}
              onChange={(e) => {
                clearError("slug");
                onChange({ ...draft, slug: e.target.value });
              }}
              className="jp-input"
            />
            {errors.slug ? (
              <p id="page-slug-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                {errors.slug}
              </p>
            ) : (
              <p id="page-slug-hint" className="text-meta text-[var(--admin-text-muted)]">
                {t("slugHint")}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="page-status-select" className="text-meta font-medium">
              {t("statusLabel")}
            </label>
            <select
              id="page-status-select"
              value={draft.status}
              onChange={(e) => {
                const value = e.target.value;
                const status: ContentStatus =
                  value === "PUBLISHED" || value === "ARCHIVED" ? value : "DRAFT";
                onChange({ ...draft, status });
              }}
              className="jp-input"
            >
              <option value="DRAFT">{t("statusDraft")}</option>
              <option value="PUBLISHED">{t("statusPublished")}</option>
              <option value="ARCHIVED">{t("statusArchived")}</option>
            </select>
          </div>
        </div>

        <div
          className="flex items-center gap-1.5 border-b border-[var(--admin-border)] pb-2"
          role="group"
          aria-label={tStudio("inspectorBlockLanguages")}
        >
          <button
            type="button"
            aria-pressed={activeLocale === "pt"}
            onClick={() => setActiveLocale("pt")}
            className={`inline-flex min-h-control-sm cursor-pointer items-center rounded-pill border px-3 text-meta font-medium transition-colors ${
              activeLocale === "pt"
                ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
            }`}
          >
            {t("versionPtTab")}
          </button>
          <button
            type="button"
            aria-pressed={activeLocale === "it"}
            onClick={() => setActiveLocale("it")}
            className={`inline-flex min-h-control-sm cursor-pointer items-center rounded-pill border px-3 text-meta font-medium transition-colors ${
              activeLocale === "it"
                ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
            }`}
          >
            {t("versionItTab")}
          </button>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="page-title-input" className="text-meta font-medium">
            {t("titleLabel")}
          </label>
          <input
            id="page-title-input"
            type="text"
            maxLength={180}
            aria-invalid={Boolean(errors[titleErrorKey])}
            aria-describedby={errors[titleErrorKey] ? "page-title-error" : undefined}
            value={activeTr.title}
            onChange={(e) => {
              clearError(titleErrorKey);
              clearError("translations");
              updateTranslation({ title: e.target.value });
            }}
            className="jp-input"
          />
          {errors[titleErrorKey] ? (
            <p id="page-title-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
              {errors[titleErrorKey]}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="page-summary-input" className="text-meta font-medium">
            {t("summaryLabel")}
          </label>
          <textarea
            id="page-summary-input"
            rows={3}
            maxLength={400}
            aria-invalid={Boolean(errors[summaryErrorKey])}
            aria-describedby={errors[summaryErrorKey] ? "page-summary-error" : "page-summary-hint"}
            value={activeTr.summary}
            onChange={(e) => {
              clearError(summaryErrorKey);
              clearError("translations");
              updateTranslation({ summary: e.target.value });
            }}
            className="jp-input"
          />
          {errors[summaryErrorKey] ? (
            <p id="page-summary-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
              {errors[summaryErrorKey]}
            </p>
          ) : (
            <p id="page-summary-hint" className="text-meta text-[var(--admin-text-muted)]">
              {t("summaryHint")}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <p className="text-meta font-medium">{t("contentLabel")}</p>
          <EditorialTiptapEditor
            key={activeLocale}
            initialRichDoc={activeTr.richContent}
            minHeightClass="min-h-[220px]"
            onChange={(_blocks, richDoc) => {
              updateTranslation({
                richContent: richDoc
                  ? (richDoc as unknown as Readonly<Record<string, unknown>>)
                  : activeTr.richContent,
              });
            }}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="page-seo-title-input" className="text-meta font-medium">
              {t("seoTitleLabel")}
            </label>
            <input
              id="page-seo-title-input"
              type="text"
              maxLength={180}
              aria-describedby="page-seo-title-hint"
              value={activeTr.seoTitle}
              onChange={(e) => updateTranslation({ seoTitle: e.target.value })}
              className="jp-input"
            />
            <p id="page-seo-title-hint" className="text-meta text-[var(--admin-text-muted)]">
              {t("seoTitleHint")}
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="page-seo-description-input" className="text-meta font-medium">
              {t("seoDescriptionLabel")}
            </label>
            <input
              id="page-seo-description-input"
              type="text"
              maxLength={320}
              aria-describedby="page-seo-description-hint"
              value={activeTr.seoDescription}
              onChange={(e) => updateTranslation({ seoDescription: e.target.value })}
              className="jp-input"
            />
            <p id="page-seo-description-hint" className="text-meta text-[var(--admin-text-muted)]">
              {t("seoDescriptionHint")}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--admin-border)] pt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-control-md"
            disabled={saving}
            onClick={onClose}
          >
            {tStudio("cancelCta")}
          </Button>
          <Button type="submit" size="sm" className="min-h-control-md" disabled={saving}>
            {saving ? t("savingCta") : t("saveCta")}
          </Button>
        </div>
      </form>
    </SideDrawer>
  );
}
