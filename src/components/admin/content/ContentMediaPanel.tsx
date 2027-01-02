"use client";

import { Copy, Headphones, Image as ImageIcon, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import {
  AdminActionButton,
  AdminListToolbar,
  AdminPagination,
  AdminRestoreButton,
  AdminTrashToggle,
  BulkActionsBar,
  BulkCheckbox,
  ConfirmInlineAction,
  EmptyStateCard,
  adminApiFetch,
  useAdminToast,
  useBulkSelection,
} from "@/components/admin/ui";

import type { AdminBulkResult, MediaAssetRecord } from "@/domain/admin/types";

export interface ContentMediaPanelProps {
  readonly media: readonly MediaAssetRecord[];
  readonly setMedia: Dispatch<SetStateAction<readonly MediaAssetRecord[]>>;
  /** Abre o picker de mídia (biblioteca/upload) compartilhado; sem callback, apenas adiciona à biblioteca. */
  readonly openMediaPicker: (onSelect?: (asset: MediaAssetRecord) => void) => void;
}

/**
 * Aba "Biblioteca de Mídia" de `/admin/conteudo`: filtros por tipo/busca, lixeira,
 * paginação, cópia de URL e exclusão/restauração de assets.
 *
 * @param props Lista de mídia + setter e o abridor do picker de mídia.
 * @returns Seção com toolbar, grade de mídia e paginação.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <ContentMediaPanel media={media} setMedia={setMedia} openMediaPicker={openMediaPicker} />
 */
export function ContentMediaPanel({ media, setMedia, openMediaPicker }: ContentMediaPanelProps) {
  const t = useTranslations();
  const { pushToast } = useAdminToast();

  const [mediaSearch, setMediaSearch] = useState("");
  const [mediaKindFilter, setMediaKindFilter] = useState<"ALL" | "IMAGE" | "AUDIO_CLIP" | "VIDEO_CLIP">("ALL");
  const [mediaPage, setMediaPage] = useState(1);
  const [mediaPageSize, setMediaPageSize] = useState(9);
  const [showTrashMedia, setShowTrashMedia] = useState(false);
  const [loadingTrashMedia, setLoadingTrashMedia] = useState(false);

  const [deletingAssetId, setDeletingAssetId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const filteredMedia = useMemo(() => {
    const q = mediaSearch.trim().toLowerCase();
    return media.filter((asset) => {
      if (showTrashMedia ? !asset.deletedAt : Boolean(asset.deletedAt)) return false;
      if (mediaKindFilter !== "ALL" && asset.kind !== mediaKindFilter) return false;
      if (q) {
        const hay = `${asset.altPt} ${asset.altIt ?? ""} ${asset.fileName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [media, showTrashMedia, mediaSearch, mediaKindFilter]);

  const pagedMedia = useMemo(() => {
    const safePage = Math.min(mediaPage, Math.max(1, Math.ceil(filteredMedia.length / mediaPageSize)));
    return filteredMedia.slice((safePage - 1) * mediaPageSize, safePage * mediaPageSize);
  }, [filteredMedia, mediaPage, mediaPageSize]);

  const visibleIds = useMemo(
    () => (showTrashMedia ? [] : pagedMedia.map((asset) => asset.id)),
    [pagedMedia, showTrashMedia],
  );
  const sel = useBulkSelection(visibleIds);


  function mediaSourceLabel(source: string): string {
    switch (source) {
      case "UPLOAD":
        return t("adminStudio.enums.mediaSource.UPLOAD");
      case "UNSPLASH":
        return t("adminStudio.enums.mediaSource.UNSPLASH");
      case "PEXELS":
        return t("adminStudio.enums.mediaSource.PEXELS");
      case "PIXABAY":
        return t("adminStudio.enums.mediaSource.PIXABAY");
      default:
        return source;
    }
  }


  async function refreshMediaList(includeDeleted = showTrashMedia) {
    const res = await fetch(
      includeDeleted ? "/api/admin/media?includeDeleted=1" : "/api/admin/media",
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { readonly assets?: readonly MediaAssetRecord[] };
      setMedia(data.assets ?? []);
    }
  }

  async function handleToggleMediaTrash() {
    const next = !showTrashMedia;
    setLoadingTrashMedia(true);
    try {
      await refreshMediaList(next);
      setShowTrashMedia(next);
      setMediaPage(1);
    } finally {
      setLoadingTrashMedia(false);
    }
  }

  async function handleRestoreAsset(assetId: string) {
    setDeletingAssetId(assetId);
    try {
      const res = await fetch("/api/admin/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType: "MEDIA_ASSET", id: assetId }),
      });
      if (res.ok) {
        await refreshMediaList(showTrashMedia);
        pushToast({ tone: "success", title: t("adminStudio.trash.restoredSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setDeletingAssetId(null);
    }
  }

  async function handleCopyMediaUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      pushToast({ tone: "info", title: t("adminStudio.addressCopiedToast"), description: url });
    } catch {
      pushToast({ tone: "error", title: t("adminStudio.addressCopyFailedToast") });
    }
  }

  async function handleDeleteAsset(assetId: string) {
    setDeletingAssetId(assetId);
    try {
      const res = await fetch(`/api/admin/media/${assetId}`, { method: "DELETE" });
      if (res.ok) {
        setMedia((prev) => prev.filter((a) => a.id !== assetId));
        pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
      } else {
        pushToast({ tone: "error", title: t("errors.generic") });
      }
    } finally {
      setDeletingAssetId(null);
    }
  }

  /**
   * Exclui em lote (soft delete) os arquivos de mídia selecionados (`POST /api/admin/media/bulk`)
   * e recarrega a biblioteca atual.
   *
   * @returns Promessa resolvida ao fim do request (sucesso ou erro já sinalizado por toast).
   * @throws Nunca lança — falhas de rede/HTTP viram toast de erro.
   * @example
   * await handleBulkDeleteSelected(); // POST /api/admin/media/bulk { ids: sel.selectedIds, action: "delete" }
   */
  async function handleBulkDeleteSelected(): Promise<void> {
    if (sel.count === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      const res = await adminApiFetch<AdminBulkResult>("/api/admin/media/bulk", {
        method: "POST",
        body: { ids: sel.selectedIds, action: "delete" },
      });
      if (!res.ok || res.data === null) {
        pushToast({ tone: "error", title: t(res.messageKey ?? "errors.generic") });
        return;
      }
      const { updated, failed } = res.data;
      if (failed.length > 0) {
        pushToast({
          tone: updated === 0 ? "error" : "info",
          title: t("adminStudio.bulkActions.partial", { count: updated, failed: failed.length }),
        });
      } else {
        pushToast({
          tone: "success",
          title: t("adminStudio.bulkActions.deletedCount", { count: updated }),
        });
      }
      sel.clear();
      await refreshMediaList(showTrashMedia);
    } finally {
      setBulkBusy(false);
    }
  }

  return (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={mediaSearch}
            onSearchChange={(val) => {
              setMediaSearch(val);
              setMediaPage(1);
            }}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={filteredMedia.length}
            filters={
              <>
                {!showTrashMedia && pagedMedia.length > 0 ? (
                  <BulkCheckbox
                    checked={sel.allSelected}
                    indeterminate={sel.count > 0 && !sel.allSelected}
                    label={t("adminStudio.bulk.selectAll")}
                    onChange={sel.toggleAll}
                    disabled={bulkBusy}
                  />
                ) : null}
                <select
                  aria-label={t("adminStudio.table.type")}
                  title={t("adminStudio.table.type")}
                  value={mediaKindFilter}
                  onChange={(e) => {
                    setMediaKindFilter(e.target.value as "ALL" | "IMAGE" | "AUDIO_CLIP" | "VIDEO_CLIP");
                    setMediaPage(1);
                  }}
                  className="jp-input jp-toolbar-select"
                >
                  <option value="ALL">{t("adminStudio.exercises.allTypes")}</option>
                  <option value="IMAGE">{t("adminStudio.stockKindPhoto")}</option>
                  <option value="AUDIO_CLIP">{t("adminStudio.materials.typeAudio")}</option>
                  <option value="VIDEO_CLIP">{t("adminStudio.materials.typeVideo")}</option>
                </select>
              </>
            }
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <AdminTrashToggle
                  showingTrash={showTrashMedia}
                  loading={loadingTrashMedia}
                  onToggle={() => void handleToggleMediaTrash()}
                />
                {!showTrashMedia ? (
                  <AdminActionButton
                    icon={<Plus className="h-3.5 w-3.5" />}
                    label={t("adminStudio.addMediaCta")}
                    tooltip={t("adminStudio.addMediaCta")}
                    variant="primary"
                    onClick={() => openMediaPicker()}
                  />
                ) : null}
              </div>
            }
          />

          {!showTrashMedia ? (
            <BulkActionsBar count={sel.count} onClear={sel.clear}>
              <ConfirmInlineAction
                triggerLabel={t("adminStudio.bulkActions.delete")}
                triggerTooltip={t("adminStudio.bulkActions.delete")}
                confirmMessage={t("adminStudio.bulkActions.confirmDelete")}
                confirmLabel={t("adminStudio.bulkActions.confirmLabel")}
                cancelLabel={t("adminStudio.cancelCta")}
                loading={bulkBusy}
                onConfirm={handleBulkDeleteSelected}
              />
            </BulkActionsBar>
          ) : null}

          {filteredMedia.length === 0 ? (
            <EmptyStateCard
              icon={<ImageIcon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("adminStudio.emptyMediaLibrary")}
              description={t("adminStudio.mediaProvidersSubtitle")}
              action={
                <AdminActionButton
                  icon={<Plus className="h-3.5 w-3.5" />}
                  label={t("adminStudio.addMediaCta")}
                  tooltip={t("adminStudio.addMediaCta")}
                  variant="primary"
                  onClick={() => openMediaPicker()}
                />
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
                {pagedMedia.map((asset, idx) => (
                  <article
                    key={asset.id}
                    className={`flex flex-col justify-between gap-4 border-[var(--color-hairline)] p-5 ${
                      idx > 0 ? "border-t" : ""
                    } ${idx < 2 ? "md:border-t-0" : "md:border-t"} ${
                      idx % 2 === 1 ? "md:border-l" : "md:border-l-0"
                    } ${idx < 3 ? "lg:border-t-0" : "lg:border-t"} ${
                      idx % 3 === 0 ? "lg:border-l-0" : "lg:border-l"
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="aspect-[16/10] overflow-hidden rounded-card border border-[var(--color-hairline)] bg-[var(--color-subtle)]">
                        {asset.kind === "AUDIO_CLIP" ? (
                          <div className="flex h-full flex-col items-center justify-center gap-2 p-3">
                            <Headphones className="h-5 w-5 text-[var(--admin-accent)]" aria-hidden="true" />
                            <audio src={asset.publicUrl} controls preload="metadata" className="w-full" />
                          </div>
                        ) : asset.kind === "VIDEO_CLIP" ? (
                          <video
                            src={asset.publicUrl}
                            controls
                            preload="metadata"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={asset.publicUrl}
                            alt={asset.altPt}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        )}
                      </div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-body font-medium text-[var(--color-primary)]">
                          {asset.altPt}
                        </p>
                        {!showTrashMedia ? (
                          <BulkCheckbox
                            checked={sel.isSelected(asset.id)}
                            label={`${t("adminStudio.bulk.selectRow")}: ${asset.altPt}`}
                            onChange={() => sel.toggle(asset.id)}
                            disabled={bulkBusy}
                          />
                        ) : null}
                      </div>
                      <p className="text-meta text-[var(--admin-text-muted)] tabular-nums">
                        {mediaSourceLabel(asset.sourceProvider)} ·{" "}
                        {Math.max(1, Math.round(asset.fileSizeBytes / 1024))} KB
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-hairline)] pt-3">
                      {asset.deletedAt ? (
                        <AdminRestoreButton
                          itemLabel={asset.altPt}
                          loading={deletingAssetId === asset.id}
                          onRestore={() => void handleRestoreAsset(asset.id)}
                        />
                      ) : (
                        <>
                          <AdminActionButton
                            icon={<Copy className="h-3.5 w-3.5" />}
                            label={t("adminStudio.copyAddressCta")}
                            tooltip={`${t("adminStudio.copyAddressCta")}: ${asset.altPt}`}
                            className="flex-1"
                            onClick={() => void handleCopyMediaUrl(asset.publicUrl)}
                          />
                          <ConfirmInlineAction
                            triggerLabel={t("adminStudio.deleteCta")}
                            triggerSrSuffix={asset.altPt}
                            confirmMessage={t("adminStudio.confirmDeleteTitle")}
                            confirmLabel={t("adminStudio.confirmDeleteCta")}
                            cancelLabel={t("adminStudio.cancelCta")}
                            loading={deletingAssetId === asset.id}
                            onConfirm={() => handleDeleteAsset(asset.id)}
                          />
                        </>
                      )}
                    </div>
                  </article>
                ))}
              </div>
              <AdminPagination
                totalItems={filteredMedia.length}
                page={mediaPage}
                pageSize={mediaPageSize}
                pageSizeOptions={[9, 18, 36]}
                onPageChange={setMediaPage}
                onPageSizeChange={setMediaPageSize}
              />
            </>
          )}
        </section>
  );
}
