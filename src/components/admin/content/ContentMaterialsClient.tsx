"use client";

import { ContentMaterialsPanel } from "@/components/admin/content/ContentMaterialsPanel";
import { MediaLibraryModal } from "@/components/admin/MediaLibraryModal";
import type { AdminFreeResourceRecord, MediaAssetRecord } from "@/domain/admin/types";
import type { SupportMaterialRecord, TaxonomySnapshot } from "@/domain/taxonomy/types";
import { useState } from "react";

export interface ContentMaterialsClientProps {
  readonly initialMaterials: readonly SupportMaterialRecord[];
  readonly initialResources: readonly AdminFreeResourceRecord[];
  readonly initialTaxonomy: TaxonomySnapshot;
  readonly initialMedia: readonly MediaAssetRecord[];
}

/**
 * Cliente das páginas de Materiais de Apoio (`/admin/ensino/materiais`) e Área Gratuita
 * (`/admin/site/area-gratuita`): mantém materiais, recursos legados, taxonomia inline e o
 * picker de mídia compartilhado ao redor do `ContentMaterialsPanel`.
 *
 * @param props Listas iniciais (materiais, recursos, taxonomia e mídia) pré-carregadas no servidor.
 * @returns Painel de materiais + `MediaLibraryModal` compartilhado.
 * @throws Nunca lança — erros de API viram toasts no painel filho.
 * @example
 * <ContentMaterialsClient initialMaterials={mats} initialResources={res} initialTaxonomy={tax} initialMedia={media} />
 */
export function ContentMaterialsClient({
  initialMaterials,
  initialResources,
  initialTaxonomy,
  initialMedia,
}: ContentMaterialsClientProps) {
  const [materials, setMaterials] = useState<readonly SupportMaterialRecord[]>(initialMaterials);
  const [resources, setResources] = useState<readonly AdminFreeResourceRecord[]>(initialResources);
  const [taxonomy, setTaxonomy] = useState<TaxonomySnapshot>(initialTaxonomy);
  const [media, setMedia] = useState<readonly MediaAssetRecord[]>(initialMedia);
  const [mediaPicker, setMediaPicker] = useState<((asset: MediaAssetRecord) => void) | null>(null);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);

  function openMediaPicker(onSelect?: (asset: MediaAssetRecord) => void) {
    setMediaPicker(() => onSelect ?? null);
    setMediaPickerOpen(true);
  }

  return (
    <>
      <ContentMaterialsPanel
        materials={materials}
        setMaterials={setMaterials}
        resources={resources}
        setResources={setResources}
        taxonomy={taxonomy}
        setTaxonomy={setTaxonomy}
        media={media}
        openMediaPicker={openMediaPicker}
      />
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
