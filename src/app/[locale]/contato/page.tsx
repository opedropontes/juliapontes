import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createContentContainer } from "@/application/content/container";
import { ContactForm } from "@/components/editorial/ContactForm";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import type { PublicSiteSettings } from "@/domain/content/types";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  const t = await getTranslations({ locale: resolvedLocale, namespace: "contact" });

  return {
    title: `${t("title")} — Júlia Pontes`,
    description: t("subtitle"),
    alternates: {
      languages: {
        "pt-BR": "/pt/contato",
        it: "/it/contato",
        "x-default": "/pt/contato",
      },
    },
  };
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const t = await getTranslations("contact");
  const container = createContentContainer();
  const turnstileSiteKey = container.ok
    ? (container.data.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? null)
    : null;

  let settings: PublicSiteSettings | null = null;
  if (container.ok) {
    try {
      settings = await container.data.contentService.getPublicSettings();
    } catch {
      // segue sem configurações de banco
    }
  }

  const whatsappHref =
    settings?.whatsappEnabled && settings.whatsappNumber
      ? `https://wa.me/${settings.whatsappNumber.replace(/\D/gu, "")}?text=${encodeURIComponent(
          resolvedLocale === "it" ? settings.whatsappMessageIt : settings.whatsappMessagePt,
        )}`
      : null;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/contato" />

      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-10 px-6 py-12">
        <div className="max-w-[64ch]">
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-serif)] text-4xl font-medium text-[var(--color-primary)]">
            {t("title")}
          </h1>
          <p className="mt-3 text-sm leading-6 text-[var(--color-secondary)]">{t("subtitle")}</p>
        </div>

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6 sm:p-8 lg:col-span-7">
            <ContactForm locale={resolvedLocale} turnstileSiteKey={turnstileSiteKey} />
          </div>

          <aside className="flex flex-col gap-6 lg:col-span-5">
            <div className="rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
              <h2 className="font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
                {t("directTitle")}
              </h2>

              {whatsappHref ? (
                <div className="mt-4 border-b border-[var(--color-hairline)] pb-5">
                  <p className="text-sm leading-6 text-[var(--color-secondary)]">
                    {t("whatsappBody")}
                  </p>
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex rounded-[var(--radius-sm)] bg-[var(--color-brand-secondary)] px-4 py-2.5 text-sm font-medium text-[var(--color-onbrand)] hover:opacity-90"
                  >
                    {t("whatsappCta")}
                  </a>
                </div>
              ) : null}

              <div className="mt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
                  {t("emailDirectLabel")}
                </p>
                <p className="mt-1 text-sm font-medium text-[var(--color-primary)]">
                  {settings?.contactEmail ?? "contato@juliapontes.com.br"}
                </p>
              </div>
            </div>
          </aside>
        </div>
      </main>

      <SiteFooter locale={resolvedLocale} settings={settings} />
    </div>
  );
}
