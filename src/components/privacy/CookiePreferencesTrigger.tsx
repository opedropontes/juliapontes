"use client";

import { useCookieConsent } from "@/components/privacy/CookieConsentProvider";

export interface CookiePreferencesTriggerProps {
  readonly label: string;
  readonly className?: string;
}

/**
 * Botão permanente para reabrir/revogar preferências de cookies em 1 clique (rodapé e página legal).
 */
export function CookiePreferencesTrigger({ label, className = "" }: CookiePreferencesTriggerProps) {
  const { openPreferencesModal } = useCookieConsent();
  return (
    <button
      type="button"
      onClick={openPreferencesModal}
      className={
        className ||
        "inline-flex min-h-6 cursor-pointer items-center text-left text-meta font-medium text-[var(--color-primary)] underline underline-offset-4 hover:text-[var(--color-brand-primary)]"
      }
    >
      {label}
    </button>
  );
}
