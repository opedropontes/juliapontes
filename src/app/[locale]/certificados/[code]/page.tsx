import { getTranslations, setRequestLocale } from "next-intl/server";
import { createContentContainer } from "@/infrastructure/bootstrap/content.container";
import { createLmsContainer } from "@/infrastructure/bootstrap/lms.container";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import type { PublicSiteSettings } from "@/domain/content/types";

export const dynamic = "force-dynamic";

export default async function CertificateVerificationPage({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}) {
  const { locale, code } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const t = await getTranslations("certificates");
  const tLms = await getTranslations("lms");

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

  const verifyRes = lmsContainer.ok
    ? await lmsContainer.data.lmsService.verifyPublicCertificate(code)
    : null;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath={`/certificados/${code}`} />

      <main className="mx-auto flex w-full max-w-[780px] flex-1 flex-col justify-center gap-6 px-6 py-14">
        <p className="text-meta font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
          {t("eyebrow")}
        </p>

        {!verifyRes || !verifyRes.ok ? (
          <div className="flex flex-col gap-4 rounded-md border border-[var(--color-hairline)] bg-[var(--color-surface)] p-8">
            <h1 className="font-serif text-display font-medium text-[var(--color-primary)]">
              {t("notFoundTitle")}
            </h1>
            <p className="text-body leading-6 text-[var(--color-secondary)]">{t("notFoundBody")}</p>
          </div>
        ) : (
          <article className="flex flex-col gap-6 rounded-md border border-[var(--color-hairline)] bg-[var(--color-surface)] p-8">
            <EditorialCallout tone={verifyRes.data.valid ? "success" : "danger"} role="status">
              <p className="font-semibold">
                {verifyRes.data.valid ? t("validTitle") : t("revokedTitle")}
              </p>
            </EditorialCallout>

            <h1 className="font-serif text-display font-medium text-[var(--color-primary)]">
              {verifyRes.data.courseTitle}
            </h1>

            <dl className="grid grid-cols-1 gap-5 border-t border-[var(--color-hairline)] pt-6 sm:grid-cols-2">
              <div>
                <dt className="text-meta font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
                  {t("studentLabel")}
                </dt>
                <dd className="mt-1 text-block font-medium text-[var(--color-primary)]">
                  {verifyRes.data.studentName}
                </dd>
              </div>
              {verifyRes.data.studentCpfMasked ? (
                <div>
                  <dt className="text-meta font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
                    {t("cpfLabel")}
                  </dt>
                  <dd className="mt-1 text-body text-[var(--color-primary)] tabular-nums">
                    {verifyRes.data.studentCpfMasked}
                  </dd>
                </div>
              ) : null}
              <div>
                <dt className="text-meta font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
                  {t("codeLabel")}
                </dt>
                <dd className="mt-1 font-mono text-body font-semibold text-[var(--color-brand-primary)]">
                  {verifyRes.data.verificationCode}
                </dd>
              </div>
              <div>
                <dt className="text-meta font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
                  {t("workloadLabel")}
                </dt>
                <dd className="mt-1 text-body text-[var(--color-primary)]">
                  {tLms("workloadHours", { hours: verifyRes.data.workloadHours })}
                </dd>
              </div>
              <div>
                <dt className="text-meta font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
                  {t("issuedAtLabel")}
                </dt>
                <dd className="mt-1 text-body text-[var(--color-primary)] tabular-nums">
                  {new Intl.DateTimeFormat(resolvedLocale === "it" ? "it-IT" : "pt-BR", {
                    day: "2-digit",
                    month: "long",
                    year: "numeric",
                  }).format(verifyRes.data.issuedAt)}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-meta font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
                  {t("issuerLabel")}
                </dt>
                <dd className="mt-1 text-body font-medium text-[var(--color-primary)]">
                  {verifyRes.data.issuer} · USP / Circolo Italiano San Paolo
                </dd>
              </div>
            </dl>
          </article>
        )}
      </main>

      <SiteFooter locale={resolvedLocale} settings={settings} />
    </div>
  );
}
