"use client";

import {
  AdminActionButton,
  AdminActionLink,
  AdminListToolbar,
  AdminPagination,
  AdminRestoreButton,
  AdminTitleEditButton,
  AdminTrashToggle,
  ConfirmInlineAction,
  EmptyStateCard,
  useAdminToast,
} from "@/components/admin/ui";
import { AlertCircle, ExternalLink, FileText, FolderOpen, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import type { AdminFreeResourceRecord, MediaAssetRecord } from "@/domain/admin/types";
import type { FreeResourceType } from "@/domain/content/types";
import type { SupportMaterialRecord, TaxonomySnapshot } from "@/domain/taxonomy/types";
import { ContentMaterialForm } from "./ContentMaterialForm";
import { useContentMaterialForm } from "./useContentMaterialForm";
import { normalizeMaterialUiType, type MaterialUiType } from "./types";

export interface ContentMaterialsPanelProps {
  readonly materials: readonly SupportMaterialRecord[];
  readonly setMaterials: Dispatch<SetStateAction<readonly SupportMaterialRecord[]>>;
  readonly resources: readonly AdminFreeResourceRecord[];
  readonly setResources: Dispatch<SetStateAction<readonly AdminFreeResourceRecord[]>>;
  readonly taxonomy: TaxonomySnapshot;
  readonly setTaxonomy: Dispatch<SetStateAction<TaxonomySnapshot>>;
  readonly media: readonly MediaAssetRecord[];
  readonly openMediaPicker: (onSelect?: (asset: MediaAssetRecord) => void) => void;
}

/**
 * Aba "Materiais de Apoio" de `/admin/conteudo`: filtros por tipo/disciplina/busca, lixeira,
 * paginação, formulário inline de material (via `ContentMaterialForm`) e diálogo de alterações
 * não salvas.
 *
 * @param props Materiais + recursos + setters, taxonomia compartilhada, mídia (leitura) e picker de mídia.
 * @returns Seção com toolbar, formulário inline (quando aberto), lista paginada e diálogo de descarte.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <ContentMaterialsPanel materials={materials} setMaterials={setMaterials} resources={resources}
 *   setResources={setResources} taxonomy={taxonomy} setTaxonomy={setTaxonomy} media={media}
 *   openMediaPicker={openMediaPicker} />
 */
export function ContentMaterialsPanel({
  materials,
  setMaterials,
  resources,
  setResources,
  taxonomy,
  setTaxonomy,
  media,
  openMediaPicker,
}: ContentMaterialsPanelProps) {
  const t = useTranslations();
  const { pushToast } = useAdminToast();

  const materialForm = useContentMaterialForm({
    taxonomy,
    setTaxonomy,
    media,
    setMaterials,
    openMediaPicker,
  });

  const {
    showResourceForm,
    editingMaterialId,
    savingResource,
    pendingMaterialAction,
    setPendingMaterialAction,
    unsavedDialogRef,
    executePendingMaterialAction,
    persistMaterial,
    closeMaterialFormImmediately,
    openNewMaterialForm,
    openEditMaterialForm,
  } = materialForm;

  const [matSearch, setMatSearch] = useState("");
  const [matTypeFilter, setMatTypeFilter] = useState<"ALL" | MaterialUiType>("ALL");
  const [matDiscFilter, setMatDiscFilter] = useState("");
  const [matPage, setMatPage] = useState(1);
  const [matPageSize, setMatPageSize] = useState(10);
  const [showTrashMaterials, setShowTrashMaterials] = useState(false);
  const [loadingTrashMaterials, setLoadingTrashMaterials] = useState(false);

  const [deletingResourceId, setDeletingResourceId] = useState<string | null>(null);

  const allMaterialRows = useMemo(
    () =>
      materials.length > 0 || showTrashMaterials
        ? materials.map((m) => ({
            id: m.id,
            deletedAt: m.deletedAt ?? null,
            materialRecord: m as SupportMaterialRecord | null,
            discipline: m.legacyDiscipline,
            disciplineId: m.disciplineId,
            disciplineName:
              taxonomy.disciplines.find((d) => d.id === m.disciplineId)?.namePt ??
              (m.legacyDiscipline === "PORTUGUESE"
                ? t("catalog.disciplinePortuguese")
                : m.legacyDiscipline === "CULTURE"
                  ? t("adminStudio.enums.cultureDiscipline")
                  : t("catalog.disciplineItalian")),
            resourceType: m.resourceType,
            coverImagePath: m.coverImagePath,
            uiType: normalizeMaterialUiType(m.resourceType),
            levelLabel: m.levelLabel,
            downloadCount: m.downloadCount,
            isFreeArea: m.isFreeArea,
            accessGate: m.freeAccessGate,
            mediaAssetId: m.mediaAssetId,
            r2ObjectKey: m.r2ObjectKey,
            videoExternalId: m.videoExternalId,
            externalUrl: m.externalUrl,
            linkedReferences: m.linkedReferences ?? [],
            hasPt: Boolean(m.translations.pt),
            hasIt: Boolean(m.translations.it),
            title: m.translations.pt?.title ?? m.translations.it?.title ?? m.id,
            searchText: `${m.translations.pt?.title ?? ""} ${m.translations.it?.title ?? ""} ${m.translations.pt?.summary ?? ""} ${m.translations.it?.summary ?? ""}`.toLowerCase(),
          }))
        : resources.map((r) => ({
            id: r.id,
            deletedAt: r.deletedAt ?? null,
            materialRecord: null as SupportMaterialRecord | null,
            discipline: r.discipline,
            disciplineId: null as string | null,
            disciplineName:
              r.discipline === "PORTUGUESE"
                ? t("catalog.disciplinePortuguese")
                : r.discipline === "CULTURE"
                  ? t("adminStudio.enums.cultureDiscipline")
                  : t("catalog.disciplineItalian"),
            resourceType: r.resourceType,
            coverImagePath: r.coverImagePath,
            uiType: normalizeMaterialUiType(r.resourceType),
            levelLabel: r.levelLabel,
            downloadCount: r.downloadCount,
            isFreeArea: true,
            accessGate: r.accessGate,
            mediaAssetId: null as string | null,
            r2ObjectKey: r.r2ObjectKey,
            videoExternalId: r.videoExternalId,
            externalUrl: null as string | null,
            linkedReferences: [] as readonly { id: string; kind: "COURSE"; title: string; moduleTitle?: string | null }[],
            hasPt: Boolean(r.translations.pt),
            hasIt: Boolean(r.translations.it),
            title: r.translations.pt?.title ?? r.translations.it?.title ?? r.id,
            searchText: `${r.translations.pt?.title ?? ""} ${r.translations.it?.title ?? ""}`.toLowerCase(),
          })),
    [materials, resources, showTrashMaterials, taxonomy.disciplines, t],
  );

  const filteredMaterials = useMemo(() => {
    const q = matSearch.trim().toLowerCase();
    return allMaterialRows.filter((item) => {
      if (showTrashMaterials ? !item.deletedAt : Boolean(item.deletedAt)) return false;
      if (matTypeFilter !== "ALL" && item.uiType !== matTypeFilter) return false;
      if (matDiscFilter && item.disciplineId !== matDiscFilter && item.discipline !== matDiscFilter) {
        return false;
      }
      if (q && !item.searchText.includes(q)) return false;
      return true;
    });
  }, [allMaterialRows, showTrashMaterials, matSearch, matTypeFilter, matDiscFilter]);

  const pagedMaterials = useMemo(() => {
    const safePage = Math.min(matPage, Math.max(1, Math.ceil(filteredMaterials.length / matPageSize)));
    return filteredMaterials.slice((safePage - 1) * matPageSize, safePage * matPageSize);
  }, [filteredMaterials, matPage, matPageSize]);


  function resourceTypeLabel(type: FreeResourceType): string {
    switch (type) {
      case "PDF_GUIDE":
        return t("adminStudio.enums.resourceType.PDF_GUIDE");
      case "VIDEO_LESSON":
        return t("adminStudio.enums.resourceType.VIDEO_LESSON");
      case "AUDIO":
        return t("adminStudio.enums.resourceType.AUDIO");
      case "EXERCISE_SHEET":
        return t("adminStudio.enums.resourceType.EXERCISE_SHEET");
      case "EXTERNAL_LINK":
        return t("adminStudio.enums.resourceType.EXTERNAL_LINK");
      default:
        return type;
    }
  }


  async function refreshMaterialsList(includeDeleted = showTrashMaterials) {
    const res = await fetch(
      includeDeleted ? "/api/admin/materials?includeDeleted=1" : "/api/admin/materials",
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { readonly materials?: readonly SupportMaterialRecord[] };
      setMaterials(data.materials ?? []);
    }
  }


  async function handleToggleMaterialsTrash() {
    const next = !showTrashMaterials;
    setLoadingTrashMaterials(true);
    try {
      if (next) closeMaterialFormImmediately();
      await refreshMaterialsList(next);
      setShowTrashMaterials(next);
      setMatPage(1);
    } finally {
      setLoadingTrashMaterials(false);
    }
  }

  async function handleRestoreMaterial(materialId: string) {
    setDeletingResourceId(materialId);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "SUPPORT_MATERIAL", id: materialId }),
      });
      if (res.ok) {
        await refreshMaterialsList(showTrashMaterials);
        pushToast({ tone: "success", title: t("adminStudio.trash.restoredSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setDeletingResourceId(null);
    }
  }

  async function handleDeleteResource(resourceId: string) {
    setDeletingResourceId(resourceId);
    try {
      const matRes = await fetch(`/api/admin/materials/${resourceId}`, { method: "DELETE" });
      if (matRes.ok) {
        if (editingMaterialId === resourceId) {
          closeMaterialFormImmediately();
        }
        setMaterials((prev) => prev.filter((r) => r.id !== resourceId));
        setResources((prev) => prev.filter((r) => r.id !== resourceId));
        pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
        return;
      }
      const res = await fetch(`/api/admin/free-resources/${resourceId}`, { method: "DELETE" });
      if (res.ok) {
        setResources((prev) => prev.filter((r) => r.id !== resourceId));
        pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setDeletingResourceId(null);
    }
  }

  return (
    <>
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={matSearch}
            onSearchChange={(val) => {
              setMatSearch(val);
              setMatPage(1);
            }}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={filteredMaterials.length}
            filters={
              <>
                <select
                  aria-label={t("adminStudio.table.type")}
                  title={t("adminStudio.table.type")}
                  value={matTypeFilter}
                  onChange={(e) => {
                    setMatTypeFilter(e.target.value as "ALL" | MaterialUiType);
                    setMatPage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                >
                  <option value="ALL">{t("adminStudio.exercises.allTypes")}</option>
                  <option value="PDF_GUIDE">{t("adminStudio.materials.typeFile")}</option>
                  <option value="VIDEO_LESSON">{t("adminStudio.materials.typeVideo")}</option>
                  <option value="AUDIO">{t("adminStudio.materials.typeAudio")}</option>
                  <option value="EXTERNAL_LINK">{t("adminStudio.materials.typeExternalLink")}</option>
                </select>
                <select
                  aria-label={t("adminStudio.taxonomy.disciplineLabel")}
                  title={t("adminStudio.taxonomy.disciplineLabel")}
                  value={matDiscFilter}
                  onChange={(e) => {
                    setMatDiscFilter(e.target.value);
                    setMatPage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                >
                  <option value="">{t("adminStudio.exercises.allDisciplines")}</option>
                  {taxonomy.disciplines.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.namePt}
                    </option>
                  ))}
                </select>
              </>
            }
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <AdminTrashToggle
                  showingTrash={showTrashMaterials}
                  loading={loadingTrashMaterials}
                  onToggle={() => void handleToggleMaterialsTrash()}
                />
                {!showTrashMaterials && (!showResourceForm || editingMaterialId) ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={t("adminStudio.toggleNewResourceCta")}
                    tooltip={t("adminStudio.toggleNewResourceCta")}
                    variant="primary"
                    onClick={openNewMaterialForm}
                  />
                ) : null}
              </div>
            }
          />
          {showResourceForm ? <ContentMaterialForm form={materialForm} /> : null}

          {filteredMaterials.length === 0 ? (
            <EmptyStateCard
              icon={<FolderOpen className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("adminStudio.emptyFreeResources")}
              description={t("adminStudio.freeResourceTitle")}
              action={
                <AdminActionButton
                  icon={<Plus className="h-3.5 w-3.5" />}
                  label={t("adminStudio.toggleNewResourceCta")}
                  tooltip={t("adminStudio.toggleNewResourceCta")}
                  variant="primary"
                  onClick={openNewMaterialForm}
                />
              }
            />
          ) : (
            <>
              <div className="divide-y divide-[var(--admin-border)]">
                {pagedMaterials.map((item) => {
                  const viewHref =
                    item.resourceType === "EXTERNAL_LINK" && item.externalUrl
                      ? item.externalUrl
                      : item.resourceType === "AUDIO" && item.externalUrl
                        ? item.externalUrl
                        : item.r2ObjectKey
                          ? `/api/free-resources/${item.id}/download`
                          : item.mediaAssetId
                            ? `/api/media/${item.mediaAssetId}`
                            : item.videoExternalId
                              ? `https://www.youtube.com/watch?v=${encodeURIComponent(item.videoExternalId)}`
                              : item.isFreeArea
                                ? "/pt/gratis?tipo=MATERIAL"
                                : null;

                  return (
                    <article
                      key={item.id}
                      className={`flex flex-col justify-between gap-4 p-5 transition-colors md:flex-row md:items-center ${
                        editingMaterialId === item.id ? "bg-[var(--admin-accent-soft)]/35" : ""
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]">
                          {item.coverImagePath ? (
                            <Image
                              src={item.coverImagePath}
                              alt=""
                              width={40}
                              height={40}
                              loading="lazy"
                              unoptimized
                              className="h-10 w-10 rounded-card object-cover"
                            />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-[var(--admin-text-muted)]">
                              <FileText className="h-4 w-4" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <p className="flex flex-wrap items-center gap-1.5 text-meta font-semibold uppercase tracking-[0.06em] text-[var(--admin-text-muted)]">
                            <span className="text-[var(--admin-positive)]">{item.disciplineName}</span>
                            <span aria-hidden="true">·</span>
                            <span>{resourceTypeLabel(item.resourceType)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.levelLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {t("adminStudio.downloadsCount", { count: item.downloadCount })}
                            </span>
                            <span className="rounded-pill border border-[var(--admin-border)] px-1.5 py-0.5 text-meta">
                              {item.hasPt ? "PT" : "—"} / {item.hasIt ? "IT" : "—"}
                            </span>
                            {item.isFreeArea ? (
                              <span className="rounded-pill bg-[var(--admin-positive-soft)] px-2 py-0.5 text-meta font-semibold text-[var(--admin-positive)]">
                                {t("adminStudio.freeAreaToggleLabel")}
                              </span>
                            ) : null}
                          </p>
                          <h2 className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
                            <AdminTitleEditButton
                              label={item.title}
                              editTooltipPrefix={t("adminStudio.editCta")}
                              disabled={Boolean(item.deletedAt) || !item.materialRecord}
                              onClick={() => {
                                if (item.materialRecord) openEditMaterialForm(item.materialRecord);
                              }}
                            />
                          </h2>
                          <p className="text-meta text-[var(--admin-text-muted)]">
                            {item.isFreeArea
                              ? item.accessGate === "PUBLIC"
                                ? t("adminStudio.accessGatePublic")
                                : t("adminStudio.accessGateAccount")
                              : t("adminStudio.statusPublished")}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-meta text-[var(--admin-text-muted)]">
                            <span className="font-medium">{t("adminStudio.materials.linkedInLabel")}</span>
                            {item.linkedReferences.length === 0 ? (
                              <span>{t("adminStudio.materials.linkedEmpty")}</span>
                            ) : (
                              item.linkedReferences.map((ref) => (
                                <span
                                  key={ref.id}
                                  className="rounded-pill border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-2.5 py-0.5 font-medium text-[var(--admin-text)]"
                                >
                                  {t("adminStudio.materials.linkedCoursePrefix")} {ref.title}
                                  {ref.moduleTitle ? ` · ${ref.moduleTitle}` : ""}
                                </span>
                              ))
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {item.deletedAt ? (
                          <AdminRestoreButton
                            itemLabel={item.title}
                            loading={deletingResourceId === item.id}
                            onRestore={() => void handleRestoreMaterial(item.id)}
                          />
                        ) : (
                          <>
                            {viewHref ? (
                              <AdminActionLink
                                href={viewHref}
                                external
                                icon={<ExternalLink className="h-3.5 w-3.5" />}
                                label={t("adminStudio.viewPublicCta")}
                                tooltip={`${t("adminStudio.viewPublicCta")}: ${item.title}`}
                              />
                            ) : null}
                            {item.materialRecord ? (
                              <AdminActionButton
                                icon={<Pencil className="h-3.5 w-3.5" />}
                                label={t("adminStudio.editCta")}
                                tooltip={`${t("adminStudio.editCta")}: ${item.title}`}
                                onClick={() => openEditMaterialForm(item.materialRecord!)}
                              />
                            ) : null}
                            <ConfirmInlineAction
                              triggerLabel={t("adminStudio.deleteCta")}
                              triggerSrSuffix={item.title}
                              confirmMessage={t("adminStudio.confirmDeleteTitle")}
                              confirmLabel={t("adminStudio.confirmDeleteCta")}
                              cancelLabel={t("adminStudio.cancelCta")}
                              loading={deletingResourceId === item.id}
                              onConfirm={() => handleDeleteResource(item.id)}
                            />
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
              <AdminPagination
                totalItems={filteredMaterials.length}
                page={matPage}
                pageSize={matPageSize}
                onPageChange={setMatPage}
                onPageSizeChange={setMatPageSize}
              />
            </>
          )}
        </section>

      {pendingMaterialAction ? (
      <dialog
        ref={unsavedDialogRef}
        aria-labelledby="unsaved-material-title"
        onCancel={(e) => {
          e.preventDefault();
          setPendingMaterialAction(null);
        }}
        className="jp-dialog"
      >
        <div className="flex flex-col gap-4 p-6">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--admin-alert)]" aria-hidden="true" />
            <div className="space-y-1">
              <h2
                id="unsaved-material-title"
                className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]"
              >
                {t("adminStudio.materials.unsavedTitle")}
              </h2>
              <p className="text-meta leading-relaxed text-[var(--admin-text-muted)]">
                {t("adminStudio.materials.unsavedBody")}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--admin-border)] pt-4">
            <AdminActionButton
              icon={<X className="h-3.5 w-3.5" />}
              label={t("adminStudio.materials.keepEditingCta")}
              tooltip={t("adminStudio.materials.keepEditingCta")}
              variant="outline"
              disabled={savingResource}
              onClick={() => setPendingMaterialAction(null)}
            />
            <AdminActionButton
              icon={<Trash2 className="h-3.5 w-3.5" />}
              label={t("adminStudio.materials.discardAndContinueCta")}
              tooltip={t("adminStudio.materials.discardAndContinueCta")}
              variant="danger"
              disabled={savingResource}
              onClick={() => {
                const action = pendingMaterialAction;
                setPendingMaterialAction(null);
                if (action) executePendingMaterialAction(action);
              }}
            />
            <AdminActionButton
              icon={<Save className="h-3.5 w-3.5" />}
              label={savingResource ? t("adminStudio.savingCta") : t("adminStudio.materials.saveAndContinueCta")}
              tooltip={t("adminStudio.materials.saveAndContinueCta")}
              variant="primary"
              disabled={savingResource}
              onClick={() => {
                const action = pendingMaterialAction;
                void (async () => {
                  const saved = await persistMaterial(action?.type === "close");
                  setPendingMaterialAction(null);
                  if (saved && action && action.type !== "close") {
                    executePendingMaterialAction(action);
                  }
                })();
              }}
            />
          </div>
        </div>
      </dialog>
      ) : null}
    </>
  );
}
