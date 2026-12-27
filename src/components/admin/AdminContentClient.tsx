"use client";

import { MediaLibraryModal } from "@/components/admin/MediaLibraryModal";
import { SegmentedControl, useAdminStudioFocus } from "@/components/admin/ui";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type {
  AdminBlogPostRecord,
  AdminFreeResourceRecord,
  MediaAssetRecord,
} from "@/domain/admin/types";
import type { SupportMaterialRecord, TaxonomySnapshot } from "@/domain/taxonomy/types";
import { ContentBlogPanel } from "./content/ContentBlogPanel";
import { ContentMaterialsPanel } from "./content/ContentMaterialsPanel";
import { ContentMediaPanel } from "./content/ContentMediaPanel";
import { ContentTaxonomyTab } from "./content/ContentTaxonomyTab";
import type { BlogEditorDraft } from "./content/types";

export interface AdminContentClientProps {
  readonly initialPosts: readonly AdminBlogPostRecord[];
  readonly initialResources: readonly AdminFreeResourceRecord[];
  readonly initialMedia: readonly MediaAssetRecord[];
  readonly initialTaxonomy?: TaxonomySnapshot;
  readonly initialMaterials?: readonly SupportMaterialRecord[];
}

/**
 * Estúdio de Conteúdo (`/admin/conteudo`): orquestrador das abas Artigos do Blog,
 * Materiais de Apoio, Biblioteca de Mídia e Taxonomia (DT-07).
 *
 * Mantém no nível superior os dados que alimentam os badges das abas e que precisam
 * persistir ao alternar entre elas (posts, materiais, recursos, mídia, taxonomia), o draft do
 * editor de artigo (para recolher o rail/focar o estúdio) e o picker de mídia compartilhado.
 * Cada aba é renderizada pelo seu painel em `src/components/admin/content/`.
 *
 * @param props Dados iniciais carregados pelo Server Component.
 * @returns Seletor de abas + painel da aba ativa + `MediaLibraryModal` compartilhado.
 * @throws Nunca lança.
 * @example
 * <AdminContentClient initialPosts={posts} initialResources={res} initialMedia={media} initialTaxonomy={tax} initialMaterials={mats} />
 */
export function AdminContentClient({
  initialPosts,
  initialResources,
  initialMedia,
  initialTaxonomy = { disciplines: [], categories: [], tags: [] },
  initialMaterials = [],
}: AdminContentClientProps) {
  const t = useTranslations();
  const { setFocusMode } = useAdminStudioFocus();

  const [tab, setTab] = useState<"blog" | "free" | "media" | "taxonomy">("blog");
  const [posts, setPosts] = useState<readonly AdminBlogPostRecord[]>(initialPosts);
  const [resources, setResources] = useState<readonly AdminFreeResourceRecord[]>(initialResources);
  const [materials, setMaterials] = useState<readonly SupportMaterialRecord[]>(initialMaterials);
  const [taxonomy, setTaxonomy] = useState<TaxonomySnapshot>(initialTaxonomy);
  const [media, setMedia] = useState<readonly MediaAssetRecord[]>(initialMedia);
  const [draft, setDraft] = useState<BlogEditorDraft | null>(null);
  const [mediaPicker, setMediaPicker] = useState<((asset: MediaAssetRecord) => void) | null>(null);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);

  // Ativa/desativa Modo Estúdio Expandido conforme o editor está aberto
  useEffect(() => {
    setFocusMode(tab === "blog" && draft !== null);
    return () => setFocusMode(false);
  }, [tab, draft, setFocusMode]);

  async function refreshTaxonomy() {
    const res = await fetch("/api/admin/taxonomy", { cache: "no-store" });
    if (res.ok) {
      setTaxonomy((await res.json()) as TaxonomySnapshot);
    }
  }

  function openMediaPicker(onSelect?: (asset: MediaAssetRecord) => void) {
    setMediaPicker(() => onSelect ?? null);
    setMediaPickerOpen(true);
  }

  const displayMaterialsCount = materials.length > 0 ? materials.length : resources.length;
  const hideTopTabs = tab === "blog" && draft !== null;

  return (
    <div className="flex flex-col gap-4">
      {!hideTopTabs ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            label={t("adminStudio.contentTitle")}
            value={tab}
            onChange={(next) => {
              setTab(next);
              if (next !== "blog") setDraft(null);
            }}
            options={[
              { value: "blog", label: t("adminStudio.tabBlog"), badge: posts.length },
              {
                value: "free",
                label: t("adminStudio.tabFreeResources"),
                badge: displayMaterialsCount,
              },
              {
                value: "media",
                label: t("adminStudio.tabMediaLibrary"),
                badge: media.length,
              },
              {
                value: "taxonomy",
                label: t("adminStudio.tabTaxonomy"),
                badge:
                  taxonomy.disciplines.length +
                  taxonomy.categories.length +
                  taxonomy.tags.length,
              },
            ]}
          />
        </div>
      ) : null}

      {/* ABA: BLOG (List-First + Estúdio Editorial 2 Colunas) */}
      {tab === "blog" ? (
        <ContentBlogPanel
          posts={posts}
          setPosts={setPosts}
          draft={draft}
          setDraft={setDraft}
          taxonomy={taxonomy}
          setTaxonomy={setTaxonomy}
          openMediaPicker={openMediaPicker}
        />
      ) : null}

      {/* ABA: MATERIAIS DE APOIO */}
      {tab === "free" ? (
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
      ) : null}

      {/* ABA: TAXONOMIA COMPARTILHADA */}
      {tab === "taxonomy" ? (
        <ContentTaxonomyTab taxonomy={taxonomy} onRefresh={refreshTaxonomy} />
      ) : null}

      {/* ABA: BIBLIOTECA DE MÍDIA */}
      {tab === "media" ? (
        <ContentMediaPanel media={media} setMedia={setMedia} openMediaPicker={openMediaPicker} />
      ) : null}

      {/* Único modal fora de qualquer <form> para evitar erro de hidratação */}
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
    </div>
  );
}
