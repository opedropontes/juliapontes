"use client";

import { TaxonomyMultiPicker } from "@/components/admin/TaxonomyMultiPicker";
import { PrerequisitesEditor } from "@/components/admin/teaching/PrerequisitesEditor";
import {
  AdminActionButton,
  AdminInlineFormPanel,
  CefrMultiSelect,
  ModuleSwitch,
  SegmentedControl,
} from "@/components/admin/ui";
import { FileText, FolderOpen, Headphones, Image as ImageIcon, Link2, Sparkles, Trash2, Video } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { audioEmbedProviderLabel } from "@/domain/media/media-embed";
import { slugifyEditorialText } from "@/domain/media/media-security";
import type { AccessGate, ContentStatus } from "@/domain/content/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { ContentMaterialFormController } from "./useContentMaterialForm";

export interface ContentMaterialFormProps {
  /** Controlador retornado por `useContentMaterialForm`. */
  readonly form: ContentMaterialFormController;
}

/**
 * Formulário inline de criação/edição de material de apoio / recurso da área gratuita
 * (`/admin/ensino/materiais` e `/admin/site/area-gratuita`): tipo de mídia, campos PT/IT, CEFR,
 * classificação N-N (categorias em árvore, disciplinas e palavras-chave), pré-requisitos, capa e mídia.
 *
 * @param props Controlador do formulário (`useContentMaterialForm`).
 * @returns `AdminInlineFormPanel` com os campos do material.
 * @throws Nunca lança.
 * @example
 * <ContentMaterialForm form={materialForm} />
 */
