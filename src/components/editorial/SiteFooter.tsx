import { getTranslations } from "next-intl/server";
import { CookiePreferencesTrigger } from "@/components/privacy/CookiePreferencesTrigger";
import type { PublicSiteSettings } from "@/domain/content/types";
import { Link } from "@/i18n/navigation";

export interface SiteFooterProps {
  readonly locale: "pt" | "it";
  readonly settings?: PublicSiteSettings | null;
}

/**
 * Rodapé editorial compartilhado com revogação permanente de cookies (ANPD / Garante)
 * e atalho opcional de WhatsApp controlado por `site_settings`.
 */
export async function SiteFooter({ locale, settings }: SiteFooterProps) {
  const tNav = await getTranslations("nav");
  const tFooter = await getTranslations("footer");

  const whatsappHref =
    settings?.whatsappEnabled && settings.whatsappNumber
      ? `https://wa.me/${settings.whatsappNumber.replace(/\D/gu, "")}?text=${encodeURIComponent(
          locale === "it" ? settings.whatsappMessageIt : settings.whatsappMessagePt,
        )}`
      : null;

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
        </div>

        <div className="md:col-span-3">
          <p className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--color-secondary)]">
            {tFooter("exploreTitle")}
          </p>
          <ul className="mt-3 space-y-2 text-meta">
            <li>
              <Link href="/sobre" className="inline-flex min-h-6 items-center text-[var(--color-primary)] hover:underline">
                {tNav("about")}
              </Link>
            </li>
            <li>
              <Link href="/cursos" className="inline-flex min-h-6 items-center text-[var(--color-primary)] hover:underline">
                {tNav("catalog")}
              </Link>
            </li>
            <li>
              <Link href="/gratis" className="inline-flex min-h-6 items-center text-[var(--color-primary)] hover:underline">
                {tNav("freeArea")}
              </Link>
            </li>
            <li>
              <Link href="/blog" className="inline-flex min-h-6 items-center text-[var(--color-primary)] hover:underline">
                {tNav("blog")}
              </Link>
            </li>
            <li>
              <Link href="/contato" className="inline-flex min-h-6 items-center text-[var(--color-primary)] hover:underline">
                {tNav("contact")}
              </Link>
            </li>
          </ul>
        </div>

        <div className="md:col-span-4">
          <p className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--color-secondary)]">
            {tFooter("legalTitle")}
          </p>
          <ul className="mt-3 space-y-2 text-meta">
            <li>
              <Link href="/privacidade" className="inline-flex min-h-6 items-center text-[var(--color-primary)] hover:underline">
                {tFooter("privacy")}
              </Link>
            </li>
            <li>
              <Link href="/cookies" className="inline-flex min-h-6 items-center text-[var(--color-primary)] hover:underline">
                {tFooter("cookiePolicy")}
              </Link>
            </li>
            <li>
              <Link href="/termos" className="inline-flex min-h-6 items-center text-[var(--color-primary)] hover:underline">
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
