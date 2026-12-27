import type { Metadata } from "next";
import { IBM_Plex_Sans, Source_Serif_4 } from "next/font/google";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { ThemeInitScript } from "@/components/ui/ThemeInitScript";
import "./globals.css";

const sourceSerif4 = Source_Serif_4({
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-source-serif-4",
});

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-ibm-plex-sans",
});

const SECONDARY_LINK_CLASS =
  "rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-2.5 text-sm font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]";

export const metadata: Metadata = {
  title: "404 — Júlia Pontes",
  robots: { index: false, follow: false },
};

/**
 * 404 global para URLs que não casam com nenhuma rota (issue #42) — substitui o
 * 404 padrão do Next.js em inglês por copy editorial em PT-BR/IT.
 *
 * Necessário porque a raiz do app é o segmento dinâmico `app/[locale]/layout.tsx`:
 * o `not-found.tsx` de `[locale]` cobre `notFound()` das páginas, mas rotas
 * inexistentes (`/pt/rota-que-nao-existe`) são tratadas por este arquivo.
 * O locale vem do header `X-NEXT-INTL-LOCALE` definido pelo middleware next-intl
 * (fallback `pt`). Renderiza documento próprio (`html`/`body`) + `globals.css`.
 *
 * @returns Documento HTML completo com o 404 editorial e atalhos de navegação.
 * @throws Nunca lança em fluxo normal (o nonce da CSP é opcional).
 *
 * @example
 * // GET /it/rota-inexistente → 404 com "Pagina non trovata" e links /it/*
 */
export default async function GlobalNotFound() {
  const requestHeaders = await headers();
  const locale = requestHeaders.get("X-NEXT-INTL-LOCALE") === "it" ? "it" : "pt";
  const otherLocale = locale === "it" ? "pt" : "it";
  const nonce = requestHeaders.get("x-nonce") ?? undefined;
  const t = await getTranslations({ locale, namespace: "notFound" });
  const base = `/${locale}`;

  return (
    <html
      lang={locale === "it" ? "it" : "pt-BR"}
      className={`${sourceSerif4.variable} ${ibmPlexSans.variable}`}
      suppressHydrationWarning
    >
      <head>
        <meta name="color-scheme" content="light dark" />
        <ThemeInitScript nonce={nonce} />
      </head>
      <body className="min-h-screen antialiased">
        <div className="flex min-h-screen flex-col">
          <header className="border-b border-[var(--color-hairline)] bg-[var(--color-canvas)]">
            <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-6 py-4">
              <a href={base} className="group focus-visible:rounded-[var(--radius-sm)]">
                <p className="font-[family-name:var(--font-serif)] text-lg font-semibold leading-6 text-[var(--color-primary)] group-hover:text-[var(--color-brand-primary)]">
                  Júlia Pontes
                </p>
              </a>
              <a
                href={`/${otherLocale}`}
                hrefLang={otherLocale === "it" ? "it" : "pt-BR"}
                className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] px-3 py-1.5 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
              >
                {locale === "it" ? "IT / PT" : "PT / IT"}
              </a>
            </div>
          </header>

          <main className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col justify-center gap-8 px-6 py-16">
            <div className="max-w-[64ch]">
              <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
                {t("eyebrow")}
              </p>
              <h1 className="mt-3 font-[family-name:var(--font-serif)] text-5xl font-medium leading-tight text-[var(--color-primary)]">
                {t("title")}
              </h1>
              <p className="mt-4 text-base leading-7 text-[var(--color-secondary)]">
                {t("body")}
              </p>
            </div>

            <nav aria-label={t("eyebrow")} className="flex flex-wrap gap-3">
              <a
                href={base}
                className="rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
              >
                {t("homeCta")}
              </a>
              <a href={`${base}/blog`} className={SECONDARY_LINK_CLASS}>
                {t("blogCta")}
              </a>
              <a href={`${base}/cursos`} className={SECONDARY_LINK_CLASS}>
                {t("catalogCta")}
              </a>
              <a href={`${base}/contato`} className={SECONDARY_LINK_CLASS}>
                {t("contactCta")}
              </a>
            </nav>
          </main>
        </div>
      </body>
    </html>
  );
}
