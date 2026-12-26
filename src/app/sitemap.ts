import type { MetadataRoute } from "next";
import { createContentContainer } from "@/application/content/container";
import { parseEnv } from "@/application/env";

export const dynamic = "force-dynamic";

const STATIC_PATHS = [
  "",
  "/sobre",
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
  }

  return entries;
}
