import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createContentContainer } from "@/application/content/container";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import type { BlogPostSummary, PublicSiteSettings } from "@/domain/content/types";
import { serializeJsonLd } from "@/domain/shared/json-ld";
import { Link } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const tHome = await getTranslations("home");
  const tExt = await getTranslations("homeExtended");
  const tBlog = await getTranslations("blog");

  let recentPosts: readonly BlogPostSummary[] = [];
  let settings: PublicSiteSettings | null = null;
  const containerResult = createContentContainer();
  if (containerResult.ok) {
    try {
      [recentPosts, settings] = await Promise.all([
        containerResult.data.contentService.listBlogPosts({
          locale: resolvedLocale,
          limit: 3,
        }),
        containerResult.data.contentService.getPublicSettings(),
      ]);
    } catch {
      // Mantém página pública resiliente mesmo se o banco estiver indisponível
    }
  }

  const formats = [
    { num: "01", title: tExt("format1Title"), desc: tExt("format1Desc") },
    { num: "02", title: tExt("format2Title"), desc: tExt("format2Desc") },
    { num: "03", title: tExt("format3Title"), desc: tExt("format3Desc") },
    { num: "04", title: tExt("format4Title"), desc: tExt("format4Desc") },
    { num: "05", title: tExt("format5Title"), desc: tExt("format5Desc") },
  ] as const;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: "Júlia Pontes",
    jobTitle:
      resolvedLocale === "it"
        ? "Docente di Italiano e Portoghese"
        : "Professora de Italiano e Português",
    alumniOf: {
      "@type": "CollegeOrUniversity",
      name: "Universidade de São Paulo (USP)",
    },
    worksFor: {
      "@type": "Organization",
      name: "Circolo Italiano San Paolo",
    },
  };

  return (
    <div className="flex min-h-screen flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      <SiteHeader locale={resolvedLocale} currentPath="/" />

      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-16 px-6 py-10 sm:py-14">
        {/* Abertura assimétrica editorial com fotografia LCP priorizada */}
        <section className="grid grid-cols-1 items-start gap-10 border-b border-[var(--color-hairline)] pb-14 lg:grid-cols-12">
          <div className="flex flex-col gap-5 lg:col-span-7">
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
              {tHome("eyebrow")}
            </p>
            <h1 className="font-[family-name:var(--font-serif)] text-4xl font-medium leading-[1.15] text-[var(--color-primary)]">
              {tHome("headline")}
            </h1>
            <p className="max-w-[60ch] text-base leading-7 text-[var(--color-secondary)]">
              {tHome("lead")}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/cursos"
                className="rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-5 py-3 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
              >
                {tHome("primaryCta")}
              </Link>
              <Link
                href="/contato"
                className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] px-5 py-3 text-sm font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
              >
                {tHome("secondaryCta")}
              </Link>
            </div>

            <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-[var(--color-hairline)] pt-6 sm:grid-cols-3">
              <div>
                <dt className="text-xs font-semibold text-[var(--color-secondary)]">
                  {tHome("credential1Period")}
                </dt>
                <dd className="mt-1 text-xs leading-5 text-[var(--color-primary)]">
                  {tHome("credential1Title")}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-[var(--color-secondary)]">
                  {tHome("credential2Period")}
                </dt>
                <dd className="mt-1 text-xs leading-5 text-[var(--color-primary)]">
                  {tHome("credential2Title")}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-[var(--color-brand-primary)]">
                  {tHome("credential3Period")}
                </dt>
                <dd className="mt-1 text-xs leading-5 text-[var(--color-primary)]">
                  {tHome("credential3Title")}
                </dd>
              </div>
            </dl>
          </div>

          <figure className="lg:col-span-5">
            <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-subtle)]">
              <Image
                src="/images/editorial/julia-portrait.jpg"
                alt={tExt("portraitAlt")}
                fill
                priority
                fetchPriority="high"
                sizes="(max-width: 1024px) 100vw, 480px"
                className="object-cover"
              />
            </div>
            <figcaption className="mt-3 text-xs text-[var(--color-secondary)]">
              {tExt("portraitCaption")}
            </figcaption>
          </figure>
        </section>

        {/* Índice editorial dos 5 formatos de estudo (fios 1px, sem grade monótona) */}
        <section className="grid grid-cols-1 gap-8 border-b border-[var(--color-hairline)] pb-14 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-secondary)]">
              {tExt("formatsEyebrow")}
            </p>
            <h2 className="mt-2 font-[family-name:var(--font-serif)] text-3xl font-medium leading-tight text-[var(--color-primary)]">
              {tExt("formatsTitle")}
            </h2>
            <p className="mt-4">
              <Link
                href="/sobre"
                className="text-sm font-medium text-[var(--color-brand-accent)] underline underline-offset-4 hover:text-[var(--color-brand-primary)]"
              >
                {tHome("credentialsEyebrow")} →
              </Link>
            </p>
          </div>

          <ol className="divide-y divide-[var(--color-hairline)] border-y border-[var(--color-hairline)] lg:col-span-8">
            {formats.map((item) => (
              <li
                key={item.num}
                className="grid grid-cols-1 gap-2 py-5 sm:grid-cols-12 sm:items-baseline"
              >
                <span className="text-xs font-semibold tracking-wider text-[var(--color-brand-primary)] sm:col-span-1">
                  {item.num}
                </span>
                <h3 className="font-[family-name:var(--font-serif)] text-lg font-medium text-[var(--color-primary)] sm:col-span-4">
                  {item.title}
                </h3>
                <p className="text-sm leading-6 text-[var(--color-secondary)] sm:col-span-7">
                  {item.desc}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {/* Destaque Área Gratuita com fotografia editorial */}
        <section className="grid grid-cols-1 items-center gap-8 border-b border-[var(--color-hairline)] pb-14 lg:grid-cols-12">
          <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-subtle)] lg:col-span-6">
            <Image
              src="/images/editorial/study-corner.jpg"
              alt={tExt("freeSectionTitle")}
              fill
              sizes="(max-width: 1024px) 100vw, 580px"
              className="object-cover"
            />
          </div>
          <div className="flex flex-col gap-4 lg:col-span-6">
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
              {tExt("freeSectionEyebrow")}
            </p>
            <h2 className="font-[family-name:var(--font-serif)] text-3xl font-medium leading-tight text-[var(--color-primary)]">
              {tExt("freeSectionTitle")}
            </h2>
            <p className="text-sm leading-6 text-[var(--color-secondary)]">{tHome("lead")}</p>
            <div>
              <Link
                href="/gratis"
                className="inline-flex rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] px-5 py-2.5 text-sm font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
              >
                {tExt("freeSectionCta")} →
              </Link>
            </div>
          </div>
        </section>

        {/* Artigos recentes do Blog Bilíngue */}
        {recentPosts.length > 0 ? (
          <section className="flex flex-col gap-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-accent)]">
                  {tExt("blogSectionEyebrow")}
                </p>
                <h2 className="mt-2 font-[family-name:var(--font-serif)] text-3xl font-medium text-[var(--color-primary)]">
                  {tExt("blogSectionTitle")}
                </h2>
              </div>
              <Link
                href="/blog"
                className="text-sm font-medium text-[var(--color-brand-primary)] underline underline-offset-4"
              >
                {tExt("blogSectionCta")} →
              </Link>
            </div>

            <div className="divide-y divide-[var(--color-hairline)] border-y border-[var(--color-hairline)]">
              {recentPosts.map((post) => (
                <article
                  key={post.id}
                  className="grid grid-cols-1 gap-4 py-6 md:grid-cols-12 md:items-center"
                >
                  <div className="md:col-span-9">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
                      {tBlog("readingTime", { minutes: post.readingMinutes })}
                      {post.isFallback ? ` · ${post.resolvedLocale.toUpperCase()}` : ""}
                    </p>
                    <h3 className="mt-1 font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
                      <Link
                        href={`/blog/${post.slug}`}
                        className="hover:text-[var(--color-brand-primary)]"
                      >
                        {post.title}
                      </Link>
                    </h3>
                    <p className="mt-1.5 max-w-[66ch] text-sm leading-6 text-[var(--color-secondary)]">
                      {post.excerpt}
                    </p>
                  </div>
                  <div className="md:col-span-3 md:text-right">
                    <Link
                      href={`/blog/${post.slug}`}
                      className="text-sm font-medium text-[var(--color-brand-accent)] underline underline-offset-4 hover:text-[var(--color-brand-primary)]"
                    >
                      {tBlog("readArticle")} →
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : null}
      </main>

      <SiteFooter locale={resolvedLocale} settings={settings} />
    </div>
  );
}
