"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { SegmentedControl } from "@/components/admin/ui/SegmentedControl";

/** Uma aba de detalhe do item de Ensino (id estável + rótulo já traduzido). */
export interface EntityDetailTab {
  readonly id: string;
  readonly label: string;
  /** Desabilita a aba (ex.: abas de relação em item ainda não salvo). */
  readonly disabled?: boolean;
  /** Dica nativa (`title`) exibida ao passar o mouse na aba. */
  readonly tooltip?: string;
}

/** Props das abas de detalhe de Formação/Curso/Módulo/Aula. */
export interface EntityDetailTabsProps {
  /** Abas na ordem exibida (`data`, `prerequisites`, `courses`, …). */
  readonly tabs: readonly EntityDetailTab[];
  /** Id da aba ativa (controlado pelo formulário dono). */
  readonly active: string;
  /** Chamado com o id da aba clicada/selecionada por teclado. */
  readonly onChange: (id: string) => void;
  /** Conteúdo da aba ativa (renderizado dentro da região `<section aria-label>`). */
  readonly children?: ReactNode;
  /** Orientação exibida sob o controle (ex.: "Salve o item para configurar…"). */
  readonly hint?: string;
}

/**
 * Abas de detalhe dos formulários de Ensino (Estúdio IA v3, Fase E — `juliapontes#125`; padrão
 * ARIA assumido em UX-21, issue #150): barra superior com `SegmentedControl`
 * (`role="radiogroup"` nomeado, setas/Home/End e opções desabilitáveis com `tooltip`), dica
 * opcional em `role="note"` e conteúdo da aba ativa em `<section aria-label={rótulo da aba
 * ativa}>` (região nomeada) — nenhum painel `tabpanel`/`tab`/`tablist` aqui: o padrão APG
 * completo fica no `MediaLibraryModal`.
 *
 * @param props Lista de abas, id ativo, callback de troca, dica e conteúdo da aba ativa.
 * @returns Bloco com a barra de abas e a região da aba ativa.
 * @throws Nunca lança — componente controlado sem estado próprio.
 * @example
 * <EntityDetailTabs tabs={[{ id: "data", label: labelData }]} active={tab} onChange={setTab} hint={hint}>
 *   <FormationForm … />
 * </EntityDetailTabs>
 */
export function EntityDetailTabs({
  tabs,
  active,
  onChange,
  children,
  hint,
}: EntityDetailTabsProps) {
  const t = useTranslations("adminStudio.entityTabs");
  const activeTab = tabs.find((tab) => tab.id === active);

  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-2 border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/35 px-4 py-3.5 sm:px-6">
        <SegmentedControl
          label={t("ariaLabel")}
          options={tabs.map((tab) => ({
            value: tab.id,
            label: tab.label,
            disabled: tab.disabled,
            tooltip: tab.tooltip,
          }))}
          value={active}
          onChange={onChange}
        />
        {hint ? (
          <p role="note" className="text-meta text-[var(--admin-text-muted)]">
            {hint}
          </p>
        ) : null}
      </div>
      <section aria-label={activeTab?.label} className="focus-visible:outline-none">
        {children}
      </section>
    </div>
  );
}
