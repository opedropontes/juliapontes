"use client";

import type { BookingPolicyFormState } from "@/components/admin/booking/useBookingPolicyForm";
import { handleIntegerKeyDown, HelpTooltip, sanitizeIntegerInput } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { FieldError } from "@/components/ui/FieldError";
import type { useFieldValidation } from "@/components/ui/use-field-validation";
import { useTranslations } from "next-intl";
import type { FormEvent } from "react";

export interface SchedulePolicyPanelProps {
  /** Estado/save da política de agenda (`useBookingPolicyForm`). */
  readonly policyForm: BookingPolicyFormState;
  /** Validação acessível do formulário (`useFieldValidation`). */
  readonly validation: ReturnType<typeof useFieldValidation>;
  readonly handleSavePolicy: (event: FormEvent<HTMLFormElement>) => Promise<unknown>;
}

/**
 * Aba "Política e avisos" de `/admin/agenda`: provedor de reunião padrão, horas mínimas de
 * antecedência/remarcação, link de contingência e resumo dos avisos da fila de saída.
 *
 * @param props Controlador da política (`useBookingPolicyForm`), validação do formulário e handler de salvar.
 * @returns Seção com o formulário de política.
 * @throws Nunca lança — erros de API viram toasts no hook.
 * @example
 * <SchedulePolicyPanel policyForm={bookingPolicy} validation={validation} handleSavePolicy={bookingPolicy.savePolicy} />
 */
export function SchedulePolicyPanel({ policyForm, validation, handleSavePolicy }: SchedulePolicyPanelProps) {
  const t = useTranslations();
  const {
    policy,
    defaultMeetingProvider,
    setDefaultMeetingProvider,
    rescheduleMinHours,
    setRescheduleMinHours,
    minLeadHours,
    setMinLeadHours,
    fallbackMeetingUrl,
    setFallbackMeetingUrl,
    savingPolicy,
  } = policyForm;

  return (
        <section className="jp-bento-card overflow-hidden p-5 sm:p-6">
          <h2 className="text-block font-semibold tracking-[-0.015em] text-[var(--admin-text)]">
            {t("booking.policyTitle")}
          </h2>
          <form
            {...validation.formProps}
            noValidate
            onSubmit={(e) => void handleSavePolicy(e)}
            className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2"
          >
            <div className="flex flex-col gap-1">
              <label htmlFor="policy-provider" className="text-meta font-semibold text-[var(--color-secondary)]">
                {t("booking.defaultProviderLabel")}
              </label>
              <select
                id="policy-provider"
                value={defaultMeetingProvider}
                onChange={(e) => setDefaultMeetingProvider(e.target.value as "ZOOM" | "GOOGLE_MEET")}
                className="jp-input"
              >
                <option value="ZOOM">Zoom</option>
                <option value="GOOGLE_MEET">Google Meet</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <label htmlFor="policy-reschedule" className="text-meta font-semibold text-[var(--admin-text-muted)]">
                  {t("booking.rescheduleMinHoursLabel")}
                </label>
                <HelpTooltip
                  label={t("booking.rescheduleMinHoursLabel")}
                  content={t("adminStudio.tooltips.rescheduleMinHours")}
                />
              </div>
              <input
                id="policy-reschedule"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                required
                aria-invalid={validation.ariaInvalid("policy-reschedule")}
                aria-describedby={validation.describedBy(
                  "policy-reschedule",
                  "policy-reschedule-error",
                )}
                value={rescheduleMinHours}
                onKeyDown={handleIntegerKeyDown}
                onChange={(e) => setRescheduleMinHours(sanitizeIntegerInput(e.target.value))}
                className="jp-input tabular-nums"
              />
              <FieldError
                id="policy-reschedule-error"
                message={t("adminStudio.scheduleValidation.rescheduleHours")}
              />
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <label htmlFor="policy-lead" className="text-meta font-semibold text-[var(--admin-text-muted)]">
                  {t("booking.minLeadHoursLabel")}
                </label>
                <HelpTooltip
                  label={t("booking.minLeadHoursLabel")}
                  content={t("adminStudio.tooltips.minLeadHours")}
                />
              </div>
              <input
                id="policy-lead"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                required
                aria-invalid={validation.ariaInvalid("policy-lead")}
                aria-describedby={validation.describedBy("policy-lead", "policy-lead-error")}
                value={minLeadHours}
                onKeyDown={handleIntegerKeyDown}
                onChange={(e) => setMinLeadHours(sanitizeIntegerInput(e.target.value))}
                className="jp-input tabular-nums"
              />
              <FieldError
                id="policy-lead-error"
                message={t("adminStudio.scheduleValidation.minLeadHours")}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="policy-fallback" className="text-meta font-semibold text-[var(--color-secondary)]">
                {t("booking.fallbackUrlLabel")}
              </label>
              <input
                id="policy-fallback"
                type="url"
                placeholder="https://zoom.us/j/..."
                value={fallbackMeetingUrl}
                onChange={(e) => setFallbackMeetingUrl(e.target.value)}
                className="jp-input"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3 md:col-span-2">
              <Button type="submit" disabled={savingPolicy} className="min-h-control-lg">
                {t("booking.savePolicyCta")}
              </Button>
              <span className="text-meta text-[var(--color-secondary)]">
                {policy.defaultMeetingProvider === "GOOGLE_MEET" ? "Google Meet" : "Zoom"} ·{" "}
                {policy.rescheduleMinHours}h
              </span>
            </div>
          </form>
        </section>
  );
}
