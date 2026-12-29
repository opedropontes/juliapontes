"use client";

import { CommercialRulesPanel } from "./CommercialRulesPanel";
import type { AdminCommercialRuleRecord } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { useState } from "react";

export interface CommercialRulesClientProps {
  readonly locale: SupportedLocale;
  readonly initialRules: readonly AdminCommercialRuleRecord[];
}

/**
 * Cliente de `/admin/comercial/condicoes`: mantém a lista de condições comerciais ao redor
 * do `CommercialRulesPanel`.
 *
 * @param props Regras comerciais pré-carregadas no servidor e locale.
 * @returns `CommercialRulesPanel` com estado local.
 * @throws Nunca lança — erros de API viram toasts no painel filho.
 * @example
 * <CommercialRulesClient locale="pt" initialRules={rules} />
 */
export function CommercialRulesClient({ locale, initialRules }: CommercialRulesClientProps) {
  const [rules, setRules] = useState<readonly AdminCommercialRuleRecord[]>(initialRules);

  return <CommercialRulesPanel rules={rules} setRules={setRules} locale={locale} />;
}
