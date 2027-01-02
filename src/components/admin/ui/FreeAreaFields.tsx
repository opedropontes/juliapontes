"use client";

import { useTranslations } from "next-intl";

/** Props do bloco controlado de gratuidade (checkbox + validade) dos formulários de Ensino. */
export interface FreeAreaFieldsProps {
  /** Prefixo dos ids gerados (`${idPrefix}-free-area` e `${idPrefix}-free-area-until`). */
  readonly idPrefix: string;
  /** Estado marcado do checkbox "Disponível na Área Gratuita". */
  readonly isFreeArea: boolean;
  /** Validade civil `YYYY-MM-DD` (string do `<input type="date">`; `""` = sem prazo). */
  readonly freeAreaUntil: string;
  /** Notifica a mudança do checkbox (o pai atualiza o estado do formulário). */
  readonly onIsFreeAreaChange: (checked: boolean) => void;
  /** Notifica a mudança da data (o pai atualiza o estado do formulário). */
  readonly onFreeAreaUntilChange: (value: string) => void;
  /** Desabilita checkbox e data (salvamento em andamento). */
  readonly disabled?: boolean;
}

/**
 * Bloco "Área Gratuita" reutilizado nos 6 formulários de Ensino (Estúdio IA v3 — Fase G3,
 * `juliapontes#127` · FR-005): checkbox "Disponível na Área Gratuita" (24×24px, alvo WCAG 2.5.8)
 * + campo data `type="date"` "Válido até", habilitado somente com a flag marcada. O valor da
 * validade continua no estado do pai, então desmarcar e remarcar preserva a data escolhida —
 * quem grava `free_area_until = null` com a flag desligada é `freeAreaUpsertFields`/serviço.
 *
 * @param props Prefixo de ids, valores controlados, callbacks de mudança e estado desabilitado.
 * @returns `<div>` com o checkbox rotulado, a dica, o campo "Válido até" e sua dica de validade.
 * @throws Nunca lança.
 * @example
 * <FreeAreaFields idPrefix="formation" isFreeArea={values.isFreeArea} freeAreaUntil={values.freeAreaUntil}
 *   onIsFreeAreaChange={(checked) => setValues((prev) => ({ ...prev, isFreeArea: checked }))}
 *   onFreeAreaUntilChange={(value) => setValues((prev) => ({ ...prev, freeAreaUntil: value }))} />
 */
export function FreeAreaFields({
  idPrefix,
  isFreeArea,
  freeAreaUntil,
  onIsFreeAreaChange,
  onFreeAreaUntilChange,
  disabled = false,
}: FreeAreaFieldsProps) {
  const t = useTranslations();
  const checkboxId = `${idPrefix}-free-area`;
  const untilId = `${idPrefix}-free-area-until`;
  const untilHintId = `${idPrefix}-free-area-until-hint`;

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <label
          htmlFor={checkboxId}
          className="inline-flex cursor-pointer items-center gap-2 text-meta font-medium text-[var(--admin-text)]"
        >
          <input
            id={checkboxId}
            type="checkbox"
            checked={isFreeArea}
            disabled={disabled}
            onChange={(event) => onIsFreeAreaChange(event.target.checked)}
            className="h-6 w-6 accent-[var(--admin-accent)]"
          />
          <span>{t("adminStudio.freeAreaToggleLabel")}</span>
        </label>
        <p className="text-meta text-[var(--admin-text-muted)]">
          {t("adminStudio.freeAreaToggleHint")}
        </p>
      </div>

      <div className="flex flex-col gap-1">
        <label
          htmlFor={untilId}
          className="text-meta font-medium text-[var(--admin-text)]"
        >
          {t("adminStudio.freeAreaUntilLabel")}
        </label>
        <input
          id={untilId}
          type="date"
          value={freeAreaUntil}
          disabled={disabled || !isFreeArea}
          onChange={(event) => onFreeAreaUntilChange(event.target.value)}
          aria-describedby={untilHintId}
          className="jp-input text-meta"
        />
        <p id={untilHintId} className="text-meta text-[var(--admin-text-muted)]">
          {t("adminStudio.freeAreaUntilHint")}
        </p>
      </div>
    </div>
  );
}
