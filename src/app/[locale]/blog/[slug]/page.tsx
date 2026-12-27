import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createContentContainer } from "@/infrastructure/bootstrap/content.container";
import { EditorialArticleBody } from "@/components/editorial/EditorialArticleBody";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import type { PublicSiteSettings } from "@/domain/content/types";
import { serializeJsonLd } from "@/domain/shared/json-ld";
import { Link } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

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

  const post = await container.data.contentService.getBlogPostBySlug(slug, resolvedLocale);
  if (!post) {
    return {};
  }

  const languages: Record<string, string> = {};
  if (post.alternateSlugs.pt) languages["pt-BR"] = `/pt/blog/${post.alternateSlugs.pt}`;
  if (post.alternateSlugs.it) languages.it = `/it/blog/${post.alternateSlugs.it}`;

  return {
    title: post.seoTitle ?? `${post.title} — Júlia Pontes`,
    description: post.seoDescription ?? post.excerpt,
    alternates: { languages },
  };
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const container = createContentContainer();
  if (!container.ok) {
    // Falha de serviço ≠ 404: o error.tsx do locale mostra erro + retry (issue #42).
    throw new Error("content-service-unavailable");
  }

  const [post, settings] = await Promise.all([
    container.data.contentService.getBlogPostBySlug(slug, resolvedLocale),
    container.data.contentService.getPublicSettings().catch((): PublicSiteSettings | null => null),
  ]);

  if (!post) {
    notFound();
  }

  const t = await getTranslations("blog");
  const otherLocale = resolvedLocale === "pt" ? "it" : "pt";
  const alternateSlug = post.alternateSlugs[otherLocale] ?? post.slug;

  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: post.title,
    description: post.excerpt,
    inLanguage: post.resolvedLocale === "it" ? "it" : "pt-BR",
    datePublished: post.publishedAt?.toISOString(),
    author: {
      "@type": "Person",
      name: "Júlia Pontes",
    },
  };

  return (
    <div className="flex min-h-screen flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(articleJsonLd) }}
      />

      <SiteHeader
        locale={resolvedLocale}
        currentPath={`/blog/${post.slug}`}
        alternateHref={`/blog/${alternateSlug}`}
      />

      <main className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col gap-8 px-6 py-12">
        <div>
          <Link
            href="/blog"
            className="inline-flex min-h-6 items-center text-meta font-medium text-[var(--color-brand-accent)] underline underline-offset-4 hover:text-[var(--color-brand-primary)]"
          >
            ← {t("backToBlog")}
          </Link>
        </div>

        <header className="max-w-[72ch]">
          <p className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--color-brand-primary)]">
            {t("readingTime", { minutes: post.readingMinutes })}
          </p>
          <h1 className="mt-2 font-serif text-display font-medium leading-[1.15] text-[var(--color-primary)]">
            {post.title}
          </h1>
          <p className="mt-3 text-reading leading-7 text-[var(--color-secondary)]">{post.excerpt}</p>
        </header>

        {post.isFallback ? (
          <div className="max-w-[72ch]">
            <EditorialCallout tone="warning" title={t("fallbackNoticeTitle")}>
              {t("fallbackNoticeBody")}
            </EditorialCallout>
          </div>
        ) : null}

        {post.coverImagePath ? (
          <div className="relative aspect-[16/9] max-h-[440px] w-full max-w-[820px] overflow-hidden rounded-md border border-[var(--color-hairline)] bg-[var(--color-subtle)]">
            <Image
              src={post.coverImagePath}
              alt={post.title}
              fill
              priority
              fetchPriority="high"
              unoptimized={post.coverImagePath.startsWith("/api/media/")}
              sizes="(max-width: 900px) 100vw, 820px"
              className="object-cover"
            />
          </div>
        ) : null}

        <EditorialArticleBody
          blocks={post.content}
          richContent={post.richContent}
          richTableCaption={t("tableCaption")}
        />
      </main>

      <SiteFooter locale={resolvedLocale} settings={settings} />
    </div>
  );
}
