"use client";

import { Link } from "@/i18n/navigation";

export interface CommercialRuleSelectOption {
  readonly id: string;
  readonly name: string;
  readonly isDefault: boolean;
}

export interface CommercialRuleSelectFieldProps {
  readonly selectId: string;
  readonly label: string;
  readonly rules: readonly CommercialRuleSelectOption[];
  readonly value: string;
  readonly onValueChange: (ruleId: string) => void;
  readonly defaultBadgeLabel: string;
  readonly emptyHint: string;
  readonly manageRulesLabel: string;
  readonly manageRulesHref?: string;
}

/**
 * Resolve a condição comercial inicial do formulário de curso/produto: preserva a regra
 * do item em edição quando ainda está ativa e, caso contrário (ou na criação), usa a
 * regra padrão da escola (ou a primeira ativa). Retorna `""` quando não há regra ativa.
 *
 * @param activeRules - Condições comerciais ativas (`!deletedAt && isActive`).
 * @param currentRuleId - Regra atual do produto em edição (`null`/`undefined` na criação).
 * @returns O `id` da condição que deve vir selecionada no `<select>`.
 * @example
 * const ruleId = resolveInitialCommercialRuleId(
 *   [{ id: "r-default", name: "Padrão", isDefault: true }],
 *   null,
 * );
 * // => "r-default"
 */
export function resolveInitialCommercialRuleId(
  activeRules: readonly CommercialRuleSelectOption[],
  currentRuleId?: string | null,
): string {
  if (currentRuleId && activeRules.some((rule) => rule.id === currentRuleId)) {
    return currentRuleId;
  }
  return (activeRules.find((rule) => rule.isDefault) ?? activeRules[0])?.id ?? "";
}

/**
 * Campo de seleção de condição comercial compartilhado entre produto e pacote de aulas.
 * Nunca oferece a opção "Herdar padrão": com regras ativas lista todas (a padrão recebe o
 * selo traduzido); sem regras, desabilita o `<select>` e exibe aviso com link para
 * `/admin/comercial/condicoes` (Condições Comerciais).
 *
 * @param props.selectId - `id` do `<select>`, conectado ao `<label htmlFor>`.
 * @param props.label - Rótulo do campo já traduzido.
 * @param props.rules - Condições comerciais ativas exibidas como opções.
 * @param props.value - `id` da condição selecionada.
 * @param props.onValueChange - Callback com o `id` escolhido pelo usuário.
 * @param props.defaultBadgeLabel - Selo exibido junto à condição padrão.
 * @param props.emptyHint - Aviso exibido quando não há condição cadastrada.
 * @param props.manageRulesLabel - Texto do link para gerenciar as condições.
 * @param props.manageRulesHref - Destino do link (padrão `/admin/comercial/condicoes`).
 * @returns O campo com rótulo, opções e estado vazio orientado.
 * @example
 * <CommercialRuleSelectField
 *   selectId="prod-commercial-rule"
 *   label="Condição comercial"
 *   rules={activeCommercialRules}
 *   value={prodCommercialRuleId}
 *   onValueChange={setProdCommercialRuleId}
 *   defaultBadgeLabel="Padrão da escola"
 *   emptyHint="Nenhuma condição comercial cadastrada"
 *   manageRulesLabel="Gerenciar condições"
 * />
 */
export function CommercialRuleSelectField({
  selectId,
  label,
  rules,
  value,
  onValueChange,
  defaultBadgeLabel,
  emptyHint,
  manageRulesLabel,
  manageRulesHref = "/admin/comercial/condicoes",
}: CommercialRuleSelectFieldProps) {
  const hasRules = rules.length > 0;
  const hintId = `${selectId}-empty-hint`;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={selectId} className="text-meta font-medium text-[var(--color-primary)]">
        {label}
      </label>
      <select
        id={selectId}
        value={hasRules ? value : ""}
        onChange={(event) => onValueChange(event.target.value)}
        disabled={!hasRules}
        aria-describedby={hasRules ? undefined : hintId}
        className="jp-input disabled:cursor-not-allowed disabled:opacity-60"
      >
        {rules.map((rule) => (
          <option key={rule.id} value={rule.id}>
            {rule.name}
            {rule.isDefault ? ` (${defaultBadgeLabel})` : ""}
          </option>
        ))}
      </select>
      {hasRules ? null : (
        <p
          id={hintId}
          className="flex flex-wrap items-center gap-1.5 text-meta text-[var(--admin-text-muted)]"
        >
          <span>{emptyHint}.</span>
          <Link
            href={manageRulesHref}
            className="font-semibold text-[var(--admin-accent)] underline underline-offset-4 hover:opacity-80"
          >
            {manageRulesLabel} →
          </Link>
        </p>
      )}
    </div>
  );
}
