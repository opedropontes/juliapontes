import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { NewsletterConfirmClient } from "@/components/editorial/NewsletterConfirmClient";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";

export const dynamic = "force-dynamic";

/**
 * Metadados da página `/newsletter/confirmar` (transacional: `noindex`, sem descrição SEO).
 *
 * @param props `params` com o locale da rota.
 * @returns Metadados do Next.js.
 * @throws Propaga erro de tradução se a configuração de i18n falhar.
 * @example
 * // Gerado automaticamente para /pt/newsletter/confirmar?token=…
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
    title: `${t("confirmTitle")} — Júlia Pontes`,
    description: t("confirmSubtitle"),
    robots: { index: false, follow: false },
  };
}

/**
 * Página pública de confirmação do double opt-in (`/newsletter/confirmar?token=…`): lê o
 * token da query string e delega ao `NewsletterConfirmClient`, que chama
 * `GET /api/newsletter/confirm` e exibe confirmado/erro/descadastro.
 *
 * @param props `params` (locale) e `searchParams` (`token` do link do e-mail).
 * @returns Página editorial com o resultado da confirmação.
 * @throws Nunca lança — token ausente/ inválido é tratado no cliente.
 * @example
 * // GET /pt/newsletter/confirmar?token=eyJlIjoi…
 */
export default async function NewsletterConfirmPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);
  const query = await searchParams;
  const token = typeof query.token === "string" ? query.token : null;
  const t = await getTranslations("newsletter");

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/newsletter" />

      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-10 px-6 py-12">
        <div className="max-w-[64ch]">
          <p className="text-meta font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
            {t("confirmEyebrow")}
          </p>
          <h1 className="mt-2 font-serif text-display font-medium text-[var(--color-primary)]">
            {t("confirmTitle")}
          </h1>
          <p className="mt-3 text-body leading-6 text-[var(--color-secondary)]">
            {t("confirmSubtitle")}
          </p>
        </div>

        <section className="max-w-[560px] rounded-md border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6 sm:p-8">
          <NewsletterConfirmClient token={token} />
        </section>
      </main>

      <SiteFooter locale={resolvedLocale} />
    </div>
  );
}
