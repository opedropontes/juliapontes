"use client";

import { ContentBlogPanel } from "@/components/admin/content/ContentBlogPanel";
import type { BlogEditorDraft } from "@/components/admin/content/types";
import { MediaLibraryModal } from "@/components/admin/MediaLibraryModal";
import { useAdminStudioFocus } from "@/components/admin/ui";
import type { AdminBlogPostRecord, MediaAssetRecord } from "@/domain/admin/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import { useEffect, useState } from "react";

export interface SiteArticlesClientProps {
  readonly initialPosts: readonly AdminBlogPostRecord[];
  readonly initialTaxonomy: TaxonomySnapshot;
}

/**
 * Cliente da página `/admin/site/artigos`: mantém o rascunho do editor (Modo Estúdio Expandido),
 * a taxonomia inline e o picker de mídia compartilhado ao redor do `ContentBlogPanel`.
 *
 * @param props Posts iniciais e snapshot de taxonomia pré-carregados no servidor.
 * @returns Painel de artigos + `MediaLibraryModal` compartilhado.
 * @throws Nunca lança — erros de API viram toasts nos painéis filhos.
 * @example
 * <SiteArticlesClient initialPosts={posts} initialTaxonomy={tax} />
 */
export function SiteArticlesClient({ initialPosts, initialTaxonomy }: SiteArticlesClientProps) {
  const { setFocusMode } = useAdminStudioFocus();
  const [posts, setPosts] = useState<readonly AdminBlogPostRecord[]>(initialPosts);
  const [taxonomy, setTaxonomy] = useState<TaxonomySnapshot>(initialTaxonomy);
  const [draft, setDraft] = useState<BlogEditorDraft | null>(null);
  const [mediaPicker, setMediaPicker] = useState<((asset: MediaAssetRecord) => void) | null>(null);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);

  useEffect(() => {
    setFocusMode(draft !== null);
    return () => setFocusMode(false);
  }, [draft, setFocusMode]);

  function openMediaPicker(onSelect?: (asset: MediaAssetRecord) => void) {
    setMediaPicker(() => onSelect ?? null);
    setMediaPickerOpen(true);
  }

  return (
    <>
      <ContentBlogPanel
        posts={posts}
        setPosts={setPosts}
        draft={draft}
        setDraft={setDraft}
        taxonomy={taxonomy}
        setTaxonomy={setTaxonomy}
        openMediaPicker={openMediaPicker}
      />
      <MediaLibraryModal
        open={mediaPickerOpen}
        onClose={() => {
          setMediaPickerOpen(false);
          setMediaPicker(null);
        }}
        onSelectAsset={(asset) => {
          mediaPicker?.(asset);
        }}
      />
    </>
  );
}
