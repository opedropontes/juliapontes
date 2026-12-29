"use client";

import { CommercialCampaignsPanel } from "./CommercialCampaignsPanel";
import type {
  AdminCommercialRuleRecord,
  AdminOfferCampaignRecord,
  AdminProductCourseSummary,
} from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { useState } from "react";

export interface CommercialCampaignsClientProps {
  readonly locale: SupportedLocale;
  readonly initialRules: readonly AdminCommercialRuleRecord[];
  readonly initialCampaigns: readonly AdminOfferCampaignRecord[];
  readonly products: readonly AdminProductCourseSummary[];
}

/**
 * Cliente de `/admin/comercial/campanhas`: mantém as campanhas de oferta ao redor do
 * `CommercialCampaignsPanel` (regras ativas e produtos vêm prontos do servidor).
 *
 * @param props Regras ativas, campanhas iniciais, produtos e locale.
 * @returns `CommercialCampaignsPanel` com estado local.
 * @throws Nunca lança — erros de API viram toasts no painel filho.
 * @example
 * <CommercialCampaignsClient locale="pt" initialRules={rules} initialCampaigns={c} products={p} />
 */
export function CommercialCampaignsClient({
  locale,
  initialRules,
  initialCampaigns,
  products,
}: CommercialCampaignsClientProps) {
  const [campaigns, setCampaigns] =
    useState<readonly AdminOfferCampaignRecord[]>(initialCampaigns);

  return (
    <CommercialCampaignsPanel
      rules={initialRules}
      campaigns={campaigns}
      setCampaigns={setCampaigns}
      products={products}
      locale={locale}
    />
  );
}
