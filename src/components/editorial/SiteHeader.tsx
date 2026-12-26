import { getTranslations } from "next-intl/server";
import { ReadingThemeControl } from "@/components/ui/ReadingThemeControl";
import { Link } from "@/i18n/navigation";

export interface SiteHeaderProps {
  readonly locale: "pt" | "it";
  readonly currentPath?: string;
  readonly alternateHref?: string;
}

/**
 * Cabeçalho editorial bilíngue compartilhado por todas as páginas públicas (Design System §6).
 */
export async function SiteHeader({
  locale,
  currentPath = "/",
  alternateHref,
}: SiteHeaderProps) {
  const tNav = await getTranslations("nav");
  const tTheme = await getTranslations("theme");
  const otherLocale = locale === "pt" ? "it" : "pt";

  return (
    <header className="border-b border-[var(--color-hairline)] bg-[var(--color-canvas)]">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-4 px-6 py-4">
        <Link href="/" className="group focus-visible:rounded-[var(--radius-sm)]">
          <p className="font-[family-name:var(--font-serif)] text-lg font-semibold leading-6 text-[var(--color-primary)] group-hover:text-[var(--color-brand-primary)]">
            {tNav("brandName")}
          </p>
          <p className="text-xs text-[var(--color-secondary)]">{tNav("brandSubtitle")}</p>
        </Link>

        <nav
          aria-label={tNav("mainNavLabel")}
          className="hidden items-center gap-6 text-sm lg:flex"
        >
          <Link
            href="/sobre"
            className="font-medium text-[var(--color-primary)] hover:text-[var(--color-brand-primary)]"
          >
            {tNav("about")}
          </Link>
          <Link
            href="/cursos"
            className="font-medium text-[var(--color-primary)] hover:text-[var(--color-brand-primary)]"
          >
            {tNav("catalog")}
          </Link>
          <Link
            href="/gratis"
            className="font-medium text-[var(--color-primary)] hover:text-[var(--color-brand-primary)]"
          >
            {tNav("freeArea")}
          </Link>
          <Link
            href="/blog"
            className="font-medium text-[var(--color-primary)] hover:text-[var(--color-brand-primary)]"
          >
            {tNav("blog")}
          </Link>
          <Link
            href="/contato"
            className="font-medium text-[var(--color-primary)] hover:text-[var(--color-brand-primary)]"
          >
            {tNav("contact")}
          </Link>
        </nav>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="hidden sm:block">
            <ReadingThemeControl
              label={tTheme("label")}
              lightLabel={tTheme("light")}
              sepiaLabel={tTheme("sepia")}
              darkLabel={tTheme("dark")}
              systemLabel={tTheme("system")}
            />
          </div>
          <Link
            href={alternateHref ?? currentPath}
            locale={otherLocale}
            aria-label={`${locale === "pt" ? "PT / IT" : "IT / PT"} — ${tNav("switchLanguageLabel")}`}
            className="rounded-full bg-[var(--color-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-hairline)]"
          >
            {locale === "pt" ? "PT / IT" : "IT / PT"}
          </Link>
          <Link
            href="/entrar"
            className="rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
          >
            {tNav("studentArea")}
          </Link>
        </div>
      </div>

      {/* Navegação móvel limpa sem depender de JS extra */}
      <nav
        aria-label={`${tNav("mainNavLabel")} (mobile)`}
        className="flex flex-wrap items-center gap-4 border-t border-[var(--color-hairline)] px-6 py-2.5 text-xs lg:hidden"
      >
        <Link href="/sobre" className="font-medium text-[var(--color-primary)]">
          {tNav("about")}
        </Link>
        <Link href="/cursos" className="font-medium text-[var(--color-primary)]">
          {tNav("catalog")}
        </Link>
        <Link href="/gratis" className="font-medium text-[var(--color-primary)]">
          {tNav("freeArea")}
        </Link>
        <Link href="/blog" className="font-medium text-[var(--color-primary)]">
          {tNav("blog")}
        </Link>
        <Link href="/contato" className="font-medium text-[var(--color-primary)]">
          {tNav("contact")}
        </Link>
      </nav>
    </header>
  );
}
