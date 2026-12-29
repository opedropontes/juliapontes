"use client";

import { TaxonomyPanel, type TaxonomyPanelSection } from "@/components/admin/TaxonomyPanel";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import { useState } from "react";

export interface TaxonomyClientProps {
  readonly initialTaxonomy: TaxonomySnapshot;
  /** Seção exibida: `all` (padrão) ou a coluna da página dedicada. */
  readonly section?: TaxonomyPanelSection;
}

/**
 * Cliente das páginas de Taxonomia (`/admin/configuracoes/taxonomia/*`): mantém o snapshot
 * atual e recarrega `/api/admin/taxonomy` após cada mutação feita no `TaxonomyPanel`.
 *
 * @param props Snapshot de disciplinas, categorias e palavras-chave pré-carregado no servidor e seção exibida.
 * @returns `TaxonomyPanel` com recarga automática.
 * @throws Nunca lança — falhas de recarga preservam o snapshot anterior.
 * @example
 * <TaxonomyClient initialTaxonomy={{ disciplines: [], categories: [], tags: [] }} section="categories" />
 */
export function TaxonomyClient({ initialTaxonomy, section = "all" }: TaxonomyClientProps) {
  const [taxonomy, setTaxonomy] = useState<TaxonomySnapshot>(initialTaxonomy);

  async function refreshTaxonomy() {
    const res = await fetch("/api/admin/taxonomy", { cache: "no-store" });
    if (res.ok) {
      setTaxonomy((await res.json()) as TaxonomySnapshot);
    }
  }

  return (
    <TaxonomyPanel
      disciplines={taxonomy.disciplines}
      categories={taxonomy.categories}
      tags={taxonomy.tags}
      onRefresh={refreshTaxonomy}
      section={section}
    />
  );
}
