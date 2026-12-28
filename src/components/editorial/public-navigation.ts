import { cache } from "react";
import { buildPublicNavigation } from "@/domain/content/navigation";
import type { PublicNavigation } from "@/domain/content/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { createContentContainer } from "@/infrastructure/bootstrap/content.container";
import { logger } from "@/infrastructure/logging/logger";

/**
 * Carrega o menu público (cabeçalho + rodapé) do banco (`navigation_items`) com fallback
 * para os links padrão `nav.*`. Envolvido em `cache()` do React: `SiteHeader` e `SiteFooter`
 * compartilham a mesma consulta dentro de uma requisição (1 query por render, não 2).
 * Em falha de banco/ambiente registra `site_navigation.fallback` e devolve o fallback —
 * o cabeçalho/rodapé público nunca deixam de renderizar.
 *
 * @param locale Locale para resolver `label_pt`/`label_it` dos itens.
 * @returns `{ header, footer }` prontos para renderizar.
 * @throws Nunca lança — falhas do serviço caem no fallback padrão.
 * @example
 * const navigation = await loadPublicNavigation("pt");
 * navigation.header.map((link) => (link.source === "db" ? link.label : link.labelKey));
 */
export const loadPublicNavigation = cache(
  async (locale: SupportedLocale): Promise<PublicNavigation> => {
    const container = createContentContainer();
    if (container.ok) {
      try {
        return await container.data.contentService.getPublicNavigation(locale);
      } catch (error) {
        logger.warn("site_navigation.fallback", {
          locale,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return buildPublicNavigation([]);
  },
);
