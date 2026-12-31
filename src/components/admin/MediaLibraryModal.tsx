"use client";

import { Check, Download, FolderOpen, Image as ImageIcon, Search, Settings, Upload, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTranslateKey } from "@/i18n/translate-key";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { Link } from "@/i18n/navigation";
import type {
  MediaAssetRecord,
  StockMediaProvider,
  StockMediaSearchResult,
} from "@/domain/admin/types";

const PROVIDER_LABELS: Record<StockMediaProvider, string> = {
  UNSPLASH: "Unsplash",
  PEXELS: "Pexels",
  PIXABAY: "Pixabay",
};

export interface MediaLibraryModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onSelectAsset: (asset: MediaAssetRecord) => void;
}

export function MediaLibraryModal({
  open,
  onClose,
  onSelectAsset,
}: MediaLibraryModalProps) {
  const t = useTranslations();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<"library" | "stock">("library");
  const [assets, setAssets] = useState<readonly MediaAssetRecord[]>([]);
  const [loadingAssets, setLoadingAssets] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [feedback, setFeedback] = useState<{ readonly tone: "success" | "danger" | "info"; readonly text: string } | null>(null);

  // Upload state
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadAltPt, setUploadAltPt] = useState("");
  const [uploadAltIt, setUploadAltIt] = useState("");
  const [uploading, setUploading] = useState(false);

  // Stock search state
  const [configuredProviders, setConfiguredProviders] = useState<readonly StockMediaProvider[]>([]);
  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState<"ALL" | StockMediaProvider>("ALL");
  const [kind, setKind] = useState<"photo" | "illustration" | "video">("photo");
  const [stockItems, setStockItems] = useState<readonly StockMediaSearchResult[]>([]);
  const [stockDemoMode, setStockDemoMode] = useState(false);
  const [searchingStock, setSearchingStock] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);

  /**
   * Busca a biblioteca de mídia (assets + provedores configurados).
   * Falha de rede ou HTTP vira `loadError` — nunca é mascarada como biblioteca vazia (issue #42).
   *
   * @returns Nada.
   * @throws Nunca lança — qualquer erro é capturado e sinalizado em `loadError`.
   *
   * @example
   * await loadAssets(); // disparado ao abrir o modal ou pelo botão "Tentar novamente"
   */
  const loadAssets = useCallback(async (): Promise<void> => {
    setLoadingAssets(true);
    setLoadError(false);
    try {
      const res = await fetch("/api/admin/media", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        readonly assets?: readonly MediaAssetRecord[];
        readonly configuredProviders?: readonly StockMediaProvider[];
      };
      setAssets(data.assets ?? []);
      const activeProviders = data.configuredProviders ?? [];
      setConfiguredProviders(activeProviders);
      setProvider(activeProviders.length === 1 ? activeProviders[0]! : "ALL");
    } catch {
      setLoadError(true);
    } finally {
      setLoadingAssets(false);
    }
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      void loadAssets();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, loadAssets]);

  const loadErrorCallout = (
    <ErrorRetryCallout onRetry={() => void loadAssets()} />
  );

  const translateKey = useTranslateKey();

  async function handleUploadSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!uploadFile || !uploadAltPt.trim()) {
      setFeedback({ tone: "danger", text: t("adminStudio.errors.emptyMediaFile") });
      return;
    }

    setUploading(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append("file", uploadFile);
      formData.append("altPt", uploadAltPt.trim());
      if (uploadAltIt.trim()) formData.append("altIt", uploadAltIt.trim());

      const res = await fetch("/api/admin/media/upload", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as {
        readonly asset?: MediaAssetRecord;
        readonly error?: { readonly messageKey?: string };
      };
      if (!res.ok || !data.asset) {
        setFeedback({
          tone: "danger",
          text: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }

      setAssets((prev) => [data.asset!, ...prev]);
      setUploadFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setUploadAltPt("");
      setUploadAltIt("");
      onSelectAsset(data.asset);
      onClose();
    } catch {
      setFeedback({ tone: "danger", text: t("errors.generic") });
    } finally {
      setUploading(false);
    }
  }

  async function handleStockSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!query.trim()) return;
    setSearchingStock(true);
    setFeedback(null);
    try {
      const params = new URLSearchParams({
        q: query.trim(),
        provider,
        kind,
        page: "1",
      });
      const res = await fetch(`/api/admin/media/stock/search?${params.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        readonly items?: readonly StockMediaSearchResult[];
        readonly demoMode?: boolean;
        readonly error?: { readonly messageKey?: string };
      };
      if (!res.ok) {
        setFeedback({
          tone: "danger",
          text: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      setStockItems(data.items ?? []);
      setStockDemoMode(Boolean(data.demoMode));
    } catch {
      setFeedback({ tone: "danger", text: t("errors.generic") });
    } finally {
      setSearchingStock(false);
    }
  }

  async function handleImportStock(item: StockMediaSearchResult) {
    const key = `${item.provider}:${item.externalId}`;
    setImportingId(key);
    setFeedback(null);
    try {
      // No modo demonstração local com caminhos /images/*, seleciona direto sem disparar fetch externo
      if (item.downloadUrl.startsWith("/images/")) {
        const localAsset: MediaAssetRecord = {
          id: `local-${item.externalId}`,
          kind: item.kind,
          sourceProvider: item.provider,
          externalId: item.externalId,
          r2ObjectKey: item.downloadUrl,
          publicUrl: item.downloadUrl,
          fileName: item.downloadUrl.split("/").pop() ?? "imagem.png",
          mimeType: "image/png",
          fileSizeBytes: 0,
          width: item.width,
          height: item.height,
          altPt: item.altSuggestion,
          altIt: null,
          authorName: item.authorName,
          authorUrl: null,
          licenseLabel: item.licenseLabel,
          createdAt: new Date().toISOString(),
        };
        onSelectAsset(localAsset);
        onClose();
        return;
      }

      const res = await fetch("/api/admin/media/stock/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: item.provider,
          externalId: item.externalId,
          downloadUrl: item.downloadUrl,
          kind: item.kind,
          altPt: item.altSuggestion.slice(0, 220),
          authorName: item.authorName,
          authorUrl: item.authorUrl ?? undefined,
          licenseLabel: item.licenseLabel,
          unsplashDownloadLocation: item.unsplashDownloadLocation ?? undefined,
        }),
      });

      const data = (await res.json()) as {
        readonly asset?: MediaAssetRecord;
        readonly error?: { readonly messageKey?: string };
      };
      if (!res.ok || !data.asset) {
        setFeedback({
          tone: "danger",
          text: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }

      setAssets((prev) => [data.asset!, ...prev]);
      onSelectAsset(data.asset);
      onClose();
    } catch {
      setFeedback({ tone: "danger", text: t("errors.generic") });
    } finally {
      setImportingId(null);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="media-library-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="jp-dialog jp-dialog-wide"
    >
      <div className="flex flex-col gap-5 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-hairline)] pb-3">
          <h2
            id="media-library-title"
            className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]"
          >
            {t("adminStudio.mediaModalTitle")}
          </h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            title={t("adminStudio.cancelCta")}
            className="gap-1.5"
            onClick={onClose}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("adminStudio.cancelCta")}</span>
          </Button>
        </div>

        <div
          className="flex gap-1.5 border-b border-[var(--admin-border)] pb-3"
          role="tablist"
          aria-label={t("adminStudio.mediaModalTitle")}
        >
          <button
            type="button"
            role="tab"
            id="media-tab-library"
            aria-controls="media-panel-library"
            title={t("adminStudio.mediaTabLibrary")}
            aria-selected={activeTab === "library"}
            onClick={() => setActiveTab("library")}
            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-pill border px-3.5 py-1.5 text-meta font-medium transition-colors ${
              activeTab === "library"
                ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("adminStudio.mediaTabLibrary")}</span>
          </button>
          <button
            type="button"
            role="tab"
            id="media-tab-stock"
            aria-controls="media-panel-stock"
            title={t("adminStudio.mediaTabStock")}
            aria-selected={activeTab === "stock"}
            onClick={() => setActiveTab("stock")}
            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-pill border px-3.5 py-1.5 text-meta font-medium transition-colors ${
              activeTab === "stock"
                ? "border-[var(--admin-accent)] bg-[var(--admin-accent)] text-[var(--admin-on-accent)]"
                : "border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("adminStudio.mediaTabStock")}</span>
          </button>
        </div>

        {feedback ? (
          <EditorialCallout tone={feedback.tone}>{feedback.text}</EditorialCallout>
        ) : null}

        {activeTab === "library" ? (
          <div
            key="media-tab-library"
            id="media-panel-library"
            role="tabpanel"
            aria-labelledby="media-tab-library"
            tabIndex={0}
            className="flex flex-col gap-5"
          >
            <form
              key="upload-form"
              onSubmit={(e) => void handleUploadSubmit(e)}
              className="grid grid-cols-1 gap-3 rounded-card border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-4 sm:grid-cols-2"
            >
              <div className="flex flex-col gap-1 sm:col-span-2">
                <label htmlFor="modal-upload-file" className="text-meta font-medium text-[var(--color-primary)]">
                  {t("adminStudio.uploadLabel")}
                </label>
                <input
                  ref={fileInputRef}
                  id="modal-upload-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,audio/mpeg,audio/ogg,audio/wav,audio/mp4"
                  onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                  className="jp-input text-meta"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="modal-upload-alt-pt" className="text-meta font-medium text-[var(--color-primary)]">
                  {t("adminStudio.uploadAltPtLabel")}
                </label>
                <input
                  id="modal-upload-alt-pt"
                  type="text"
                  value={uploadAltPt}
                  onChange={(e) => setUploadAltPt(e.target.value)}
                  className="jp-input"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="modal-upload-alt-it" className="text-meta font-medium text-[var(--color-primary)]">
                  {t("adminStudio.uploadAltItLabel")}
                </label>
                <input
                  id="modal-upload-alt-it"
                  type="text"
                  value={uploadAltIt}
                  onChange={(e) => setUploadAltIt(e.target.value)}
                  className="jp-input"
                />
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  size="sm"
                  title={t("adminStudio.uploadCta")}
                  className="gap-1.5"
                  disabled={uploading}
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{uploading ? t("adminStudio.savingCta") : t("adminStudio.uploadCta")}</span>
                </Button>
              </div>
            </form>

            {loadingAssets ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="jp-skeleton h-32 rounded-card" />
                <div className="jp-skeleton h-32 rounded-card" />
                <div className="jp-skeleton h-32 rounded-card" />
              </div>
            ) : loadError ? (
              loadErrorCallout
            ) : assets.length === 0 ? (
              <p className="text-body text-[var(--color-secondary)]">
                {t("adminStudio.emptyMediaLibrary")}
              </p>
            ) : (
              <div className="grid max-h-[280px] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3">
                {assets.map((asset) => (
                  <div
                    key={asset.id}
                    className="flex flex-col justify-between gap-2 rounded-card border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-2"
                  >
                    <div className="aspect-[16/10] overflow-hidden rounded-card bg-[var(--color-subtle)]">
                      {asset.kind === "AUDIO_CLIP" ? (
                        <div className="flex h-full flex-col items-center justify-center gap-2 p-2">
                          <span className="text-meta font-semibold uppercase tracking-wide text-[var(--admin-accent)]">
                            {t("adminStudio.enums.resourceType.AUDIO")}
                          </span>
                          <audio src={asset.publicUrl} controls preload="metadata" className="w-full" />
                        </div>
                      ) : asset.kind === "VIDEO_CLIP" ? (
                        <video src={asset.publicUrl} muted preload="metadata" className="h-full w-full object-cover" />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={asset.publicUrl} alt={asset.altPt} className="h-full w-full object-cover" />
                      )}
                    </div>
                    <p className="line-clamp-2 text-meta text-[var(--color-secondary)]">
                      {asset.altPt}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      title={t("adminStudio.useMediaCta")}
                      className="gap-1.5"
                      onClick={() => {
                        onSelectAsset(asset);
                        onClose();
                      }}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t("adminStudio.useMediaCta")}</span>
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div
            key="media-tab-stock"
            id="media-panel-stock"
            role="tabpanel"
            aria-labelledby="media-tab-stock"
            tabIndex={0}
            className="flex flex-col gap-4"
          >
            {loadError ? (
              loadErrorCallout
            ) : configuredProviders.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-card border border-dashed border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/50 px-6 py-10 text-center">
                <ImageIcon className="h-6 w-6 text-[var(--admin-text-muted)]" aria-hidden="true" />
                <p className="text-body font-semibold text-[var(--admin-text)]">
                  {t("adminStudio.stockNoProvidersTitle")}
                </p>
                <p className="max-w-[44ch] text-meta leading-relaxed text-[var(--admin-text-muted)]">
                  {t("adminStudio.stockNoProvidersBody")}
                </p>
                <Link
                  href="/admin/integracoes"
                  title={t("adminStudio.configureStockProvidersCta")}
                  onClick={onClose}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-control border border-[var(--admin-accent)] bg-[var(--admin-accent)] px-3.5 py-1.5 text-meta font-medium text-[var(--admin-on-accent)] hover:bg-[var(--admin-accent-hover)]"
                >
                  <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("adminStudio.configureStockProvidersCta")}</span>
                </Link>
              </div>
            ) : (
              <>
                <form
                  key="stock-search-form"
                  onSubmit={(e) => void handleStockSearch(e)}
                  className="flex flex-wrap items-end gap-2"
                >
                  <div className="flex min-w-[200px] flex-1 flex-col gap-1">
                    <label htmlFor="stock-search-input" className="text-meta font-medium text-[var(--color-primary)]">
                      {t("adminStudio.stockSearchLabel")}
                    </label>
                    <input
                      id="stock-search-input"
                      type="search"
                      placeholder={t("adminStudio.stockSearchPlaceholder")}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      className="jp-input"
                    />
                  </div>
                  <select
                    value={provider}
                    onChange={(e) => setProvider(e.target.value as "ALL" | StockMediaProvider)}
                    aria-label={t("adminStudio.table.provider")}
                    title={t("adminStudio.table.provider")}
                    className="jp-input w-auto"
                  >
                    {configuredProviders.length > 1 ? (
                      <option value="ALL">{t("adminStudio.stockProviderAll")}</option>
                    ) : null}
                    {configuredProviders.map((prov) => (
                      <option key={prov} value={prov}>
                        {PROVIDER_LABELS[prov]}
                      </option>
                    ))}
                  </select>
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value as "photo" | "illustration" | "video")}
                    aria-label={t("adminStudio.table.type")}
                    title={t("adminStudio.table.type")}
                    className="jp-input w-auto"
                  >
                    <option value="photo">{t("adminStudio.stockKindPhoto")}</option>
                    <option value="illustration">{t("adminStudio.stockKindIllustration")}</option>
                    <option value="video">{t("adminStudio.stockKindVideo")}</option>
                  </select>
                  <Button
                    type="submit"
                    title={t("adminStudio.stockSearchCta")}
                    className="gap-1.5"
                    disabled={searchingStock}
                  >
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t("adminStudio.stockSearchCta")}</span>
                  </Button>
                </form>

                {stockDemoMode ? (
                  <EditorialCallout tone="info">{t("adminStudio.stockDemoBanner")}</EditorialCallout>
                ) : null}

                <div className="grid max-h-[300px] grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-3">
                  {stockItems.map((item) => {
                    const itemKey = `${item.provider}:${item.externalId}`;
                    const previewSrc = item.previewUrl.startsWith("/images/")
                      ? item.previewUrl
                      : `/api/admin/media/stock/preview?url=${encodeURIComponent(item.previewUrl)}`;
                    return (
                      <div
                        key={itemKey}
                        className="flex flex-col justify-between gap-2 rounded-card border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-2"
                      >
                        <div className="aspect-[16/10] overflow-hidden rounded-card bg-[var(--color-subtle)]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={previewSrc} alt={item.altSuggestion} className="h-full w-full object-cover" />
                        </div>
                        <div className="text-meta text-[var(--color-secondary)]">
                          <p className="font-medium text-[var(--color-primary)]">{item.authorName}</p>
                          <p>{item.provider} · {item.licenseLabel}</p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          title={t("adminStudio.importAndUseCta")}
                          className="gap-1.5"
                          disabled={importingId === itemKey}
                          onClick={() => void handleImportStock(item)}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t("adminStudio.importAndUseCta")}</span>
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
