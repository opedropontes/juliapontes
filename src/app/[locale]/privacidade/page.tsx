import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { InstitutionalPageArticle } from "@/components/editorial/InstitutionalPageArticle";
import { buildInstitutionalPageMetadata } from "@/components/editorial/institutional-page-meta";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { createContentContainer } from "@/infrastructure/bootstrap/content.container";
import { Link } from "@/i18n/navigation";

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
      "privacidade",
    );
    if (page) {
      return buildInstitutionalPageMetadata(page, {
        pt: "/pt/privacidade",
        it: "/it/privacidade",
      });
    }
  }

  const t = await getTranslations({ locale: resolvedLocale, namespace: "legal" });

  return {
    title: `${t("privacyTitle")} — Júlia Pontes`,
    description: t("privacyIntro"),
    alternates: {
      languages: {
        "pt-BR": "/pt/privacidade",
        it: "/it/privacidade",
        "x-default": "/pt/privacidade",
      },
    },
  };
}

export default async function PrivacyPolicyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const container = createContentContainer();
  if (container.ok) {
    const page = await container.data.contentService.getPublishedInstitutionalPage(
      resolvedLocale,
      "privacidade",
    );
    if (page) {
      return (
        <InstitutionalPageArticle
          locale={resolvedLocale}
          page={page}
          currentPath="/privacidade"
        />
      );
    }
  }

  const t = await getTranslations("legal");

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/privacidade" />

      <main className="mx-auto flex w-full max-w-[820px] flex-1 flex-col gap-6 px-6 py-12">
        <p className="text-meta font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
          {t("eyebrow")}
        </p>
        <h1 className="font-serif text-display font-medium text-[var(--color-primary)]">
          {t("privacyTitle")}
        </h1>
        <p className="text-meta text-[var(--color-secondary)]">{t("privacyUpdated")}</p>
        <p className="jp-reading-prose text-[var(--color-primary)]">{t("privacyIntro")}</p>

        <section className="space-y-4 border-t border-[var(--color-hairline)] pt-6 text-body leading-7 text-[var(--color-secondary)]">
          <h2 className="font-serif text-section font-medium text-[var(--color-primary)]">
            {t("privacySection1Title")}
          </h2>
          <p>
            {t("privacySection1Body")}
          </p>

          <h2 className="pt-2 font-serif text-section font-medium text-[var(--color-primary)]">
            {t("privacySection2Title")}
          </h2>
          <p>
            {t("privacySection2Body")}
          </p>
          <p>
            <Link
              href="/conta"
              className="font-medium text-[var(--color-brand-accent)] underline underline-offset-4"
            >
              {t("privacyAccountCta")} →
            </Link>
          </p>
        </section>
      </main>

      <SiteFooter locale={resolvedLocale} />
    </div>
  );
}
