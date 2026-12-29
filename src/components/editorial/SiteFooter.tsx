import { getTranslations } from "next-intl/server";
import { CookiePreferencesTrigger } from "@/components/privacy/CookiePreferencesTrigger";
import type { PublicNavigationLink, PublicSiteSettings } from "@/domain/content/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { Link } from "@/i18n/navigation";
import { NewsletterForm } from "./NewsletterForm";
import { loadPublicNavigation } from "./public-navigation";

export interface SiteFooterProps {
  readonly locale: SupportedLocale;
  readonly settings?: PublicSiteSettings | null;
  /**
   * Exibe o formulário de inscrição na newsletter (padrão `true`). A página `/newsletter`
   * passa `false` porque renderiza o formulário principal no corpo da página — evita dois
   * formulários com os mesmos ids de campo na mesma página.
   */
  readonly showNewsletter?: boolean;
}

function linkKey(link: PublicNavigationLink): string {
  return link.source === "db" ? `db-${link.id}` : `default-${link.labelKey}`;
}

/**
 * Rodapé editorial compartilhado com revogação permanente de cookies (ANPD / Garante)
 * e atalho opcional de WhatsApp controlado por `site_settings`. A coluna "Explorar" vem
 * de `loadPublicNavigation` (que consulta `getPublicNavigation` — configurável em
 * `/admin/textos`; fallback para `nav.*`).
 */
export async function SiteFooter({ locale, settings, showNewsletter = true }: SiteFooterProps) {
  const tNav = await getTranslations("nav");
  const tFooter = await getTranslations("footer");
  const navigation = await loadPublicNavigation(locale);

  const whatsappHref =
    settings?.whatsappEnabled && settings.whatsappNumber
      ? `https://wa.me/${settings.whatsappNumber.replace(/\D/gu, "")}?text=${encodeURIComponent(
          locale === "it" ? settings.whatsappMessageIt : settings.whatsappMessagePt,
        )}`
      : null;

  const labelOf = (link: PublicNavigationLink): string =>
    link.source === "db" ? link.label : tNav(link.labelKey);

  return (
    <footer className="mt-16 border-t border-[var(--color-hairline)] bg-[var(--color-surface)]">
      <div className="mx-auto grid max-w-[1240px] grid-cols-1 gap-8 px-6 py-10 md:grid-cols-12">
        <div className="md:col-span-5">
          <p className="font-serif text-reading font-semibold text-[var(--color-primary)]">
            {tNav("brandName")}
          </p>
          <p className="mt-2 max-w-[46ch] text-meta leading-5 text-[var(--color-secondary)]">
            {tFooter("bio")}
          </p>
          {whatsappHref ? (
            <p className="mt-4">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-sm border border-[var(--color-hairline)] bg-[var(--color-canvas)] px-3.5 py-2 text-meta font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
              >
                {tFooter("whatsappCta")}
              </a>
            </p>
          ) : null}

          {showNewsletter ? (
            <div className="mt-6 border-t border-[var(--color-hairline)] pt-5">
              <p className="font-serif text-reading font-medium text-[var(--color-primary)]">
                {tFooter("newsletterTitle")}
              </p>
              <p className="mt-1 text-meta leading-5 text-[var(--color-secondary)]">
                {tFooter("newsletterBody")}
              </p>
              <div className="mt-3 max-w-[440px]">
                <NewsletterForm locale={locale} source="footer" compact />
              </div>
            </div>
          ) : null}
        </div>

        <div className="md:col-span-3">
          <p className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--color-secondary)]">
            {tFooter("exploreTitle")}
          </p>
          <ul className="mt-3 space-y-2 text-meta">
            {navigation.footer.map((link) => (
              <li key={linkKey(link)}>
                {link.href.startsWith("https://") ? (
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-6 items-center text-[var(--color-primary)] hover:underline"
                  >
                    {labelOf(link)}
                  </a>
                ) : (
                  <Link
                    href={link.href}
                    className="inline-flex min-h-6 items-center text-[var(--color-primary)] hover:underline"
                  >
                    {labelOf(link)}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="md:col-span-4">
          <p className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--color-secondary)]">
            {tFooter("legalTitle")}
          </p>
          <ul className="mt-3 space-y-2 text-meta">
            <li>
              <Link
                href="/privacidade"
                className="inline-flex min-h-6 items-center text-[var(--color-primary)] hover:underline"
              >
                {tFooter("privacy")}
              </Link>
            </li>
            <li>
              <Link
                href="/cookies"
                className="inline-flex min-h-6 items-center text-[var(--color-primary)] hover:underline"
              >
                {tFooter("cookiePolicy")}
              </Link>
            </li>
            <li>
              <Link
                href="/termos"
                className="inline-flex min-h-6 items-center text-[var(--color-primary)] hover:underline"
              >
                {tFooter("terms")}
              </Link>
            </li>
            <li className="pt-1">
              <CookiePreferencesTrigger label={tFooter("cookies")} />
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-[var(--color-hairline)] px-6 py-4 text-center text-meta text-[var(--color-secondary)]">
        {tFooter("copyright")}
      </div>
    </footer>
  );
}