export function ContentMaterialForm({ form }: ContentMaterialFormProps) {
  const t = useTranslations();
  const rawLocale = useLocale();
  const taxonomyLocale: SupportedLocale = rawLocale === "it" ? "it" : "pt";
  const {
    editingMaterialId,
    resLocale,
    setResLocale,
    setResDiscipline,
    resDisciplineIds,
    setResDisciplineIds,
    resCefrLevels,
    setResCefrLevels,
    resType,
    setResType,
    resAudioSource,
    setResAudioSource,
    resIsFreeArea,
    setResIsFreeArea,
    resGate,
    setResGate,
    resStatus,
    setResStatus,
    resCategoryIds,
    setResCategoryIds,
    resTagIds,
    setResTagIds,
    resTitlePt,
    setResTitlePt,
    resSlugPt,
    setResSlugPt,
    resSummaryPt,
    setResSummaryPt,
    resTitleIt,
    setResTitleIt,
    resSlugIt,
    setResSlugIt,
    resSummaryIt,
    setResSummaryIt,
    resVideoUrl,
    setResVideoUrl,
    resExternalUrl,
    setResExternalUrl,
    resCoverImagePath,
    setResCoverImagePath,
    resMediaAssetId,
    setResMediaAssetId,
    resDurationLabel,
    setResDurationLabel,
    savingResource,
    resErrors,
    clearResError,
    materialFormRef,
    detectedAudioEmbed,
    requestCloseMaterialForm,
    handleSaveResource,
    taxonomy,
    media,
    openMediaPicker,
  } = form;

  return (
            <AdminInlineFormPanel
              formRef={materialFormRef}
              title={
                editingMaterialId
                  ? t("adminStudio.materials.editTitle")
                  : t("adminStudio.materials.newTitle")
              }
              onSubmit={(e) => void handleSaveResource(e)}
              onCancel={requestCloseMaterialForm}
              cancelLabel={t("adminStudio.cancelCta")}
              submitLabel={t("adminStudio.saveCta")}
              savingLabel={t("adminStudio.savingCta")}
              saving={savingResource}
            >

              {/* 01 · Tipo e conteúdo */}
              <fieldset className="space-y-4">
                <legend className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
                  {t("adminStudio.materials.sectionMedia")}
                </legend>

                <div
                  role="radiogroup"
                  aria-label={t("adminStudio.table.type")}
                  className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
                >
                  {(
                    [
                      {
                        value: "PDF_GUIDE" as const,
                        label: t("adminStudio.materials.typeFile"),
                        hint: t("adminStudio.materials.typeFileHint"),
                        icon: <FileText className="h-4 w-4" aria-hidden="true" />,
                      },
                      {
                        value: "VIDEO_LESSON" as const,
                        label: t("adminStudio.materials.typeVideo"),
                        hint: t("adminStudio.materials.typeVideoHint"),
                        icon: <Video className="h-4 w-4" aria-hidden="true" />,
                      },
                      {
                        value: "AUDIO" as const,
                        label: t("adminStudio.materials.typeAudio"),
                        hint: t("adminStudio.materials.typeAudioHint"),
                        icon: <Headphones className="h-4 w-4" aria-hidden="true" />,
                      },
                      {
                        value: "EXTERNAL_LINK" as const,
                        label: t("adminStudio.materials.typeExternalLink"),
                        hint: t("adminStudio.materials.typeExternalLinkHint"),
                        icon: <Link2 className="h-4 w-4" aria-hidden="true" />,
                      },
                    ] as const
                  ).map((opt) => {
                    const active = resType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        title={`${opt.label} — ${opt.hint}`}
                        onClick={() => {
                          setResType(opt.value);
                          clearResError("resVideoUrl");
                          clearResError("resExternalUrl");
                        }}
                        className={`flex cursor-pointer flex-col items-start gap-1 rounded-card border p-3.5 text-left transition-colors ${
                          active
                            ? "border-[var(--admin-accent)] bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]"
                            : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text)] hover:bg-[var(--admin-surface-muted)]"
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 text-meta font-semibold">
                          {opt.icon}
                          <span>{opt.label}</span>
                        </span>
                        <span className="text-meta leading-snug text-[var(--admin-text-muted)]">
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Painel dinâmico conforme Tipo escolhido */}
                <div className="rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                  {resType === "VIDEO_LESSON" ? (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                      <div className="flex flex-col gap-1 lg:col-span-8">
                        <label htmlFor="res-video-url" className="text-meta font-medium text-[var(--admin-text)]">
                          {t("adminStudio.materials.videoUrlLabel")} *
                        </label>
                        <input
                          id="res-video-url"
                          type="url"
                          aria-invalid={Boolean(resErrors.resVideoUrl)}
                          aria-describedby={resErrors.resVideoUrl ? "res-video-error" : undefined}
                          placeholder={t("adminStudio.materials.videoUrlPlaceholder")}
                          value={resVideoUrl}
                          onChange={(e) => {
                            clearResError("resVideoUrl");
                            setResVideoUrl(e.target.value);
                          }}
                          className="jp-input"
                        />
                        {resErrors.resVideoUrl ? (
                          <p id="res-video-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                            {resErrors.resVideoUrl}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex flex-col gap-1 lg:col-span-4">
                        <label htmlFor="res-duration" className="text-meta font-medium text-[var(--admin-text)]">
                          {t("adminStudio.materials.durationLabel")}
                        </label>
                        <input
                          id="res-duration"
                          type="text"
                          placeholder={t("adminStudio.materials.durationPlaceholder")}
                          value={resDurationLabel}
                          onChange={(e) => setResDurationLabel(e.target.value)}
                          className="jp-input"
                        />
                      </div>
                      <div className="flex flex-col gap-2.5 border-t border-[var(--admin-border)] pt-4 lg:col-span-12">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label htmlFor="res-cover" className="text-meta font-medium text-[var(--admin-text)]">
                            {t("adminStudio.postCoverLabel")}
                          </label>
                          <div className="flex flex-wrap items-center gap-2">
                            <AdminActionButton
                              icon={<ImageIcon className="h-3.5 w-3.5" />}
                              label={t("adminStudio.chooseMediaCta")}
                              tooltip={t("adminStudio.chooseMediaCta")}
                              onClick={() => openMediaPicker((asset) => setResCoverImagePath(asset.publicUrl))}
                            />
                            {resCoverImagePath.trim() ? (
                              <AdminActionButton
                                icon={<Trash2 className="h-3.5 w-3.5" />}
                                label={t("adminStudio.removeCoverCta")}
                                tooltip={t("adminStudio.removeCoverCta")}
                                variant="danger"
                                onClick={() => setResCoverImagePath("")}
                              />
                            ) : null}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-4">
                          {resCoverImagePath.trim() ? (
                            <div className="h-20 w-36 shrink-0 overflow-hidden rounded-md border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={resCoverImagePath}
                                alt={resTitlePt || resTitleIt || t("adminStudio.postCoverLabel")}
                                className="h-full w-full object-cover"
                              />
                            </div>
                          ) : null}
                          <input
                            id="res-cover"
                            type="text"
                            placeholder={t("adminStudio.materials.coverPlaceholder")}
                            value={resCoverImagePath}
                            onChange={(e) => setResCoverImagePath(e.target.value)}
                            className="jp-input min-w-[220px] flex-1 text-meta"
                          />
                        </div>
                      </div>
                    </div>
                  ) : resType === "AUDIO" ? (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <SegmentedControl<"LIBRARY" | "EMBED">
                          label={t("adminStudio.materials.audioSourceLabel")}
                          value={resAudioSource}
                          onChange={(next) => {
                            setResAudioSource(next);
                            clearResError("resExternalUrl");
                          }}
                          options={[
                            { value: "LIBRARY", label: t("adminStudio.materials.audioSourceLibrary") },
                            { value: "EMBED", label: t("adminStudio.materials.audioSourceEmbed") },
                          ]}
                        />
                        <div className="flex w-full max-w-[220px] flex-col gap-1">
                          <label htmlFor="res-duration" className="text-meta font-medium text-[var(--admin-text)]">
                            {t("adminStudio.materials.durationLabel")}
                          </label>
                          <input
                            id="res-duration"
                            type="text"
                            placeholder={t("adminStudio.materials.durationPlaceholder")}
                            value={resDurationLabel}
                            onChange={(e) => setResDurationLabel(e.target.value)}
                            className="jp-input py-1.5 text-meta"
                          />
                        </div>
                      </div>

                      {resAudioSource === "LIBRARY" ? (
                        <div className="space-y-3 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/40 p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-meta font-medium text-[var(--admin-text)]">
                              {t("adminStudio.materials.audioAssetLabel")}
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              <AdminActionButton
                                icon={<Headphones className="h-3.5 w-3.5" />}
                                label={t("adminStudio.materials.chooseAudioCta")}
                                tooltip={t("adminStudio.materials.chooseAudioCta")}
                                onClick={() => openMediaPicker((asset) => setResMediaAssetId(asset.id))}
                              />
                              {resMediaAssetId ? (
                                <AdminActionButton
                                  icon={<Trash2 className="h-3.5 w-3.5" />}
                                  label={t("adminStudio.materials.removeAudioCta")}
                                  tooltip={t("adminStudio.materials.removeAudioCta")}
                                  variant="danger"
                                  onClick={() => setResMediaAssetId(null)}
                                />
                              ) : null}
                            </div>
                          </div>
                          {resMediaAssetId ? (
                            <audio controls preload="none" src={`/api/media/${resMediaAssetId}`} className="w-full" />
                          ) : null}
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor="res-external-url" className="text-meta font-medium text-[var(--admin-text)]">
                            {t("adminStudio.materials.audioEmbedUrlLabel")} *
                          </label>
                          <input
                            id="res-external-url"
                            type="url"
                            aria-invalid={Boolean(resErrors.resExternalUrl)}
                            aria-describedby={resErrors.resExternalUrl ? "res-external-error" : "res-external-hint"}
                            placeholder={t("adminStudio.materials.audioEmbedUrlPlaceholder")}
                            value={resExternalUrl}
                            onChange={(e) => {
                              clearResError("resExternalUrl");
                              setResExternalUrl(e.target.value);
                            }}
                            className="jp-input"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2 text-meta">
                            <span id="res-external-hint" className="text-[var(--admin-text-muted)]">
                              {t("adminStudio.materials.audioEmbedUrlHint")}
                            </span>
                            {detectedAudioEmbed ? (
                              <span className="rounded-pill bg-[var(--admin-positive-soft)] px-2.5 py-0.5 font-semibold text-[var(--admin-positive)]">
                                {t("adminStudio.materials.audioDetectedProvider", {
                                  provider: audioEmbedProviderLabel(detectedAudioEmbed.provider),
                                })}
                              </span>
                            ) : null}
                          </div>
                          {resErrors.resExternalUrl ? (
                            <p id="res-external-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                              {resErrors.resExternalUrl}
                            </p>
                          ) : null}
                        </div>
                      )}
                    </div>
                  ) : resType === "EXTERNAL_LINK" ? (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                      <div className="flex flex-col gap-1 lg:col-span-7">
                        <label htmlFor="res-external-url" className="text-meta font-medium text-[var(--admin-text)]">
                          {t("adminStudio.materials.externalUrlLabel")} *
                        </label>
                        <input
                          id="res-external-url"
                          type="url"
                          aria-invalid={Boolean(resErrors.resExternalUrl)}
                          aria-describedby={resErrors.resExternalUrl ? "res-external-error" : undefined}
                          placeholder={t("adminStudio.materials.externalUrlPlaceholder")}
                          value={resExternalUrl}
                          onChange={(e) => {
                            clearResError("resExternalUrl");
                            setResExternalUrl(e.target.value);
                          }}
                          className="jp-input"
                        />
                        {resErrors.resExternalUrl ? (
                          <p id="res-external-error" role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                            {resErrors.resExternalUrl}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex flex-col gap-1 lg:col-span-5">
                        <div className="flex items-center justify-between gap-2">
                          <label htmlFor="res-cover" className="text-meta font-medium text-[var(--admin-text)]">
                            {t("adminStudio.postCoverLabel")}
                          </label>
                          <AdminActionButton
                            icon={<ImageIcon className="h-3.5 w-3.5" />}
                            label={t("adminStudio.chooseMediaCta")}
                            tooltip={t("adminStudio.chooseMediaCta")}
                            className="min-h-control-sm px-2.5 text-meta"
                            onClick={() => openMediaPicker((asset) => setResCoverImagePath(asset.publicUrl))}
                          />
                        </div>
                        <input
                          id="res-cover"
                          type="text"
                          placeholder={t("adminStudio.materials.coverPlaceholder")}
                          value={resCoverImagePath}
                          onChange={(e) => setResCoverImagePath(e.target.value)}
                          className="jp-input text-meta"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-meta font-medium text-[var(--admin-text)]">
                        {t("adminStudio.materials.linkedFileLabel")}
                        {resMediaAssetId
                          ? ` · ${media.find((a) => a.id === resMediaAssetId)?.altPt ?? t("adminStudio.materials.selectedMediaFallback")}`
                          : ""}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <AdminActionButton
                          icon={<FolderOpen className="h-3.5 w-3.5" />}
                          label={t("adminStudio.materials.chooseFileCta")}
                          tooltip={t("adminStudio.materials.chooseFileCta")}
                          onClick={() => openMediaPicker((asset) => setResMediaAssetId(asset.id))}
                        />
                        {resMediaAssetId ? (
                          <AdminActionButton
                            icon={<Trash2 className="h-3.5 w-3.5" />}
                            label={t("adminStudio.removeCoverCta")}
                            tooltip={t("adminStudio.removeCoverCta")}
                            variant="danger"
                            onClick={() => setResMediaAssetId(null)}
                          />
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>
              </fieldset>

              {/* 02 · Conteúdo Bilíngue (PT / IT) */}
              <fieldset className="space-y-3 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <legend className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
                    {t("adminStudio.materials.sectionBilingual")}
                  </legend>
                  <div className="flex items-center gap-1.5" role="group" aria-label={t("adminStudio.materials.sectionBilingual")}>
                    <button
                      type="button"
                      title={t("adminStudio.versionPtTab")}
                      aria-pressed={resLocale === "pt"}
                      onClick={() => setResLocale("pt")}
                      className={`inline-flex min-h-control-sm cursor-pointer items-center gap-1.5 rounded-pill border px-3 text-meta font-medium transition-colors ${
                        resLocale === "pt"
                          ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                          : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                      }`}
                    >
                      <span>{t("adminStudio.versionPtTab")}</span>
                      {resErrors.resTitlePt || resErrors.resSlugPt || resErrors.resSummaryPt ? (
                        <span className="h-2 w-2 rounded-pill bg-[var(--admin-alert)]" aria-hidden="true" />
                      ) : resTitlePt.trim() && resSummaryPt.trim() ? (
                        <span className="h-1.5 w-1.5 rounded-pill bg-[var(--admin-positive)]" aria-hidden="true" />
                      ) : null}
                    </button>
                    <button
                      type="button"
                      title={t("adminStudio.versionItTab")}
                      aria-pressed={resLocale === "it"}
                      onClick={() => setResLocale("it")}
                      className={`inline-flex min-h-control-sm cursor-pointer items-center gap-1.5 rounded-pill border px-3 text-meta font-medium transition-colors ${
                        resLocale === "it"
                          ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                          : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                      }`}
                    >
                      <span>{t("adminStudio.versionItTab")}</span>
                      {resErrors.resTitleIt || resErrors.resSlugIt || resErrors.resSummaryIt ? (
                        <span className="h-2 w-2 rounded-pill bg-[var(--admin-alert)]" aria-hidden="true" />
                      ) : resTitleIt.trim() && resSummaryIt.trim() ? (
                        <span className="h-1.5 w-1.5 rounded-pill bg-[var(--admin-positive)]" aria-hidden="true" />
                      ) : null}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                  <div className="flex flex-col gap-1 md:col-span-7">
                    <label htmlFor="res-title-input" className="text-meta font-medium text-[var(--admin-text)]">
                      {t("adminStudio.titleLabel")} ({resLocale.toUpperCase()})
                    </label>
                    <input
                      id="res-title-input"
                      type="text"
                      aria-invalid={Boolean(resLocale === "pt" ? resErrors.resTitlePt : resErrors.resTitleIt)}
                      value={resLocale === "pt" ? resTitlePt : resTitleIt}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (resLocale === "pt") {
                          clearResError("resTitlePt");
                          clearResError("resSlugPt");
                          setResTitlePt(val);
                          if (!editingMaterialId) setResSlugPt(slugifyEditorialText(val));
                        } else {
                          clearResError("resTitleIt");
                          clearResError("resSlugIt");
                          setResTitleIt(val);
                          if (!editingMaterialId) setResSlugIt(slugifyEditorialText(val));
                        }
                      }}
                      className="jp-input"
                    />
                    {(resLocale === "pt" ? resErrors.resTitlePt : resErrors.resTitleIt) ? (
                      <p role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {resLocale === "pt" ? resErrors.resTitlePt : resErrors.resTitleIt}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1 md:col-span-5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="res-slug-input" className="text-meta font-medium text-[var(--admin-text)]">
                        {t("adminStudio.slugLabel")}
                      </label>
                      <button
                        type="button"
                        title={t("adminStudio.generateSlugAutoCta")}
                        onClick={() => {
                          if (resLocale === "pt") {
                            clearResError("resSlugPt");
                            setResSlugPt(slugifyEditorialText(resTitlePt));
                          } else {
                            clearResError("resSlugIt");
                            setResSlugIt(slugifyEditorialText(resTitleIt));
                          }
                        }}
                        className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-sm border border-[var(--admin-border-strong)] bg-[var(--admin-surface-muted)] px-2 text-meta font-medium text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        <span>{t("adminStudio.generateSlugAutoCta")}</span>
                      </button>
                    </div>
                    <input
                      id="res-slug-input"
                      type="text"
                      aria-invalid={Boolean(resLocale === "pt" ? resErrors.resSlugPt : resErrors.resSlugIt)}
                      value={resLocale === "pt" ? resSlugPt : resSlugIt}
                      onChange={(e) => {
                        if (resLocale === "pt") {
                          clearResError("resSlugPt");
                          setResSlugPt(e.target.value);
                        } else {
                          clearResError("resSlugIt");
                          setResSlugIt(e.target.value);
                        }
                      }}
                      className="jp-input text-meta"
                    />
                    {(resLocale === "pt" ? resErrors.resSlugPt : resErrors.resSlugIt) ? (
                      <p role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {resLocale === "pt" ? resErrors.resSlugPt : resErrors.resSlugIt}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1 md:col-span-12">
                    <label htmlFor="res-summary-input" className="text-meta font-medium text-[var(--admin-text)]">
                      {t("adminStudio.excerptLabel")} ({resLocale.toUpperCase()})
                    </label>
                    <textarea
                      id="res-summary-input"
                      rows={2}
                      aria-invalid={Boolean(resLocale === "pt" ? resErrors.resSummaryPt : resErrors.resSummaryIt)}
                      value={resLocale === "pt" ? resSummaryPt : resSummaryIt}
                      onChange={(e) => {
                        if (resLocale === "pt") {
                          clearResError("resSummaryPt");
                          setResSummaryPt(e.target.value);
                        } else {
                          clearResError("resSummaryIt");
                          setResSummaryIt(e.target.value);
                        }
                      }}
                      className="jp-input"
                    />
                    {(resLocale === "pt" ? resErrors.resSummaryPt : resErrors.resSummaryIt) ? (
                      <p role="alert" className="text-meta font-medium text-[var(--admin-alert)]">
                        {resLocale === "pt" ? resErrors.resSummaryPt : resErrors.resSummaryIt}
                      </p>
                    ) : null}
                  </div>
                </div>
              </fieldset>

              {/* 03 · Classificação, Taxonomia e Publicação */}
              <fieldset className="space-y-4 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
                <legend className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
                  {t("adminStudio.materials.sectionTaxonomy")}
                </legend>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <div className="space-y-4">
                    <CefrMultiSelect
                      value={resCefrLevels}
                      onChange={setResCefrLevels}
                      label={t("adminStudio.materials.cefrMultiLabel")}
                      allLabel={t("adminStudio.exercises.allLevels")}
                    />

                    <fieldset className="space-y-2">
                      <legend className="text-meta font-semibold text-[var(--admin-text)]">
                        {t("adminStudio.taxonomy.classificationLegend")}
                      </legend>
                      <TaxonomyMultiPicker
                        idPrefix="material-taxonomy"
                        locale={taxonomyLocale}
                        taxonomy={taxonomy}
                        selectedCategoryIds={resCategoryIds}
                        selectedDisciplineIds={resDisciplineIds}
                        selectedTagIds={resTagIds}
                        onDisciplineIdsChange={(ids) => {
                          setResDisciplineIds(ids);
                          const firstDisc = taxonomy.disciplines.find((d) => ids.includes(d.id));
                          if (firstDisc?.legacyCode === "PORTUGUESE") setResDiscipline("PORTUGUESE");
                          else if (firstDisc?.legacyCode === "ITALIAN") setResDiscipline("ITALIAN");
                        }}
                        onCategoryIdsChange={setResCategoryIds}
                        onTagIdsChange={setResTagIds}
                        disabled={savingResource}
                      />
                    </fieldset>
                  </div>

                  <div className="space-y-4">
                    <div className="flex flex-col gap-1">
                      <label htmlFor="res-status" className="text-meta font-medium text-[var(--admin-text)]">
                        {t("adminStudio.postStatusLabel")}
                      </label>
                      <select
                        id="res-status"
                        value={resStatus}
                        onChange={(e) => setResStatus(e.target.value as ContentStatus)}
                        className="jp-input"
                      >
                        <option value="PUBLISHED">{t("adminStudio.statusPublished")}</option>
                        <option value="DRAFT">{t("adminStudio.statusDraft")}</option>
                        <option value="ARCHIVED">{t("adminStudio.statusArchived")}</option>
                      </select>
                    </div>

                    <div className="space-y-3 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/50 p-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-meta font-medium text-[var(--admin-text)]">
                            {t("adminStudio.freeAreaToggleLabel")}
                          </p>
                          <p className="text-meta text-[var(--admin-text-muted)]">
                            {t("adminStudio.freeAreaToggleHint")}
                          </p>
                        </div>
                        <ModuleSwitch
                          checked={resIsFreeArea}
                          label={t("adminStudio.freeAreaToggleLabel")}
                          onChange={setResIsFreeArea}
                        />
                      </div>

                      {resIsFreeArea ? (
                        <div className="flex flex-col gap-1">
                          <label htmlFor="res-gate" className="text-meta font-medium text-[var(--admin-text)]">
                            {t("adminStudio.accessLabel")}
                          </label>
                          <select
                            id="res-gate"
                            value={resGate}
                            onChange={(e) => setResGate(e.target.value as AccessGate)}
                            className="jp-input text-meta"
                          >
                            <option value="PUBLIC">{t("adminStudio.accessGatePublic")}</option>
                            <option value="FREE_ACCOUNT">{t("adminStudio.accessGateAccount")}</option>
                          </select>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              </fieldset>

              <PrerequisitesEditor
                entityType="SUPPORT_MATERIAL"
                entityId={editingMaterialId}
                locale={taxonomyLocale}
                disabled={savingResource}
              />
            </AdminInlineFormPanel>
  );
}
