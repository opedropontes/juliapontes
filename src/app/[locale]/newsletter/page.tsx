import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { NewsletterForm } from "@/components/editorial/NewsletterForm";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import type { PublicSiteSettings } from "@/domain/content/types";
import { createContentContainer } from "@/infrastructure/bootstrap/content.container";

export const dynamic = "force-dynamic";

/**
 * Metadados da página `/newsletter` (título e descrição bilíngues + alternates PT/IT).
 *
 * @param props `params` com o locale da rota.
 * @returns Metadados do Next.js.
 * @throws Propaga erro de tradução se a configuração de i18n falhar.
 * @example
 * // Gerado automaticamente pelo App Router para /pt/newsletter e /it/newsletter.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  const t = await getTranslations({ locale: resolvedLocale, namespace: "newsletter" });
  return {
    title: `${t("title")} — Júlia Pontes`,
    description: t("subtitle"),
    alternates: {
      languages: {
        "pt-BR": "/pt/newsletter",
        it: "/it/newsletter",
        "x-default": "/pt/newsletter",
      },
    },
  };
}

/**
 * Página pública `/newsletter` (Estúdio IA v2, Fase 5 — `juliapontes#113`): apresentação da
 * newsletter e o formulário de inscrição (`NewsletterForm`, origem `page`), com o mesmo
 * formulário também no rodapé (`SiteFooter`, origem `footer`). O envio grava `PENDING` e
 * dispara o e-mail de confirmação (double opt-in).
 *
 * @param props `params` com o locale da rota.
 * @returns Página editorial com cabeçalho, formulário e rodapé.
 * @throws Nunca lança por indisponibilidade de banco — settings caem em `null`.
 * @example
 * // GET /pt/newsletter
 */
export default async function NewsletterPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);
  const t = await getTranslations("newsletter");

  let settings: PublicSiteSettings | null = null;
  const container = createContentContainer();
  if (container.ok) {
    try {
      settings = await container.data.contentService.getPublicSettings();
    } catch {
      // Segue sem configurações de banco (fallback do rodapé).
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/newsletter" />

      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-10 px-6 py-12">
        <div className="max-w-[64ch]">
          <p className="text-meta font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 font-serif text-display font-medium text-[var(--color-primary)]">
            {t("title")}
          </h1>
          <p className="mt-3 text-body leading-6 text-[var(--color-secondary)]">{t("subtitle")}</p>
        </div>

        <section className="max-w-[560px] rounded-md border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6 sm:p-8">
          <h2 className="font-serif text-reading font-medium text-[var(--color-primary)]">
            {t("formTitle")}
          </h2>
          <p className="mt-2 text-body leading-6 text-[var(--color-secondary)]">{t("formBody")}</p>
          <div className="mt-5">
            <NewsletterForm locale={resolvedLocale} source="page" />
          </div>
        </section>
      </main>

      <SiteFooter locale={resolvedLocale} settings={settings} showNewsletter={false} />
    </div>
  );
}
