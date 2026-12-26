import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createContentContainer } from "@/application/content/container";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { VideoPlayerFrame } from "@/components/editorial/VideoPlayerFrame";
import type {
  FreeResourceItem,
  FreeResourceType,
  PublicSiteSettings,
} from "@/domain/content/types";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";
import { Link } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

function parseResourceType(raw: string | undefined): FreeResourceType | undefined {
  if (
    raw === "VIDEO_LESSON" ||
    raw === "PDF_GUIDE" ||
    raw === "AUDIO" ||
    raw === "EXERCISE_SHEET"
  ) {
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
  const t = await getTranslations({ locale: resolvedLocale, namespace: "freeArea" });

  return {
    title: `${t("title")} — Júlia Pontes`,
    description: t("subtitle"),
    alternates: {
      languages: {
        "pt-BR": "/pt/gratis",
        it: "/it/gratis",
        "x-default": "/pt/gratis",
      },
    },
  };
}

export default async function FreeAreaPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tipo?: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const query = await searchParams;
  const resourceType = parseResourceType(query.tipo);
  const t = await getTranslations("freeArea");

  const { actor } = await getServerSessionActor();
  let resources: readonly FreeResourceItem[] = [];
  let settings: PublicSiteSettings | null = null;

  const container = createContentContainer();
  if (container.ok) {
    try {
      [resources, settings] = await Promise.all([
        container.data.contentService.listFreeResources({
          locale: resolvedLocale,
          resourceType,
        }),
        container.data.contentService.getPublicSettings(),
      ]);
    } catch {
      // fallback vazio
    }
  }

  const typeLabel = (type: FreeResourceType): string => {
    switch (type) {
      case "VIDEO_LESSON":
        return t("typeVideo");
      case "PDF_GUIDE":
        return t("typePdf");
      case "AUDIO":
        return t("typeAudio");
      case "EXERCISE_SHEET":
        return t("typeExercise");
    }
  };

  const filters: ReadonlyArray<{ readonly key: FreeResourceType | undefined; readonly label: string }> = [
    { key: undefined, label: t("filterAll") },
    { key: "VIDEO_LESSON", label: t("typeVideo") },
    { key: "PDF_GUIDE", label: t("typePdf") },
    { key: "EXERCISE_SHEET", label: t("typeExercise") },
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/gratis" />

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
            const active = resourceType === item.key;
            const href = item.key ? `/gratis?tipo=${item.key}` : "/gratis";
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

        {resources.length === 0 ? (
          <p className="text-sm text-[var(--color-secondary)]">{t("empty")}</p>
        ) : (
          <div className="divide-y divide-[var(--color-hairline)]">
            {resources.map((item) => {
              const requiresSignIn = item.accessGate === "FREE_ACCOUNT" && !actor;

              return (
                <article
                  key={item.id}
                  className="grid grid-cols-1 gap-8 py-10 lg:grid-cols-12 lg:items-start"
                >
                  <div className="lg:col-span-6">
                    {item.resourceType === "VIDEO_LESSON" && item.videoExternalId ? (
                      <VideoPlayerFrame
                        videoExternalId={item.videoExternalId}
                        title={item.title}
                        coverImagePath={item.coverImagePath ?? "/images/editorial/study-corner.jpg"}
                        durationLabel={item.durationLabel}
                      />
                    ) : (
                      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-subtle)]">
                        <Image
                          src={item.coverImagePath ?? "/images/editorial/florence-blog.jpg"}
                          alt={item.title}
                          fill
                          sizes="(max-width: 1024px) 100vw, 560px"
                          className="object-cover"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-3 lg:col-span-6">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-full bg-[var(--color-subtle)] px-3 py-0.5 font-semibold text-[var(--color-primary)]">
                        {typeLabel(item.resourceType)}
                      </span>
                      <span className="rounded-full border border-[var(--color-hairline)] px-3 py-0.5 font-medium text-[var(--color-secondary)]">
                        {item.levelLabel}
                      </span>
                      <span
                        className={
                          item.accessGate === "PUBLIC"
                            ? "rounded-full bg-[var(--color-success-bg)] px-3 py-0.5 font-semibold text-[var(--color-success-text)]"
                            : "rounded-full bg-[var(--color-info-bg)] px-3 py-0.5 font-semibold text-[var(--color-brand-accent)]"
                        }
                      >
                        {item.accessGate === "PUBLIC" ? t("gatePublic") : t("gateAccount")}
                      </span>
                    </div>

                    <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium leading-snug text-[var(--color-primary)]">
                      {item.title}
                    </h2>
                    <p className="text-sm leading-6 text-[var(--color-secondary)]">{item.summary}</p>

                    {item.hasDownloadableFile ? (
                      <div className="mt-2 flex flex-wrap items-center gap-4">
                        {requiresSignIn ? (
                          <Link
                            href="/cadastro"
                            className="inline-flex rounded-[var(--radius-sm)] border border-[var(--color-brand-primary)] bg-[var(--color-surface)] px-4 py-2.5 text-sm font-medium text-[var(--color-brand-primary)] hover:bg-[var(--color-subtle)]"
                          >
                            {t("accountGateCta")}
                          </Link>
                        ) : (
                          <a
                            href={`/api/free-resources/${item.id}/download?locale=${resolvedLocale}`}
                            className="inline-flex rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
                          >
                            {t("downloadCta")}
                          </a>
                        )}

                        {item.durationLabel ? (
                          <span className="text-xs text-[var(--color-secondary)]">
                            {item.durationLabel}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <SiteFooter locale={resolvedLocale} settings={settings} />
    </div>
  );
}
