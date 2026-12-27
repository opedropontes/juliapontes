"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { useAdminApi, useAdminToast } from "@/components/admin/ui";
import { validateFormOnSubmit } from "@/components/ui/form-validation";
import type { BookingPolicySettings } from "@/domain/booking/types";

/** Provedor de videoconferência padrão das aulas 1-a-1. */
export type MeetingProviderChoice = "ZOOM" | "GOOGLE_MEET";

export interface BookingPolicyFormOptions {
  /** Política persistida carregada pelo Server Component. */
  readonly initialPolicy: BookingPolicySettings;
  /** Validação do formulário no submit (padrão: `validateFormOnSubmit`). */
  readonly validate?: (form: HTMLFormElement) => boolean;
}

/**
 * Estado + ação de salvar da política de agenda (provedor padrão, horas de antecedência,
 * horas mínimas de remarcação e link de contingência), compartilhados entre o drawer de
 * Integrações e a aba "Política" de `/admin/agenda` (DT-07).
 */
export interface BookingPolicyFormState {
  readonly policy: BookingPolicySettings;
  readonly defaultMeetingProvider: MeetingProviderChoice;
  readonly setDefaultMeetingProvider: (value: MeetingProviderChoice) => void;
  readonly rescheduleMinHours: string;
  readonly setRescheduleMinHours: (value: string) => void;
  readonly minLeadHours: string;
  readonly setMinLeadHours: (value: string) => void;
  readonly fallbackMeetingUrl: string;
  readonly setFallbackMeetingUrl: (value: string) => void;
  readonly savingPolicy: boolean;
  readonly savePolicy: (event: FormEvent<HTMLFormElement>) => Promise<BookingPolicySettings | null>;
}

/**
 * Hook único da política de agenda (`PUT /api/admin/booking/policy`).
 *
 * Mantém os campos como string (inputs controlados), valida o formulário antes de enviar, envia
 * apenas `fallbackMeetingUrl` quando não-vazio e atualiza a política salva com a resposta da API.
 *
 * @param options Política inicial e validador opcional do formulário.
 * @returns Campos controlados, `savingPolicy` e `savePolicy`.
 * @throws Nunca lança — falhas de rede/HTTP viram toast de erro (messageKey ou `errors.generic`).
 * @example
 * const form = useBookingPolicyForm({ initialPolicy, validate: validation.validateSubmit });
 * <form onSubmit={(e) => void form.savePolicy(e)}>...</form>
 */
export function useBookingPolicyForm({
  initialPolicy,
  validate = validateFormOnSubmit,
}: BookingPolicyFormOptions): BookingPolicyFormState {
  const t = useTranslations();
  const api = useAdminApi();
  const { pushToast } = useAdminToast();
  const [policy, setPolicy] = useState<BookingPolicySettings>(initialPolicy);
  const [defaultMeetingProvider, setDefaultMeetingProvider] = useState<MeetingProviderChoice>(
    initialPolicy.defaultMeetingProvider,
  );
  const [rescheduleMinHours, setRescheduleMinHours] = useState(
    String(initialPolicy.rescheduleMinHours),
  );
  const [minLeadHours, setMinLeadHours] = useState(String(initialPolicy.minLeadHours));
  const [fallbackMeetingUrl, setFallbackMeetingUrl] = useState(
    initialPolicy.fallbackMeetingUrl ?? "",
  );
  const [savingPolicy, setSavingPolicy] = useState(false);

  async function savePolicy(
    event: FormEvent<HTMLFormElement>,
  ): Promise<BookingPolicySettings | null> {
    event.preventDefault();
    if (!validate(event.currentTarget)) return null;

    setSavingPolicy(true);
    try {
      const result = await api.request<{ readonly policy?: BookingPolicySettings }>(
        "/api/admin/booking/policy",
        {
          method: "PUT",
          body: {
            defaultMeetingProvider,
            rescheduleMinHours: Number.parseInt(rescheduleMinHours, 10),
            minLeadHours: Number.parseInt(minLeadHours, 10),
            ...(fallbackMeetingUrl.trim()
              ? { fallbackMeetingUrl: fallbackMeetingUrl.trim() }
              : {}),
          },
        },
      );
      if (!result.ok || !result.data?.policy) {
        pushToast({ tone: "error", title: api.errorTitle(result.messageKey) });
        return null;
      }
      setPolicy(result.data.policy);
      pushToast({ tone: "success", title: t("booking.policySavedSuccess") });
      return result.data.policy;
    } finally {
      setSavingPolicy(false);
    }
  }

  return {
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
    savePolicy,
  };
}
