"use client";

import { Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";
import {
  adminApiErrorKey,
  adminApiFetch,
  handleIntegerKeyDown,
  sanitizeIntegerInput,
  useAdminToast,
} from "@/components/admin/ui";
import {
  MAX_CORRECTION_DEADLINE_DAYS,
  MIN_CORRECTION_DEADLINE_DAYS,
} from "@/domain/admin/general-settings";
import { useTranslateKey } from "@/i18n/translate-key";

/** Resposta de `GET`/`PATCH /api/admin/settings/general` (`generalSettingsContractSchema`). */
interface GeneralSettingsPayload {
  readonly correctionDeadlineDays: number;
}

export interface GeneralSettingsPanelProps {
  /** Prazo de correção (dias após a submissão) carregado no server component (1..90). */
  readonly initialDays: number;
}

/**
 * Converte o valor digitado no campo "Prazo de correção (dias)" em inteiro dentro do range
 * aceito pelo contrato (`MIN_CORRECTION_DEADLINE_DAYS`..`MAX_CORRECTION_DEADLINE_DAYS`).
 *
 * @param raw Texto cru do input numérico (após sanitização para dígitos).
 * @returns O inteiro em 1..90 ou `null` quando vazio, não inteiro ou fora do intervalo.
 * @throws Nunca lança.
 * @example
 * parseCorrectionDeadlineInput("21"); // => 21
 * parseCorrectionDeadlineInput("91"); // => null
 */
export function parseCorrectionDeadlineInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d{1,3}$/u.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (
    parsed < MIN_CORRECTION_DEADLINE_DAYS ||
    parsed > MAX_CORRECTION_DEADLINE_DAYS
  ) {
    return null;
  }
  return parsed;
}

/**
 * Painel "Gerais" do Estúdio (Configurações): campo numérico "Prazo de correção (dias após a
 * submissão)" com o valor inicial vindo do server component, botão Salvar que grava via
 * `PATCH /api/admin/settings/general` (`adminApiFetch`), desabilitado durante o salvamento e
 * com toast de sucesso/erro.
 *
 * @param props `initialDays` — valor carregado no servidor por `getGeneralSettings`.
 * @returns Card com o formulário do prazo de correção (range 1..90).
 * @throws Nunca lança — falhas da API viram toast de erro + mensagem inline (`role="alert"`).
 * @example
 * <GeneralSettingsPanel initialDays={7} />
 */
export function GeneralSettingsPanel({ initialDays }: GeneralSettingsPanelProps) {
  const t = useTranslations("adminStudio");
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();
  const fieldId = useId();
  const hintId = `${fieldId}-hint`;
  const errorId = `${fieldId}-error`;

  const [days, setDays] = useState(() => String(initialDays));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ readonly detailKey: string | null } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (saving) return;
    const parsed = parseCorrectionDeadlineInput(days);
    if (parsed === null) {
      setError({ detailKey: null });
      pushToast({ tone: "error", title: t("settingsGeneral.saveError") });
      return;
    }
    setSaving(true);
    setError(null);
    const result = await adminApiFetch<GeneralSettingsPayload>("/api/admin/settings/general", {
      method: "PATCH",
      body: { correctionDeadlineDays: parsed },
    });
    setSaving(false);
    if (!result.ok) {
      setError({ detailKey: adminApiErrorKey(result) });
      pushToast({ tone: "error", title: t("settingsGeneral.saveError") });
      return;
    }
    const savedDays = result.data?.correctionDeadlineDays ?? parsed;
    setDays(String(savedDays));
    pushToast({ tone: "success", title: t("settingsGeneral.saved") });
  }

  const detailKey = error?.detailKey ?? null;
  const errorDetail =
    detailKey !== null && detailKey !== "errors.generic" ? translateKey(detailKey) : null;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      className="jp-bento-card p-5 sm:p-7"
    >
      <div className="flex max-w-md flex-col gap-2">
        <label htmlFor={fieldId} className="text-meta font-medium text-[var(--admin-text)]">
          {t("settingsGeneral.correctionDeadlineLabel")}
        </label>
        <input
          id={fieldId}
          name="correctionDeadlineDays"
          type="number"
          inputMode="numeric"
          min={MIN_CORRECTION_DEADLINE_DAYS}
          max={MAX_CORRECTION_DEADLINE_DAYS}
          step={1}
          required
          disabled={saving}
          value={days}
          aria-describedby={error ? `${hintId} ${errorId}` : hintId}
          aria-invalid={error !== null}
          onChange={(event) => setDays(sanitizeIntegerInput(event.target.value))}
          onKeyDown={handleIntegerKeyDown}
          className="jp-input w-28 tabular-nums"
        />
        <p id={hintId} className="text-meta text-[var(--admin-text-muted)]">
          {t("settingsGeneral.correctionDeadlineHint")}
        </p>
        {error ? (
          <p id={errorId} role="alert" className="text-meta text-[var(--admin-alert)]">
            {t("settingsGeneral.saveError")}
            {errorDetail ? ` ${errorDetail}` : null}
          </p>
        ) : null}
        <div className="mt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-control-lg cursor-pointer items-center justify-center gap-1.5 rounded-control bg-[var(--admin-accent)] px-4 text-meta font-semibold text-[var(--admin-on-accent)] transition-colors hover:bg-[var(--admin-accent-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Save className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{t("settingsGeneral.save")}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
