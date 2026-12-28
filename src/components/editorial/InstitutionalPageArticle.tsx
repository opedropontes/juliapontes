import { getTranslations } from "next-intl/server";
import { EditorialArticleBody } from "@/components/editorial/EditorialArticleBody";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import type { InstitutionalPageView, PublicSiteSettings } from "@/domain/content/types";
import type { SupportedLocale } from "@/domain/identity/types";

export interface InstitutionalPageArticleProps {
  readonly locale: SupportedLocale;
  readonly page: InstitutionalPageView;
  readonly settings?: PublicSiteSettings | null;
  /** Caminho atual para o seletor de idioma (padrão: `/paginas/<slug>`). */
  readonly currentPath?: string;
}

/**
 * Artigo editorial de uma página institucional (ADR-0011): cabeçalho comunitário, título,
 * resumo, corpo rico seguro (`RichContentRenderer` — zero HTML cru) e rodapé.
 *
 * @param props Locale, página resolvida, configurações públicas opcionais e caminho atual.
 * @returns Shell completo (header + main + footer) da página institucional.
 * @throws Propaga erro de tradução do next-intl se o dicionário estiver indisponível.
 * @example
 * // Em `[locale]/paginas/[slug]/page.tsx`:
 * return <InstitutionalPageArticle locale={resolvedLocale} page={page} settings={settings} />;
 */
export async function InstitutionalPageArticle({
  locale,
  page,
  settings,
  currentPath,
}: InstitutionalPageArticleProps) {
  const t = await getTranslations("blog");

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={locale} currentPath={currentPath ?? `/paginas/${page.slug}`} />

      <main className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col gap-8 px-6 py-12">
        <header className="max-w-[72ch]">
          <h1 className="font-serif text-display font-medium leading-[1.15] text-[var(--color-primary)]">
            {page.title}
          </h1>
          <p className="mt-3 text-reading leading-7 text-[var(--color-secondary)]">
            {page.summary}
          </p>
        </header>

        <EditorialArticleBody
          blocks={[]}
          richContent={page.richContent}
          richTableCaption={t("tableCaption")}
        />
      </main>

      <SiteFooter locale={locale} settings={settings} />
    </div>
  );
}
