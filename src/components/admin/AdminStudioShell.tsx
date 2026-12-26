import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { ReadingThemeControl } from "@/components/ui/ReadingThemeControl";
import type { SupportedLocale, UserRole } from "@/domain/identity/types";
import { Link } from "@/i18n/navigation";

export interface AdminStudioShellProps {
  readonly locale: SupportedLocale;
  readonly currentSection: "overview" | "integrations" | "schedule";
  readonly actorRole: UserRole;
  readonly eyebrow: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly children: ReactNode;
}

/**
 * Moldura reutilizável do Estúdio Administrativo com navegação dedicada
 * (Visão geral · Integrações), seguindo o Design System editorial bilíngue.
 */
export async function AdminStudioShell({
  locale,
  currentSection,
  actorRole,
  eyebrow,
  title,
  subtitle,
  children,
}: AdminStudioShellProps) {
  const tNav = await getTranslations("nav");
  const tTheme = await getTranslations("theme");
  const tInt = await getTranslations("integrations");
  const tBook = await getTranslations("booking");
  const otherLocale = locale === "pt" ? "it" : "pt";
  const currentPath =
    currentSection === "integrations"
      ? "/admin/integracoes"
      : currentSection === "schedule"
        ? "/admin/agenda"
        : "/admin";

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)]">
      <header className="border-b border-[var(--color-hairline)] bg-[var(--color-surface)]">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-6">
            <Link href="/" className="group focus-visible:rounded-[var(--radius-sm)]">
              <p className="font-[family-name:var(--font-serif)] text-lg font-semibold leading-6 text-[var(--color-primary)] group-hover:text-[var(--color-brand-primary)]">
                {tNav("brandName")}
              </p>
              <p className="text-xs text-[var(--color-secondary)]">{tInt("eyebrow")}</p>
            </Link>

            <nav aria-label={tInt("navAriaLabel")} className="flex items-center gap-1">
              <Link
                href="/admin"
                aria-current={currentSection === "overview" ? "page" : undefined}
                className={`rounded-[var(--radius-sm)] px-3 py-1.5 text-sm font-medium transition-colors ${
                  currentSection === "overview"
                    ? "bg-[var(--color-subtle)] text-[var(--color-brand-primary)]"
                    : "text-[var(--color-secondary)] hover:bg-[var(--color-subtle)] hover:text-[var(--color-primary)]"
                }`}
              >
                {tInt("navOverview")}
              </Link>
              {actorRole === "ADMIN" ? (
                <>
                  <Link
                    href="/admin/agenda"
                    aria-current={currentSection === "schedule" ? "page" : undefined}
                    className={`rounded-[var(--radius-sm)] px-3 py-1.5 text-sm font-medium transition-colors ${
                      currentSection === "schedule"
                        ? "bg-[var(--color-subtle)] text-[var(--color-brand-primary)]"
                        : "text-[var(--color-secondary)] hover:bg-[var(--color-subtle)] hover:text-[var(--color-primary)]"
                    }`}
                  >
                    {tBook("navSchedule")}
                  </Link>
                  <Link
                    href="/admin/integracoes"
                    aria-current={currentSection === "integrations" ? "page" : undefined}
                    className={`rounded-[var(--radius-sm)] px-3 py-1.5 text-sm font-medium transition-colors ${
                      currentSection === "integrations"
                        ? "bg-[var(--color-subtle)] text-[var(--color-brand-primary)]"
                        : "text-[var(--color-secondary)] hover:bg-[var(--color-subtle)] hover:text-[var(--color-primary)]"
                    }`}
                  >
                    {tInt("navIntegrations")}
                  </Link>
                </>
              ) : null}
            </nav>
          </div>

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
              href={currentPath}
              locale={otherLocale}
              aria-label={`${locale === "pt" ? "PT / IT" : "IT / PT"} — ${tNav("switchLanguageLabel")}`}
              className="rounded-full bg-[var(--color-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-hairline)]"
            >
              {locale === "pt" ? "PT / IT" : "IT / PT"}
            </Link>
            <Link
              href="/aluno"
              className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
            >
              {tNav("studentArea")}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-8 px-6 py-10">
        <header className="border-b border-[var(--color-hairline)] pb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
            {eyebrow}
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-serif)] text-3xl font-medium text-[var(--color-primary)]">
            {title}
          </h1>
          {subtitle ? (
            <p className="mt-2 max-w-[74ch] text-sm leading-6 text-[var(--color-secondary)]">
              {subtitle}
            </p>
          ) : null}
        </header>

        {children}
      </main>
    </div>
  );
}
