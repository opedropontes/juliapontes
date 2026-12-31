"use client";

import { useAdminToast } from "@/components/admin/ui";
import type { UiThemeBrand } from "@/domain/content/types";
import { useTranslateKey } from "@/i18n/translate-key";
import { useTranslations } from "next-intl";
import { useState, type ChangeEvent } from "react";
import {
  BRAND_ASSET_MIME_TYPES,
  BRAND_MAX_UPLOAD_BYTES,
  BRAND_UPLOAD_ACCEPT,
  withBrandAsset,
  type BrandAssetSlot,
} from "./types";

export interface AppearanceBrandPanelProps {
  readonly brand: UiThemeBrand;
  readonly onChange: (next: UiThemeBrand) => void;
}

/**
 * Painel "Marca" do `/admin/aparencia`: envia logo claro, logo escuro e favicon para a
 * biblioteca de mídia (`POST /api/admin/media/upload`, PNG/WEBP/SVG ≤ 1 MB — o SVG é
 * sanitizado no servidor), mostra a pré-visualização via `/api/media/<id>`, permite remover
 * e edita os textos alternativos PT/IT. O `assetId` fica no rascunho até "Salvar aparência".
 *
 * @param props Marca em edição e callback de mudança.
 * @returns Seção "Marca" com os 3 slots de imagem e os campos de descrição.
 * @throws Nunca lança — falhas de upload viram toasts com a `messageKey` da API.
 * @example
 * <AppearanceBrandPanel brand={theme.brand} onChange={(brand) => setTheme({ ...theme, brand })} />
 */
export function AppearanceBrandPanel({ brand, onChange }: AppearanceBrandPanelProps) {
  const t = useTranslations("adminStudio.appearance");
  const tErr = useTranslations("adminStudio.appearance.errors");
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();
  const [uploading, setUploading] = useState<BrandAssetSlot | null>(null);

  const slots: ReadonlyArray<{
    readonly slot: BrandAssetSlot;
    readonly inputId: string;
    readonly label: string;
    readonly previewAria: string;
    readonly previewClassName: string;
    readonly emptyText: string;
    readonly uploadAlt: string;
  }> = [
    {
      slot: "logoLightAssetId",
      inputId: "appearance-logo-light-file",
      label: t("logoLightLabel"),
      previewAria: t("logoPreviewAria"),
      previewClassName: "h-10 w-auto max-w-full rounded-card bg-[var(--color-surface)] p-1",
      emptyText: t("noLogo"),
      uploadAlt: brand.logoAltPt.trim() || t("logoAltFallback"),
    },
    {
      slot: "logoDarkAssetId",
      inputId: "appearance-logo-dark-file",
      label: t("logoDarkLabel"),
      previewAria: t("logoPreviewAria"),
      previewClassName: "h-10 w-auto max-w-full rounded-card bg-[var(--admin-text)] p-1",
      emptyText: t("noLogo"),
      uploadAlt: brand.logoAltPt.trim() || t("logoAltFallback"),
    },
    {
      slot: "faviconAssetId",
      inputId: "appearance-favicon-file",
      label: t("faviconLabel"),
      previewAria: t("faviconPreviewAria"),
      previewClassName: "h-10 w-10 object-contain",
      emptyText: t("noFavicon"),
      uploadAlt: brand.logoAltPt.trim() || t("faviconAltFallback"),
    },
  ];

  async function handleFile(slot: BrandAssetSlot, uploadAlt: string, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!BRAND_ASSET_MIME_TYPES.has(file.type)) {
      pushToast({ tone: "error", title: tErr("fileType") });
      return;
    }
    if (file.size > BRAND_MAX_UPLOAD_BYTES) {
      pushToast({ tone: "error", title: tErr("fileTooLarge") });
      return;
    }

    setUploading(slot);
    try {
      const formData = new FormData();
      formData.append("file", file);
      // O endpoint de mídia exige descrição acessível (altPt); usa a descrição do logo ou o fallback.
      formData.append("altPt", uploadAlt);
      if (brand.logoAltIt.trim()) formData.append("altIt", brand.logoAltIt.trim());

      const res = await fetch("/api/admin/media/upload", { method: "POST", body: formData });
      const data = (await res.json().catch(() => ({}))) as {
        readonly asset?: { readonly id: string };
        readonly error?: { readonly messageKey?: string };
      };
      if (!res.ok || !data.asset) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "adminStudio.appearance.errors.uploadFailed"),
        });
        return;
      }
      onChange(withBrandAsset(brand, slot, data.asset.id));
      pushToast({ tone: "success", title: t("uploadSuccess") });
    } catch {
      pushToast({ tone: "error", title: tErr("uploadFailed") });
    } finally {
      setUploading(null);
    }
  }

  return (
    <section
      aria-labelledby="appearance-brand-title"
      className="flex flex-col gap-4 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="appearance-brand-title" className="font-serif text-reading text-[var(--admin-text)]">
          {t("brandTitle")}
        </h2>
        <p className="text-meta text-[var(--admin-text-muted)]">{t("brandHint")}</p>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        {slots.map((config) => {
          const assetId = brand[config.slot];
          const busy = uploading === config.slot;
          return (
            <div
              key={config.slot}
              className="flex flex-col gap-2 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] p-3"
            >
              <label
                htmlFor={config.inputId}
                className="text-body font-semibold text-[var(--admin-text)]"
              >
                {config.label}
              </label>
              {assetId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/media/${assetId}`}
                  alt={config.previewAria}
                  className={config.previewClassName}
                />
              ) : (
                <p className="text-meta text-[var(--admin-text-muted)]">{config.emptyText}</p>
              )}
              <input
                id={config.inputId}
                type="file"
                accept={BRAND_UPLOAD_ACCEPT}
                disabled={busy}
                onChange={(event) => {
                  void handleFile(config.slot, config.uploadAlt, event);
                }}
                className="max-w-full cursor-pointer text-meta text-[var(--admin-text)] file:mr-2 file:min-h-6 file:cursor-pointer file:rounded-control file:border file:border-[var(--admin-border-strong)] file:bg-[var(--admin-surface)] file:px-2.5 file:py-1 file:text-meta file:font-medium file:text-[var(--admin-text)]"
              />
              <div className="flex flex-wrap items-center gap-2">
                {busy ? (
                  <p className="text-meta text-[var(--admin-accent)]">{t("uploadingCta")}</p>
                ) : null}
                {assetId ? (
                  <button
                    type="button"
                    onClick={() => onChange(withBrandAsset(brand, config.slot, null))}
                    className="inline-flex min-h-6 items-center rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2.5 py-1 text-meta font-medium text-[var(--admin-text)] hover:bg-[var(--admin-surface-muted)]"
                  >
                    {t("removeCta")}
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="appearance-logo-alt-pt"
            className="text-meta font-medium text-[var(--admin-text-muted)]"
          >
            {t("logoAltPtLabel")}
          </label>
          <input
            id="appearance-logo-alt-pt"
            type="text"
            maxLength={200}
            value={brand.logoAltPt}
            onChange={(event) => onChange({ ...brand, logoAltPt: event.target.value })}
            className="jp-input"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="appearance-logo-alt-it"
            className="text-meta font-medium text-[var(--admin-text-muted)]"
          >
            {t("logoAltItLabel")}
          </label>
          <input
            id="appearance-logo-alt-it"
            type="text"
            maxLength={200}
            value={brand.logoAltIt}
            onChange={(event) => onChange({ ...brand, logoAltIt: event.target.value })}
            className="jp-input"
          />
        </div>
      </div>
    </section>
  );
}
