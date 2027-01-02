"use client";

import { useTranslations } from "next-intl";
import { freeAreaTodayIso } from "@/domain/content/free-area";
import { freeAreaBadgeModel } from "./free-area-fields";

/** Props do badge de gratuidade das listagens de Ensino. */
export interface FreeAreaBadgeProps {
  /** Flag `is_free_area` do item. */
  readonly isFreeArea: boolean;
  /** Validade civil `YYYY-MM-DD` (inclusiva); `null`/vazia = sem prazo. */
  readonly freeAreaUntil?: string | null;
  /** Data civil de hoje `YYYY-MM-DD` (padrão: `freeAreaTodayIso()` em São Paulo; injetável em testes). */
  readonly todayIso?: string;
}

/**
 * Badge de gratuidade das listagens (Estúdio IA v3 — Fase G3, `juliapontes#127` · FR-005):
 * "Grátis" sem validade, "Grátis até DD/MM" vigente (hoje é inclusivo, regra `isFreeToday`) ou
 * "Grátis até DD/MM · expirado" quando vencido; não renderiza nada com a flag desligada.
 *
 * @param props Flag, validade opcional e data de referência opcional.
 * @returns Pill `rounded-pill` com o texto do estado, ou `null` quando o item não é gratuito.
 * @throws Nunca lança.
 * @example
 * <FreeAreaBadge isFreeArea={formation.isFreeArea} freeAreaUntil={formation.freeAreaUntil} />
 */
export function FreeAreaBadge({ isFreeArea, freeAreaUntil, todayIso }: FreeAreaBadgeProps) {
  const t = useTranslations();
  const model = freeAreaBadgeModel(
    { isFreeArea, freeAreaUntil },
    todayIso ?? freeAreaTodayIso(),
  );
  if (!model) return null;

  const label =
    model.untilShort === null
      ? t("adminStudio.freeAreaBadgeFree")
      : model.expired
        ? t("adminStudio.freeAreaBadgeExpired", { date: model.untilShort })
        : t("adminStudio.freeAreaBadgeUntil", { date: model.untilShort });
  const toneClass = model.expired
    ? "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]"
    : "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]";

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-pill px-2 py-1 text-meta font-semibold ${toneClass}`}
    >
      {label}
    </span>
  );
}
