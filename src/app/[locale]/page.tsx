import { getTranslations, setRequestLocale } from "next-intl/server";
import { ReadingThemeControl } from "@/components/ui/ReadingThemeControl";
import { Link } from "@/i18n/navigation";

/**
 * Página inicial base do scaffold (Fase 2).
 * As seções completas do site público, blog e área gratuita entram na Fase 4 (#5).
 */
export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const tNav = await getTranslations("nav");
  const tTheme = await getTranslations("theme");
  const tHome = await getTranslations("home");
  const tFooter = await getTranslations("footer");
  const otherLocale = locale === "pt" ? "it" : "pt";

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-[var(--color-hairline)] bg-[var(--color-canvas)]">
        <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-6 px-6 py-4">
          <div>
            <p className="font-[family-name:var(--font-serif)] text-lg font-semibold leading-6 text-[var(--color-primary)]">
              {tNav("brandName")}
            </p>
            <p className="text-xs text-[var(--color-secondary)]">{tNav("brandSubtitle")}</p>
          </div>

          <nav aria-label={tNav("mainNavLabel")} className="hidden items-center gap-6 text-sm md:flex">
            <span className="font-medium text-[var(--color-primary)]">{tNav("about")}</span>
            <span className="font-medium text-[var(--color-primary)]">{tNav("catalog")}</span>
            <span className="font-medium text-[var(--color-primary)]">{tNav("privateLessons")}</span>
            <span className="font-medium text-[var(--color-primary)]">{tNav("freeArea")}</span>
            <span className="font-medium text-[var(--color-primary)]">{tNav("blog")}</span>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href="/"
              locale={otherLocale}
              aria-label={`${locale === "pt" ? "PT / IT" : "IT / PT"} — ${tNav("switchLanguageLabel")}`}
              className="rounded-full bg-[var(--color-subtle)] px-3 py-1 text-xs font-semibold text-[var(--color-primary)]"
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
      </header>

      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-10 px-6 py-12">
        <div className="flex justify-end">
          <ReadingThemeControl
            label={tTheme("label")}
            lightLabel={tTheme("light")}
            sepiaLabel={tTheme("sepia")}
            darkLabel={tTheme("dark")}
            systemLabel={tTheme("system")}
          />
        </div>

        <section className="grid grid-cols-1 items-start gap-10 border-b border-[var(--color-hairline)] pb-12 lg:grid-cols-12">
          <div className="flex flex-col gap-4 lg:col-span-8">
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
              {tHome("eyebrow")}
            </p>
            <h1 className="font-[family-name:var(--font-serif)] text-4xl font-medium leading-[1.15] text-[var(--color-primary)]">
              {tHome("headline")}
            </h1>
            <p className="max-w-[64ch] text-sm leading-6 text-[var(--color-secondary)]">
              {tHome("lead")}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <span className="rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-5 py-3 text-sm font-medium text-[var(--color-onbrand)]">
                {tHome("primaryCta")}
              </span>
              <span className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] px-5 py-3 text-sm font-medium text-[var(--color-primary)]">
                {tHome("secondaryCta")}
              </span>
            </div>
          </div>

          <aside className="rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6 lg:col-span-4">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--color-brand-secondary)]">
              {tHome("credentialsEyebrow")}
            </p>
            <dl className="mt-4 space-y-4">
              <div className="border-b border-[var(--color-hairline)] pb-3">
                <dt className="text-xs font-semibold text-[var(--color-secondary)]">
                  {tHome("credential1Period")}
                </dt>
                <dd className="mt-1 text-sm font-medium text-[var(--color-primary)]">
                  {tHome("credential1Title")}
                </dd>
              </div>
              <div className="border-b border-[var(--color-hairline)] pb-3">
                <dt className="text-xs font-semibold text-[var(--color-secondary)]">
                  {tHome("credential2Period")}
                </dt>
                <dd className="mt-1 text-sm font-medium text-[var(--color-primary)]">
                  {tHome("credential2Title")}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-[var(--color-brand-primary)]">
                  {tHome("credential3Period")}
                </dt>
                <dd className="mt-1 text-sm font-medium text-[var(--color-primary)]">
                  {tHome("credential3Title")}
                </dd>
              </div>
            </dl>
          </aside>
        </section>
      </main>

      <footer className="border-t border-[var(--color-hairline)] bg-[var(--color-surface)]">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-4 px-6 py-8 text-xs text-[var(--color-secondary)] md:flex-row md:items-center md:justify-between">
          <p className="max-w-[60ch]">{tFooter("bio")}</p>
          <p className="font-medium text-[var(--color-primary)]">
            {tFooter("privacy")} · {tFooter("cookies")} · {tFooter("terms")}
          </p>
        </div>
        <div className="border-t border-[var(--color-hairline)] px-6 py-4 text-center text-xs text-[var(--color-secondary)]">
          {tFooter("copyright")}
        </div>
      </footer>
    </div>
  );
}
