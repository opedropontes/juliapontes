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
        <Link href="/" className="group focus-visible:rounded-sm">
          <p className="font-serif text-reading font-semibold leading-6 text-[var(--color-primary)] group-hover:text-[var(--color-brand-primary)]">
            {tNav("brandName")}
          </p>
          <p className="text-meta text-[var(--color-secondary)]">{tNav("brandSubtitle")}</p>
        </Link>

        <nav
          aria-label={tNav("mainNavLabel")}
          className="hidden items-center gap-6 text-body lg:flex"
        >
          <Link
            href="/sobre"
            className="inline-flex min-h-6 items-center font-medium text-[var(--color-primary)] hover:text-[var(--color-brand-primary)]"
          >
            {tNav("about")}
          </Link>
          <Link
            href="/cursos"
            className="inline-flex min-h-6 items-center font-medium text-[var(--color-primary)] hover:text-[var(--color-brand-primary)]"
          >
            {tNav("catalog")}
          </Link>
          <Link
            href="/gratis"
            className="inline-flex min-h-6 items-center font-medium text-[var(--color-primary)] hover:text-[var(--color-brand-primary)]"
          >
            {tNav("freeArea")}
          </Link>
          <Link
            href="/blog"
            className="inline-flex min-h-6 items-center font-medium text-[var(--color-primary)] hover:text-[var(--color-brand-primary)]"
          >
            {tNav("blog")}
          </Link>
          <Link
            href="/contato"
            className="inline-flex min-h-6 items-center font-medium text-[var(--color-primary)] hover:text-[var(--color-brand-primary)]"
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
            aria-label={`${tNav("switchLanguageText")} — ${tNav("switchLanguageLabel")}`}
            className="rounded-pill bg-[var(--color-subtle)] px-3 py-1.5 text-meta font-semibold text-[var(--color-primary)] hover:bg-[var(--color-hairline)]"
          >
            {tNav("switchLanguageText")}
          </Link>
          <Link
            href="/aluno"
            className="rounded-sm bg-[var(--color-brand-primary)] px-4 py-2 text-body font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
          >
            {tNav("studentArea")}
          </Link>
        </div>
      </div>

      {/* Navegação móvel limpa sem depender de JS extra */}
      <nav
        aria-label={`${tNav("mainNavLabel")} (mobile)`}
        className="flex flex-wrap items-center gap-4 border-t border-[var(--color-hairline)] px-6 py-2.5 text-meta lg:hidden"
      >
        <Link href="/sobre" className="inline-flex min-h-6 items-center font-medium text-[var(--color-primary)]">
          {tNav("about")}
        </Link>
        <Link href="/cursos" className="inline-flex min-h-6 items-center font-medium text-[var(--color-primary)]">
          {tNav("catalog")}
        </Link>
        <Link href="/gratis" className="inline-flex min-h-6 items-center font-medium text-[var(--color-primary)]">
          {tNav("freeArea")}
        </Link>
        <Link href="/blog" className="inline-flex min-h-6 items-center font-medium text-[var(--color-primary)]">
          {tNav("blog")}
        </Link>
        <Link href="/contato" className="inline-flex min-h-6 items-center font-medium text-[var(--color-primary)]">
          {tNav("contact")}
        </Link>
      </nav>
    </header>
  );
}
