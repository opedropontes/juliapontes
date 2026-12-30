"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { SegmentedControl } from "@/components/admin/ui/SegmentedControl";

/** Uma aba de detalhe do item de Ensino (id estável + rótulo já traduzido). */
export interface EntityDetailTab {
  readonly id: string;
  readonly label: string;
}

/** Props das abas de detalhe de Formação/Curso/Módulo/Aula. */
export interface EntityDetailTabsProps {
  /** Abas na ordem exibida (`data`, `prerequisites`, `courses`, …). */
  readonly tabs: readonly EntityDetailTab[];
  /** Id da aba ativa (controlado pelo formulário dono). */
  readonly active: string;
  /** Chamado com o id da aba clicada/selecionada por teclado. */
  readonly onChange: (id: string) => void;
  /** Conteúdo da aba ativa (renderizado dentro de `role="tabpanel"`). */
  readonly children?: ReactNode;
}

/**
 * Abas de detalhe dos formulários de Ensino (Estúdio IA v3, Fase E — `juliapontes#125`):
 * reutiliza `SegmentedControl` (radiogroup navegável por setas/Home/End) e envolve o conteúdo
 * da aba ativa em `role="tabpanel"` com `aria-label` do rótulo da aba.
 *
 * @param props Lista de abas, id ativo, callback de troca e conteúdo da aba ativa.
 * @returns Bloco com o controle segmentado e o painel da aba ativa.
 * @throws Nunca lança — componente controlado sem estado próprio.
 * @example
 * <EntityDetailTabs tabs={[{ id: "data", label: labelData }]} active={tab} onChange={setTab}>
 *   <FormationForm … />
 * </EntityDetailTabs>
 */
export function EntityDetailTabs({ tabs, active, onChange, children }: EntityDetailTabsProps) {
  const t = useTranslations("adminStudio.entityTabs");
  const activeTab = tabs.find((tab) => tab.id === active);

  return (
    <div className="space-y-4">
      <SegmentedControl
        label={t("ariaLabel")}
        options={tabs.map((tab) => ({ value: tab.id, label: tab.label }))}
        value={active}
        onChange={onChange}
      />
      <div role="tabpanel" aria-label={activeTab?.label} className="focus-visible:outline-none">
        {children}
      </div>
    </div>
  );
}
