"use client";

import { ContentMediaPanel } from "@/components/admin/content/ContentMediaPanel";
import { MediaLibraryModal } from "@/components/admin/MediaLibraryModal";
import type { MediaAssetRecord } from "@/domain/admin/types";
import { useState } from "react";

export interface SiteMediaClientProps {
  readonly initialMedia: readonly MediaAssetRecord[];
}

/**
 * Cliente da página `/admin/site/midia`: mantém a biblioteca de mídia em estado e abre o
 * `MediaLibraryModal` compartilhado ao redor do `ContentMediaPanel`.
 *
 * @param props Biblioteca de mídia pré-carregada no servidor.
 * @returns Painel de mídia + `MediaLibraryModal` compartilhado.
 * @throws Nunca lança — erros de API viram toasts no painel filho.
 * @example
 * <SiteMediaClient initialMedia={media} />
 */
export function SiteMediaClient({ initialMedia }: SiteMediaClientProps) {
  const [media, setMedia] = useState<readonly MediaAssetRecord[]>(initialMedia);
  const [mediaPicker, setMediaPicker] = useState<((asset: MediaAssetRecord) => void) | null>(null);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);

  function openMediaPicker(onSelect?: (asset: MediaAssetRecord) => void) {
    setMediaPicker(() => onSelect ?? null);
    setMediaPickerOpen(true);
  }

  return (
    <>
      <ContentMediaPanel media={media} setMedia={setMedia} openMediaPicker={openMediaPicker} />
      <MediaLibraryModal
        open={mediaPickerOpen}
        onClose={() => {
          setMediaPickerOpen(false);
          setMediaPicker(null);
        }}
        onSelectAsset={(asset) => {
          if (!asset.id.startsWith("local-")) {
            setMedia((prev) => (prev.some((a) => a.id === asset.id) ? prev : [asset, ...prev]));
          }
          mediaPicker?.(asset);
        }}
      />
    </>
  );
}
