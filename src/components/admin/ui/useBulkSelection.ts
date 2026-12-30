"use client";

import { useState } from "react";
import { allSelected, pruneSelection, toggleAll, toggleId } from "./bulk-selection";

/** Contrato público de `useBulkSelection` para listagens do Estúdio. */
export interface BulkSelectionApi {
  /** Ids selecionados que continuam visíveis na página/busca atual. */
  readonly selectedIds: readonly string[];
  /** Quantidade de ids selecionados visíveis. */
  readonly count: number;
  /** Informa se um id está selecionado. */
  readonly isSelected: (id: string) => boolean;
  /** `true` apenas quando há itens visíveis e todos estão selecionados. */
  readonly allSelected: boolean;
  /** Alterna a seleção de um id. */
  readonly toggle: (id: string) => void;
  /** Marca (`true`) ou desmarca (`false`) todos os ids visíveis. */
  readonly toggleAll: (checked: boolean) => void;
  /** Limpa toda a seleção. */
  readonly clear: () => void;
}

/**
 * Estado de seleção múltipla de uma listagem, descartando automaticamente ids que
 * saíram da página/busca corrente (o próximo `toggle` já grava o conjunto podado).
 *
 * @param visibleIds - Ids visíveis na página/busca atual.
 * @returns Contrato de seleção: `selectedIds`, `count`, `isSelected`, `allSelected`, `toggle`, `toggleAll` e `clear`.
 * @throws Nunca lança.
 * @example
 * const sel = useBulkSelection(rows.map((row) => row.id));
 * <BulkCheckbox
 *   checked={sel.allSelected}
 *   indeterminate={sel.count > 0 && !sel.allSelected}
 *   label={t("selectAll")}
 *   onChange={sel.toggleAll}
 * />;
 */
export function useBulkSelection(visibleIds: readonly string[]): BulkSelectionApi {
  const [raw, setRaw] = useState<Set<string>>(() => new Set());
  const selected = pruneSelection(raw, visibleIds);
  return {
    selectedIds: [...selected],
    count: selected.size,
    isSelected: (id) => selected.has(id),
    allSelected: allSelected(selected, visibleIds),
    toggle: (id) => setRaw(toggleId(selected, id)),
    toggleAll: (checked) => setRaw(toggleAll(selected, visibleIds, checked)),
    clear: () => setRaw(new Set()),
  };
}
