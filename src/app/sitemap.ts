import type { MetadataRoute } from "next";
import { createCatalogBillingContainer } from "@/infrastructure/bootstrap/billing.container";
import { createContentContainer } from "@/infrastructure/bootstrap/content.container";
import { parseEnv } from "@/application/env";

export const dynamic = "force-dynamic";

const STATIC_PATHS = [
  "",
  "/sobre",
  "/cursos",
  "/blog",
  "/gratis",
  "/contato",
  "/privacidade",
  "/cookies",
  "/termos",
] as const;

/**
 * Sitemap XML multilíngue (`PT-BR` e `IT`) com links `hreflang` alternativos (ADR-0006).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const envResult = parseEnv(process.env);
  const baseUrl = (envResult.ok ? envResult.data.APP_URL : "http://localhost:3000").replace(
    /\/+$/u,
    "",
  );
  const now = new Date();

  const entries: MetadataRoute.Sitemap = STATIC_PATHS.flatMap((path) => {
    const ptUrl = `${baseUrl}/pt${path}`;
    const itUrl = `${baseUrl}/it${path}`;
    const languages = { "pt-BR": ptUrl, it: itUrl };

    return [
      {
        url: ptUrl,
        lastModified: now,
        changeFrequency: path === "" || path === "/blog" ? "weekly" : "monthly",
        priority: path === "" ? 1.0 : 0.8,
        alternates: { languages },
      },
      {
        url: itUrl,
        lastModified: now,
        changeFrequency: path === "" || path === "/blog" ? "weekly" : "monthly",
        priority: path === "" ? 0.9 : 0.75,
        alternates: { languages },
      },
    ];
  });

  const containerResult = createContentContainer();
  if (containerResult.ok) {
    try {
      const posts = await containerResult.data.contentService.listSitemapPosts();
      for (const post of posts) {
        const ptSlug = post.slugsByLocale.pt;
        const itSlug = post.slugsByLocale.it;
        const languages: Record<string, string> = {};
        if (ptSlug) languages["pt-BR"] = `${baseUrl}/pt/blog/${ptSlug}`;
        if (itSlug) languages.it = `${baseUrl}/it/blog/${itSlug}`;

        if (ptSlug) {
          entries.push({
            url: `${baseUrl}/pt/blog/${ptSlug}`,
            lastModified: post.updatedAt,
            changeFrequency: "monthly",
            priority: 0.7,
            alternates: { languages },
          });
        }
        if (itSlug) {
          entries.push({
            url: `${baseUrl}/it/blog/${itSlug}`,
            lastModified: post.updatedAt,
            changeFrequency: "monthly",
            priority: 0.7,
            alternates: { languages },
          });
        }
      }
    } catch {
      // Durante builds sem banco disponível, retorna apenas as rotas institucionais
    }

    // Páginas institucionais publicadas no Estúdio (ADR-0011 — item 2 do PO): slug único
    // compartilhado entre PT e IT. As rotas legadas /sobre, /privacidade e /termos já estão
    // em STATIC_PATHS, então só entram slugs novos/fora dessa lista.
    try {
      const legacySlugs = new Set(["sobre", "privacidade", "termos"]);
      const slugs = await containerResult.data.contentService.listPublishedInstitutionalPageSlugs();
      for (const slug of slugs) {
        if (legacySlugs.has(slug)) continue;
        const ptUrl = `${baseUrl}/pt/paginas/${slug}`;
        const itUrl = `${baseUrl}/it/paginas/${slug}`;
        const languages = { "pt-BR": ptUrl, it: itUrl };
        entries.push(
          {
            url: ptUrl,
            lastModified: now,
            changeFrequency: "monthly",
            priority: 0.6,
            alternates: { languages },
          },
          {
            url: itUrl,
            lastModified: now,
            changeFrequency: "monthly",
            priority: 0.55,
            alternates: { languages },
          },
        );
      }
    } catch {
      // Mantém sitemap funcional se a leitura das páginas institucionais falhar
    }
  }

  const billingResult = createCatalogBillingContainer();
  if (billingResult.ok) {
    try {
      const [ptProducts, itProducts] = await Promise.all([
        billingResult.data.catalogBillingService.listCatalogProducts({ locale: "pt" }),
        billingResult.data.catalogBillingService.listCatalogProducts({ locale: "it" }),
      ]);
      const itById = new Map(itProducts.map((p) => [p.id, p]));

      for (const ptProd of ptProducts) {
        const itProd = itById.get(ptProd.id);
        const ptUrl = `${baseUrl}/pt/cursos/${ptProd.slug}`;
        const itUrl = itProd ? `${baseUrl}/it/cursos/${itProd.slug}` : undefined;
        const languages: Record<string, string> = { "pt-BR": ptUrl };
        if (itUrl) languages.it = itUrl;

        entries.push({
          url: ptUrl,
          lastModified: now,
          changeFrequency: "weekly",
          priority: 0.85,
          alternates: { languages },
        });
        if (itUrl) {
          entries.push({
            url: itUrl,
            lastModified: now,
            changeFrequency: "weekly",
            priority: 0.8,
            alternates: { languages },
          });
        }
      }
    } catch {
      // Mantém sitemap funcional durante builds sem banco disponível
    }
  }

  return entries;
}
