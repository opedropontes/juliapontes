import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { InstitutionalPageArticle } from "@/components/editorial/InstitutionalPageArticle";
import { buildInstitutionalPageMetadata } from "@/components/editorial/institutional-page-meta";
import type { PublicSiteSettings } from "@/domain/content/types";
import { createContentContainer } from "@/infrastructure/bootstrap/content.container";

export const dynamic = "force-dynamic";

/**
 * `generateMetadata` da rota pública `/paginas/[slug]` (ADR-0011): título/descrição de SEO
 * com fallback para título/resumo e alternates PT-BR/IT (slug único compartilhado).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  const container = createContentContainer();
  if (!container.ok) {
    return {};
  }

  const page = await container.data.contentService.getPublishedInstitutionalPage(
    resolvedLocale,
    slug,
  );
  if (!page) {
    return {};
  }

  return buildInstitutionalPageMetadata(page, {
    pt: `/pt/paginas/${page.slug}`,
    it: `/it/paginas/${page.slug}`,
  });
}

/**
 * Rota pública `/paginas/[slug]` (item 2 do PO — ADR-0011): renderiza páginas institucionais
 * `PUBLISHED` e não excluídas; rascunho, arquivada, excluída ou inexistente responde 404.
 *
 * @example
 * // GET /pt/paginas/imprensa → 200 com título, resumo e conteúdo rico; DRAFT → 404.
 */
export default async function InstitutionalPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const container = createContentContainer();
  if (!container.ok) {
    // Falha de serviço ≠ 404: o error.tsx do locale mostra erro + retry.
    throw new Error("content-service-unavailable");
  }

  const [page, settings] = await Promise.all([
    container.data.contentService.getPublishedInstitutionalPage(resolvedLocale, slug),
    container.data.contentService.getPublicSettings().catch((): PublicSiteSettings | null => null),
  ]);

  if (!page) {
    notFound();
  }

  return <InstitutionalPageArticle locale={resolvedLocale} page={page} settings={settings} />;
}
