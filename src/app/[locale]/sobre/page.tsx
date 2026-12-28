import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { InstitutionalPageArticle } from "@/components/editorial/InstitutionalPageArticle";
import { buildInstitutionalPageMetadata } from "@/components/editorial/institutional-page-meta";
import { createContentContainer } from "@/infrastructure/bootstrap/content.container";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import type { PublicSiteSettings } from "@/domain/content/types";
import { Link } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";

  // Página editada no Estúdio (ADR-0011) tem prioridade sobre o JSX legado.
  const container = createContentContainer();
  if (container.ok) {
    const page = await container.data.contentService.getPublishedInstitutionalPage(
      resolvedLocale,
      "sobre",
    );
    if (page) {
      return buildInstitutionalPageMetadata(page, { pt: "/pt/sobre", it: "/it/sobre" });
    }
  }

  const t = await getTranslations({ locale: resolvedLocale, namespace: "about" });

  return {
    title: `${t("eyebrow")} — Júlia Pontes`,
    description: t("lead"),
    alternates: {
      languages: {
        "pt-BR": "/pt/sobre",
        it: "/it/sobre",
        "x-default": "/pt/sobre",
      },
    },
  };
}

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  let settings: PublicSiteSettings | null = null;
  const container = createContentContainer();
  if (container.ok) {
    const page = await container.data.contentService.getPublishedInstitutionalPage(
      resolvedLocale,
      "sobre",
    );
    if (page) {
      return (
        <InstitutionalPageArticle locale={resolvedLocale} page={page} currentPath="/sobre" />
      );
    }
    try {
      settings = await container.data.contentService.getPublicSettings();
    } catch {
      // fallback gracioso
    }
  }

  const t = await getTranslations("about");
  const tExt = await getTranslations("homeExtended");

  const timeline = [
    { period: t("t1Period"), title: t("t1Title"), desc: t("t1Desc") },
    { period: t("t2Period"), title: t("t2Title"), desc: t("t2Desc") },
    { period: t("t3Period"), title: t("t3Title"), desc: t("t3Desc") },
    { period: t("t4Period"), title: t("t4Title"), desc: t("t4Desc") },
  ] as const;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/sobre" />

      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-14 px-6 py-12">
        <section className="grid grid-cols-1 items-start gap-10 border-b border-[var(--color-hairline)] pb-12 lg:grid-cols-12">
          <div className="flex flex-col gap-4 lg:col-span-7">
            <p className="text-meta font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
              {t("eyebrow")}
            </p>
            <h1 className="font-serif text-display font-medium leading-[1.15] text-[var(--color-primary)]">
              {t("title")}
            </h1>
            <p className="jp-reading-prose max-w-[62ch] text-[var(--color-secondary)]">
              {t("lead")}
            </p>
          </div>

          <div className="relative aspect-[4/5] w-full overflow-hidden rounded-md border border-[var(--color-hairline)] bg-[var(--color-subtle)] lg:col-span-5">
            <Image
              src="/images/editorial/julia-portrait.jpg"
              alt={tExt("portraitAlt")}
              fill
              priority
              fetchPriority="high"
              sizes="(max-width: 1024px) 100vw, 480px"
              className="object-cover"
            />
          </div>
        </section>

        <section className="grid grid-cols-1 gap-8 border-b border-[var(--color-hairline)] pb-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="font-serif text-section font-medium text-[var(--color-primary)]">
              {t("timelineTitle")}
            </h2>
          </div>

          <ol className="divide-y divide-[var(--color-hairline)] border-y border-[var(--color-hairline)] lg:col-span-8">
            {timeline.map((step) => (
              <li key={step.period} className="grid grid-cols-1 gap-2 py-6 sm:grid-cols-12">
                <p className="text-meta font-semibold uppercase tracking-wide text-[var(--color-brand-primary)] sm:col-span-4">
                  {step.period}
                </p>
                <div className="sm:col-span-8">
                  <h3 className="font-serif text-reading font-medium text-[var(--color-primary)]">
                    {step.title}
                  </h3>
                  <p className="mt-1.5 text-body leading-6 text-[var(--color-secondary)]">
                    {step.desc}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="flex flex-col gap-4 lg:col-span-7">
            <h2 className="font-serif text-section font-medium text-[var(--color-primary)]">
              {t("methodTitle")}
            </h2>
            <p className="jp-reading-prose max-w-[62ch] text-[var(--color-secondary)]">
              {t("methodBody")}
            </p>
            <div className="pt-2">
              <Link
                href="/contato"
                className="inline-flex rounded-sm bg-[var(--color-brand-primary)] px-5 py-2.5 text-body font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
              >
                {t("contactCta")}
              </Link>
            </div>
          </div>

          <div className="relative aspect-[16/10] w-full overflow-hidden rounded-md border border-[var(--color-hairline)] bg-[var(--color-subtle)] lg:col-span-5">
            <Image
              src="/images/editorial/florence-blog.jpg"
              alt={t("methodTitle")}
              fill
              sizes="(max-width: 1024px) 100vw, 480px"
              className="object-cover"
            />
          </div>
        </section>
      </main>

      <SiteFooter locale={resolvedLocale} settings={settings} />
    </div>
  );
}
