"use client";

import { SegmentedControl, type SegmentedOption } from "@/components/admin/ui";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import { TaxonomyClient } from "./TaxonomyClient";
import {
  DEFAULT_TAXONOMY_TAB,
  isTaxonomyTabId,
  taxonomyTabHref,
  taxonomyTabSection,
  type TaxonomyTabId,
} from "./taxonomy-tabs";

export interface TaxonomyTabsClientProps {
  readonly initialTaxonomy: TaxonomySnapshot;
  /** Aba inicial resolvida pelo Server Component a partir de `searchParams.tab`. */
  readonly initialTab?: TaxonomyTabId;
}

/**
 * Cliente da página única de Taxonomia (`/admin/configuracoes/taxonomia?tab=`): exibe o
 * `SegmentedControl` (Disciplinas | Categorias | Palavras-chave), troca a aba na URL via
 * `router.replace` e renderiza o `TaxonomyClient` com a seção correspondente do `TaxonomyPanel`.
 *
 * @param props Snapshot de taxonomia pré-carregado no servidor e aba inicial vinda de `?tab=`.
 * @returns Seletor de abas + painel da aba ativa (com recarga automática após mutações).
 * @throws Nunca lança — falhas de recarga preservam o snapshot anterior.
 * @example
 * <TaxonomyTabsClient initialTaxonomy={{ disciplines: [], categories: [], tags: [] }} initialTab="categorias" />
 */
export function TaxonomyTabsClient({
  initialTaxonomy,
  initialTab = DEFAULT_TAXONOMY_TAB,
}: TaxonomyTabsClientProps) {
  // `key` remonta a visão quando o servidor muda `?tab=` (voltar/avançar no histórico),
  // mantendo a aba local em sincronia sem efeito de sincronização.
  return <TaxonomyTabsView key={initialTab} initialTaxonomy={initialTaxonomy} initialTab={initialTab} />;
}

interface TaxonomyTabsViewProps {
  readonly initialTaxonomy: TaxonomySnapshot;
  readonly initialTab: TaxonomyTabId;
}

/** Visão interna com estado local da aba ativa (remontada quando `initialTab` muda no servidor). */
function TaxonomyTabsView({ initialTaxonomy, initialTab }: TaxonomyTabsViewProps) {
  const tStudio = useTranslations("adminStudio");
  const tTaxonomy = useTranslations("adminStudio.taxonomy");
  const router = useRouter();
  const [tab, setTab] = useState<TaxonomyTabId>(initialTab);

  const options: readonly SegmentedOption<TaxonomyTabId>[] = [
    { value: "disciplinas", label: tStudio("navDisciplines") },
    { value: "categorias", label: tStudio("navCategories") },
    { value: "palavras-chave", label: tStudio("navKeywords") },
  ];

  function handleTabChange(next: string) {
    if (!isTaxonomyTabId(next)) return;
    setTab(next);
    router.replace(taxonomyTabHref(next));
  }

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        label={tTaxonomy("tabsAriaLabel")}
        options={options}
        value={tab}
        onChange={handleTabChange}
      />
      <TaxonomyClient initialTaxonomy={initialTaxonomy} section={taxonomyTabSection(tab)} />
    </div>
  );
}
