import { getLocale, getTranslations } from "next-intl/server";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { Link } from "@/i18n/navigation";

const SECONDARY_LINK_CLASS =
  "rounded-sm border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-2.5 text-body font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]";

/**
 * Página 404 editorial bilíngue (PT-BR/IT) para `notFound()` lançado nas rotas de
 * `[locale]` (issue #42) — substitui o 404 padrão do Next.js em inglês.
 *
 * @returns Layout editorial com cabeçalho/rodapé do site e caminhos de recuperação.
 * @throws Nunca lança em fluxo normal; o locale é resolvido do request
 * (`setRequestLocale` do layout ou header do middleware next-intl), com fallback `pt`.
 *
 * @example
 * // /it/blog/artigo-que-nao-existe → notFound() → esta UI em italiano
 */
export default async function LocaleNotFound() {
  const locale = await getLocale();
  const resolvedLocale = locale === "it" ? "it" : "pt";
  const t = await getTranslations({ locale: resolvedLocale, namespace: "notFound" });

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/" />

      <main className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col justify-center gap-8 px-6 py-16">
        <div className="max-w-[64ch]">
          <p className="text-meta font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
            {t("eyebrow")}
          </p>
          <h1 className="mt-3 font-serif text-display font-medium leading-tight text-[var(--color-primary)]">
            {t("title")}
          </h1>
          <p className="mt-4 text-reading leading-7 text-[var(--color-secondary)]">{t("body")}</p>
        </div>

        <nav aria-label={t("eyebrow")} className="flex flex-wrap gap-3">
          <Link
            href="/"
            className="rounded-sm bg-[var(--color-brand-primary)] px-4 py-2.5 text-body font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
          >
            {t("homeCta")}
          </Link>
          <Link href="/blog" className={SECONDARY_LINK_CLASS}>
            {t("blogCta")}
          </Link>
          <Link href="/cursos" className={SECONDARY_LINK_CLASS}>
            {t("catalogCta")}
          </Link>
          <Link href="/contato" className={SECONDARY_LINK_CLASS}>
            {t("contactCta")}
          </Link>
        </nav>
      </main>

      <SiteFooter locale={resolvedLocale} />
    </div>
  );
}
