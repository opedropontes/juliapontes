"use client";

import { TaxonomyPanel } from "@/components/admin/TaxonomyPanel";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";

export interface ContentTaxonomyTabProps {
  readonly taxonomy: TaxonomySnapshot;
  /** Recarrega o snapshot de taxonomia do servidor. */
  readonly onRefresh: () => Promise<void>;
}

/**
 * Aba "Taxonomia" de `/admin/conteudo`: delega ao `TaxonomyPanel` a gestão de
 * disciplinas, categorias e tags compartilhadas pelo blog e pelos materiais.
 *
 * @param props Snapshot atual de taxonomia e callback de recarga.
 * @returns `TaxonomyPanel` preenchido com o snapshot.
 * @throws Nunca lança.
 * @example
 * <ContentTaxonomyTab taxonomy={taxonomy} onRefresh={refreshTaxonomy} />
 */
export function ContentTaxonomyTab({ taxonomy, onRefresh }: ContentTaxonomyTabProps) {
  return (
    <TaxonomyPanel
      disciplines={taxonomy.disciplines}
      categories={taxonomy.categories}
      tags={taxonomy.tags}
      onRefresh={onRefresh}
    />
  );
}
