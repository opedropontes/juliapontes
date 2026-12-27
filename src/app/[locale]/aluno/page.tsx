import Image from "next/image";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createContentContainer } from "@/application/content/container";
import { createLmsContainer } from "@/application/lms/container";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import type { PublicSiteSettings } from "@/domain/content/types";
import { Link } from "@/i18n/navigation";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export default async function StudentDashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  if (!actor) {
    redirect(`/${resolvedLocale}/entrar?next=%2Faluno`);
  }

  const t = await getTranslations("lms");
  const tAi = await getTranslations("aiTutor");
  const tBook = await getTranslations("booking");
  const tCat = await getTranslations("catalog");
  const tBilling = await getTranslations("billing");

  const lmsContainer = createLmsContainer();
  const contentContainer = createContentContainer();

  let settings: PublicSiteSettings | null = null;
  if (contentContainer.ok) {
    try {
      settings = await contentContainer.data.contentService.getPublicSettings();
    } catch {
      settings = null;
    }
  }

  const dashRes = lmsContainer.ok
    ? await lmsContainer.data.lmsService.getStudentDashboard(actor, resolvedLocale)
    : null;
  // Falha de dados ≠ curso vazio: erro com retry em vez de "Nenhum curso" (issue #42).
  const dashboardFailed = !dashRes || !dashRes.ok;

  const dashboard = dashRes && dashRes.ok
    ? dashRes.data
    : { enrolledCourses: [], certificates: [], availableLessonCredits: 0 };

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/aluno" />

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-12 px-6 py-12">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--color-hairline)] pb-8">
          <div className="max-w-[66ch]">
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
              {t("eyebrow")}
            </p>
            <h1 className="mt-2 font-[family-name:var(--font-serif)] text-4xl font-medium text-[var(--color-primary)]">
              {t("dashboardTitle")}
            </h1>
            <p className="mt-3 text-sm leading-6 text-[var(--color-secondary)]">
              {t("dashboardSubtitle")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!dashboardFailed ? (
              <span className="rounded-full bg-[var(--color-subtle)] px-3.5 py-1.5 text-xs font-medium text-[var(--color-primary)] tabular-nums">
                {tBilling("creditsBalanceLabel")}:{" "}
                <strong className="text-[var(--color-brand-primary)]">
                  {tBilling("creditsCount", { count: dashboard.availableLessonCredits })}
                </strong>
              </span>
            ) : null}
            <Link
              href="/aluno/agenda"
              className="rounded-[var(--radius-sm)] border border-[var(--color-brand-primary)]/40 bg-[var(--color-surface)] px-3.5 py-2 text-xs font-medium text-[var(--color-brand-primary)] hover:bg-[var(--color-subtle)]"
            >
              {tBook("openScheduleCta")} →
            </Link>
            <Link
              href="/aluno/tutor"
              className="rounded-[var(--radius-sm)] bg-[var(--color-brand-secondary)] px-3.5 py-2 text-xs font-medium text-[var(--color-onbrand)] hover:opacity-95"
            >
              {tAi("openTutorCta")} →
            </Link>
            <Link
              href="/conta"
              className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] px-3.5 py-2 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
            >
              {t("accountSettingsLink")}
            </Link>
          </div>
        </header>

        {/* Meus cursos matriculados */}
        <section className="flex flex-col gap-6">
          <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)]">
            {t("enrolledCoursesTitle")}
          </h2>

          {dashboardFailed ? (
            <ErrorRetryCallout />
          ) : dashboard.enrolledCourses.length === 0 ? (
            <div className="flex flex-col items-start gap-4 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
              <p className="text-sm text-[var(--color-secondary)]">{t("noCoursesYet")}</p>
              <Link
                href="/cursos"
                className="rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
              >
                {t("exploreCatalogCta")} →
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {dashboard.enrolledCourses.map((course) => (
                <article
                  key={course.courseId}
                  className="flex flex-col overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)]"
                >
                  {course.coverImagePath ? (
                    <Link
                      href={`/aluno/cursos/${course.courseId}`}
                      className="group relative block aspect-[16/9] w-full overflow-hidden bg-[var(--color-subtle)]"
                    >
                      <Image
                        src={course.coverImagePath}
                        alt={course.title}
                        fill
                        sizes="(max-width: 768px) 100vw, 560px"
                        className="object-cover transition-transform duration-200 ease-out group-hover:scale-[1.02] motion-reduce:transform-none"
                      />
                    </Link>
                  ) : null}

                  <div className="flex flex-1 flex-col gap-4 p-6">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-full bg-[var(--color-brand-secondary)]/12 px-2.5 py-0.5 font-semibold text-[var(--color-brand-secondary)]">
                        {course.discipline === "PORTUGUESE"
                          ? tCat("disciplinePortuguese")
                          : tCat("disciplineItalian")}
                      </span>
                      <span className="text-[var(--color-secondary)]">
                        {t("workloadHours", { hours: course.workloadHours })}
                      </span>
                    </div>

                    <div>
                      <h3 className="font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
                        <Link
                          href={`/aluno/cursos/${course.courseId}`}
                          className="hover:text-[var(--color-brand-primary)]"
                        >
                          {course.title}
                        </Link>
                      </h3>
                      <p className="mt-1 text-xs leading-5 text-[var(--color-secondary)]">
                        {course.subtitle}
                      </p>
                    </div>

                    <div className="mt-auto flex flex-col gap-2 pt-2">
                      <div className="flex items-center justify-between text-xs text-[var(--color-secondary)] tabular-nums">
                        <span>
                          {t("progressLabel", {
                            completed: course.completedLessons,
                            total: course.totalLessons,
                            pct: course.progressPct,
                          })}
                        </span>
                      </div>
                      <progress
                        max={100}
                        value={course.progressPct}
                        aria-label={course.title}
                        className="h-2 w-full overflow-hidden rounded-full accent-[var(--color-brand-primary)]"
                      />

                      <div className="mt-2 flex flex-wrap gap-2">
                        <Link
                          href={
                            course.nextLessonId
                              ? `/aluno/cursos/${course.courseId}?aula=${course.nextLessonId}`
                              : `/aluno/cursos/${course.courseId}`
                          }
                          className="rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
                        >
                          {course.completedLessons > 0
                            ? t("continueCourseCta")
                            : t("startCourseCta")}{" "}
                          →
                        </Link>
                        {course.certificate ? (
                          <a
                            href={`/api/lms/certificates/${course.certificate.id}/pdf?locale=${resolvedLocale}`}
                            className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] px-3.5 py-2 text-sm font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
                          >
                            {t("downloadCertificatePdf")}
                          </a>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Certificados emitidos */}
        {!dashboardFailed ? (
          <section className="flex flex-col gap-5 border-t border-[var(--color-hairline)] pt-8">
            <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)]">
              {t("certificatesTitle")}
            </h2>

            {dashboard.certificates.length === 0 ? (
              <p className="text-sm text-[var(--color-secondary)]">{t("noCertificatesYet")}</p>
            ) : (
              <ul className="divide-y divide-[var(--color-hairline)] rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)]">
                {dashboard.certificates.map((cert) => (
                  <li
                    key={cert.id}
                    className="flex flex-wrap items-center justify-between gap-4 p-5"
                  >
                    <div>
                      <p className="font-[family-name:var(--font-serif)] text-lg font-medium text-[var(--color-primary)]">
                        {cert.courseTitleSnapshot}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--color-secondary)] tabular-nums">
                        {cert.verificationCode} · {t("workloadHours", { hours: cert.workloadHours })}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <Link
                        href={`/certificados/${cert.verificationCode}`}
                        className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
                      >
                        {t("verifyCertificateLink")}
                      </Link>
                      <a
                        href={`/api/lms/certificates/${cert.id}/pdf?locale=${resolvedLocale}`}
                        className="rounded-[var(--radius-sm)] bg-[var(--color-brand-secondary)] px-3.5 py-2 text-xs font-medium text-[var(--color-onbrand)]"
                      >
                        {t("downloadCertificatePdf")}
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </main>

      <SiteFooter locale={resolvedLocale} settings={settings} />
    </div>
  );
}
