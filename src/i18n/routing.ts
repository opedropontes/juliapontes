import { defineRouting } from "next-intl/routing";

/**
 * Configuração canônica de rotas bilíngues (ADR-0006).
 * Prefixos explícitos `/pt` e `/it` para concentração de SEO (`hreflang`).
 */
export const routing = defineRouting({
  locales: ["pt", "it"],
  defaultLocale: "pt",
  localePrefix: "always",
});

export type AppLocale = (typeof routing.locales)[number];
