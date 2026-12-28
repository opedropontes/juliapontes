import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";
import { loadSiteTextOverrides } from "@/infrastructure/content/site-texts.repository";
import { applyMessageOverrides } from "./apply-overrides";
import { routing } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;

  const base = (await import(`../../messages/${locale}.json`)).default as Record<string, unknown>;
  // Overrides de textos da UI (item 3 do PO / ADR-0011 §2): `loadSiteTextOverrides` nunca
  // lança — em falha de banco devolve `{}` e o render segue com os defaults versionados.
  const overrides = process.env.DATABASE_URL
    ? await loadSiteTextOverrides(process.env.DATABASE_URL, locale)
    : {};

  return {
    locale,
    messages: applyMessageOverrides(base, overrides),
  };
});
