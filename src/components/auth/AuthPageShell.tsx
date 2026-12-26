import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ReadingThemeControl } from "@/components/ui/ReadingThemeControl";
import { Link } from "@/i18n/navigation";

export interface AuthPageShellProps {
  readonly locale: string;
  readonly currentPath: string;
  readonly eyebrow: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly maxWidthClass?: string;
  readonly children: ReactNode;
}

/**
 * Moldura editorial reutilizável para páginas de autenticação, verificação e conta.
 */
export async function AuthPageShell({
  locale,
  currentPath,
  eyebrow,
  title,
  subtitle,
  maxWidthClass = "max-w-[540px]",
  children,
}: AuthPageShellProps) {
  const tNav = await getTranslations("nav");
  const tTheme = await getTranslations("theme");
  const otherLocale = locale === "pt" ? "it" : "pt";

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-[var(--color-hairline)] bg-[var(--color-canvas)]">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-4 px-6 py-4">
          <Link href="/" className="group focus-visible:rounded-[var(--radius-sm)]">
            <p className="font-[family-name:var(--font-serif)] text-lg font-semibold leading-6 text-[var(--color-primary)] group-hover:text-[var(--color-brand-primary)]">
              {tNav("brandName")}
            </p>
            <p className="text-xs text-[var(--color-secondary)]">{tNav("brandSubtitle")}</p>
          </Link>

          <div className="flex flex-wrap items-center gap-3">
            <ReadingThemeControl
              label={tTheme("label")}
              lightLabel={tTheme("light")}
              sepiaLabel={tTheme("sepia")}
              darkLabel={tTheme("dark")}
              systemLabel={tTheme("system")}
            />
            <Link
              href={currentPath}
              locale={otherLocale}
              aria-label={`${locale === "pt" ? "PT / IT" : "IT / PT"} — ${tNav("switchLanguageLabel")}`}
              className="rounded-full bg-[var(--color-subtle)] px-3 py-1 text-xs font-semibold text-[var(--color-primary)]"
            >
              {locale === "pt" ? "PT / IT" : "IT / PT"}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full flex-1 flex-col items-center justify-center px-6 py-12">
        <div className={`w-full ${maxWidthClass}`}>
          <div className="mb-6">
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
              {eyebrow}
            </p>
            <h1 className="mt-2 font-[family-name:var(--font-serif)] text-3xl font-medium leading-tight text-[var(--color-primary)]">
              {title}
            </h1>
            {subtitle ? (
              <p className="mt-2 text-sm leading-6 text-[var(--color-secondary)]">{subtitle}</p>
            ) : null}
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6 sm:p-8">
            {children}
          </div>

          <p className="mt-6 text-center text-xs text-[var(--color-secondary)]">
            <Link
              href="/"
              className="font-medium text-[var(--color-brand-accent)] underline underline-offset-4 hover:text-[var(--color-brand-primary)]"
            >
              {tNav("backToHome")}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
