import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createContentContainer } from "@/application/content/container";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import type {
  BlogPostSummary,
  ContentDiscipline,
  PublicSiteSettings,
} from "@/domain/content/types";
import { Link } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

function parseDiscipline(raw: string | undefined): ContentDiscipline | undefined {
  if (raw === "ITALIAN" || raw === "PORTUGUESE" || raw === "CULTURE") {
    return raw;
  }
  return undefined;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  const t = await getTranslations({ locale: resolvedLocale, namespace: "blog" });

  return {
    title: `${t("title")} — Júlia Pontes`,
    description: t("subtitle"),
    alternates: {
      languages: {
        "pt-BR": "/pt/blog",
        it: "/it/blog",
        "x-default": "/pt/blog",
      },
    },
  };
}

export default async function BlogIndexPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ disciplina?: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const query = await searchParams;
  const discipline = parseDiscipline(query.disciplina);
  const t = await getTranslations("blog");

  let posts: readonly BlogPostSummary[] = [];
  let settings: PublicSiteSettings | null = null;
  let loadFailed = false;
  const container = createContentContainer();
  if (!container.ok) {
    loadFailed = true;
  } else {
    try {
      [posts, settings] = await Promise.all([
        container.data.contentService.listBlogPosts({
          locale: resolvedLocale,
          discipline,
        }),
        container.data.contentService
          .getPublicSettings()
          .catch((): PublicSiteSettings | null => null),
      ]);
    } catch {
      // Falha de dados ≠ lista vazia: a UI mostra erro com retry (issue #42).
      loadFailed = true;
    }
  }

  const filters: ReadonlyArray<{ readonly key: ContentDiscipline | undefined; readonly label: string }> = [
    { key: undefined, label: t("filterAll") },
    { key: "ITALIAN", label: t("filterItalian") },
    { key: "PORTUGUESE", label: t("filterPortuguese") },
    { key: "CULTURE", label: t("filterCulture") },
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/blog" />

      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-10 px-6 py-12">
        <header className="max-w-[66ch]">
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-serif)] text-4xl font-medium text-[var(--color-primary)]">
            {t("title")}
          </h1>
          <p className="mt-3 text-sm leading-6 text-[var(--color-secondary)]">{t("subtitle")}</p>
        </header>

        <div className="flex flex-wrap gap-2 border-b border-[var(--color-hairline)] pb-6">
          {filters.map((item) => {
            const active = discipline === item.key;
            const href = item.key ? `/blog?disciplina=${item.key}` : "/blog";
            return (
              <Link
                key={item.label}
                href={href}
                className={
                  active
                    ? "rounded-full bg-[var(--color-brand-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--color-onbrand)]"
                    : "rounded-full border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-1.5 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
                }
              >
                {item.label}
              </Link>
            );
          })}
        </div>

        {loadFailed ? (
          <ErrorRetryCallout />
        ) : posts.length === 0 ? (
          <p className="text-sm text-[var(--color-secondary)]">{t("empty")}</p>
        ) : (
          <div className="divide-y divide-[var(--color-hairline)]">
            {posts.map((post) => (
              <article
                key={post.id}
                className="grid grid-cols-1 gap-6 py-8 md:grid-cols-12 md:items-center"
              >
                {post.coverImagePath ? (
                  <Link
                    href={`/blog/${post.slug}`}
                    className="group relative block aspect-[16/10] w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-subtle)] md:col-span-4"
                  >
                    <Image
                      src={post.coverImagePath}
                      alt={post.title}
                      fill
                      unoptimized={post.coverImagePath.startsWith("/api/media/")}
                      sizes="(max-width: 768px) 100vw, 380px"
                      className="object-cover transition-transform duration-200 ease-out group-hover:scale-[1.02] motion-reduce:transform-none"
                    />
                  </Link>
                ) : null}

                <div className={post.coverImagePath ? "md:col-span-8" : "md:col-span-12"}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
                    {t("readingTime", { minutes: post.readingMinutes })}
                    {post.isFallback ? ` · ${post.resolvedLocale.toUpperCase()}` : ""}
                  </p>
                  <h2 className="mt-2 font-[family-name:var(--font-serif)] text-2xl font-medium leading-snug text-[var(--color-primary)]">
                    <Link
                      href={`/blog/${post.slug}`}
                      className="hover:text-[var(--color-brand-primary)]"
                    >
                      {post.title}
                    </Link>
                  </h2>
                  <p className="mt-2 max-w-[66ch] text-sm leading-6 text-[var(--color-secondary)]">
                    {post.excerpt}
                  </p>
                  <p className="mt-4">
                    <Link
                      href={`/blog/${post.slug}`}
                      className="text-sm font-medium text-[var(--color-brand-accent)] underline underline-offset-4 hover:text-[var(--color-brand-primary)]"
                    >
                      {t("readArticle")} →
                    </Link>
                  </p>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      <SiteFooter locale={resolvedLocale} settings={settings} />
    </div>
  );
}
