"use client";

import { TextsStudioClient } from "@/components/admin/texts/TextsStudioClient";
import type { AdminSiteTextsView } from "@/domain/admin/types";

export interface SiteUiTextsClientProps {
  readonly initialTexts: AdminSiteTextsView;
  readonly initialNamespace: string;
}

/**
 * Compatibilidade da antiga rota `/admin/site/aparencia/textos`: delega ao
 * `TextsStudioClient`, orquestrador da aba Textos da Aparência (Fase F — #126).
 *
 * @param props Textos iniciais e namespace padrão.
 * @returns O editor de textos da UI (`SiteTextsPanel` via `TextsStudioClient`).
 * @throws Nunca lança — falhas de API viram toasts no `TextsStudioClient`.
 * @example
 * <SiteUiTextsClient initialTexts={{ items: [], namespaces: ["nav"] }} initialNamespace="nav" />
 */
export function SiteUiTextsClient({ initialTexts, initialNamespace }: SiteUiTextsClientProps) {
  return <TextsStudioClient initialTexts={initialTexts} initialNamespace={initialNamespace} />;
}