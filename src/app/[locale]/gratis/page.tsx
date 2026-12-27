import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createContentContainer } from "@/application/content/container";
import { parseEnv } from "@/application/env";
import { ExternalAudioEmbedFrame } from "@/components/editorial/ExternalAudioEmbedFrame";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { VideoPlayerFrame } from "@/components/editorial/VideoPlayerFrame";
import type { PublicSiteSettings } from "@/domain/content/types";
import type { CefrLevel } from "@/domain/taxonomy/types";
import {
  listUnifiedFreeAreaItems,
  type FreeCatalogKind,
  type UnifiedFreeAreaItem,
} from "@/infrastructure/content/free-area-aggregator";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";
import { Link } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

function parseKind(raw: string | undefined): FreeCatalogKind {
  if (raw === "MATERIAL" || raw === "ARTICLE" || raw === "COURSE" || raw === "EXERCISE") {
    return raw;
  }
  return "ALL";
}

function parseCefr(raw: string | undefined): CefrLevel | undefined {
  if (raw === "A1" || raw === "A2" || raw === "B1" || raw === "B2" || raw === "C1" || raw === "C2") {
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
  searchParams: Promise<{ tipo?: string; disciplina?: string; nivel?: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  const isIt = resolvedLocale === "it";
  setRequestLocale(resolvedLocale);

  const query = await searchParams;
  const kind = parseKind(query.tipo);
  const cefrLevel = parseCefr(query.nivel);
  const disciplineId = query.disciplina || undefined;
  const t = await getTranslations("freeArea");

  const { actor } = await getServerSessionActor();
  let items: readonly UnifiedFreeAreaItem[] = [];
  let disciplines: readonly { readonly id: string; readonly name: string }[] = [];
  let settings: PublicSiteSettings | null = null;

  const envRes = parseEnv(process.env);
  const container = createContentContainer();
  if (container.ok) {
    settings = await container.data.contentService.getPublicSettings().catch(() => null);
  }
  if (envRes.ok && envRes.data.DATABASE_URL) {
    try {
      const aggregated = await listUnifiedFreeAreaItems(envRes.data.DATABASE_URL, resolvedLocale, {
        kind,
        disciplineId,
        cefrLevel,
      });
      items = aggregated.items;
      disciplines = aggregated.disciplines;
    } catch {
      // fallback vazio
    }
  }

  const kindLabel = (k: UnifiedFreeAreaItem["kind"]): string => {
    switch (k) {
      case "ARTICLE":
        return isIt ? "Articolo" : "Artigo";
      case "COURSE":
        return isIt ? "Corso" : "Curso";
      case "EXERCISE":
        return isIt ? "Esercizi e Quiz" : "Exercícios e Quiz";
      default:
        return isIt ? "Materiale" : "Material";
    }
  };

  const kindFilters: ReadonlyArray<{ readonly key: FreeCatalogKind; readonly label: string }> = [
    { key: "ALL", label: t("filterAll") },
    { key: "MATERIAL", label: isIt ? "Materiali" : "Materiais" },
    { key: "ARTICLE", label: isIt ? "Articoli" : "Artigos" },
    { key: "COURSE", label: isIt ? "Corsi" : "Cursos" },
    { key: "EXERCISE", label: isIt ? "Esercizi e Quiz" : "Exercícios e Quizzes" },
  ];

  const makeHref = (next: { tipo?: string; disciplina?: string; nivel?: string }) => {
    const sp = new URLSearchParams();
    const k = next.tipo ?? kind;
    const d = next.disciplina ?? disciplineId;
    const n = next.nivel ?? cefrLevel;
    if (k && k !== "ALL") sp.set("tipo", k);
    if (d) sp.set("disciplina", d);
    if (n) sp.set("nivel", n);
    const qs = sp.toString();
    return qs ? `/gratis?${qs}` : "/gratis";
  };

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/gratis" />

      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-8 px-6 py-12">
        <header className="max-w-[68ch]">
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-serif)] text-4xl font-medium text-[var(--color-primary)]">
            {t("title")}
          </h1>
          <p className="mt-3 text-sm leading-6 text-[var(--color-secondary)]">{t("subtitle")}</p>
        </header>

        {/* Filtros unificados: Tipo + Disciplina + Nível CEFR */}
        <div className="flex flex-col gap-3 border-b border-[var(--color-hairline)] pb-6">
          <div className="flex flex-wrap gap-2">
            {kindFilters.map((f) => {
              const active = kind === f.key;
              return (
                <Link
                  key={f.key}
                  href={makeHref({ tipo: f.key })}
                  className={
                    active
                      ? "rounded-full bg-[var(--color-brand-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--color-onbrand)]"
                      : "rounded-full border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-1.5 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
                  }
                >
                  {f.label}
                </Link>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Link
              href={makeHref({ disciplina: "" })}
              className={!disciplineId ? "font-semibold text-[var(--color-brand-primary)] underline underline-offset-4" : "text-[var(--color-secondary)] hover:text-[var(--color-primary)]"}
            >
              {isIt ? "Tutte le discipline" : "Todas as disciplinas"}
            </Link>
            {disciplines.map((d) => (
              <Link
                key={d.id}
                href={makeHref({ disciplina: d.id })}
                className={disciplineId === d.id ? "font-semibold text-[var(--color-brand-primary)] underline underline-offset-4" : "text-[var(--color-secondary)] hover:text-[var(--color-primary)]"}
              >
                {d.name}
              </Link>
            ))}
            <span className="mx-2 text-[var(--color-hairline)]">|</span>
            {(["A1", "A2", "B1", "B2", "C1", "C2"] as const).map((lvl) => (
              <Link
                key={lvl}
                href={makeHref({ nivel: cefrLevel === lvl ? "" : lvl })}
                className={
                  cefrLevel === lvl
                    ? "rounded-full bg-[var(--color-subtle)] px-2.5 py-0.5 font-semibold text-[var(--color-primary)]"
                    : "rounded-full border border-[var(--color-hairline)] px-2.5 py-0.5 text-[var(--color-secondary)] hover:text-[var(--color-primary)]"
                }
              >
                {lvl}
              </Link>
            ))}
          </div>
        </div>

        {items.length === 0 ? (
          <p className="text-sm text-[var(--color-secondary)]">{t("empty")}</p>
        ) : (
          <div className="divide-y divide-[var(--color-hairline)]">
            {items.map((item) => {
              const requiresSignIn = item.accessGate === "FREE_ACCOUNT" && !actor;

              return (
                <article
                  key={`${item.kind}-${item.id}`}
                  className="grid grid-cols-1 gap-8 py-9 lg:grid-cols-12 lg:items-start"
                >
                  <div className="lg:col-span-5">
                    {item.resourceType === "VIDEO_LESSON" && item.videoExternalId ? (
                      <VideoPlayerFrame
                        videoExternalId={item.videoExternalId}
                        title={item.title}
                        coverImagePath={item.coverImagePath ?? "/images/editorial/study-corner.jpg"}
                        durationLabel={item.durationLabel}
                      />
                    ) : item.resourceType === "AUDIO" && item.externalUrl ? (
                      <ExternalAudioEmbedFrame
                        externalUrl={item.externalUrl}
                        title={item.title}
                        durationLabel={item.durationLabel}
                      />
                    ) : item.resourceType === "AUDIO" && item.mediaAssetId ? (
                      <div className="flex min-h-[166px] flex-col items-center justify-center gap-3 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-subtle)] p-5">
                        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-brand-accent)]">
                          {isIt ? "Audio di studio" : "Áudio de estudo"}
                        </p>
                        <audio controls preload="metadata" src={`/api/media/${item.mediaAssetId}`} className="w-full" />
                      </div>
                    ) : (
                      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-subtle)]">
                        <Image
                          src={item.coverImagePath ?? "/images/editorial/florence-blog.jpg"}
                          alt={item.title}
                          fill
                          unoptimized={(item.coverImagePath ?? "").startsWith("/api/media/")}
                          sizes="(max-width: 1024px) 100vw, 480px"
                          className="object-cover"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-3 lg:col-span-7">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-full bg-[var(--color-subtle)] px-3 py-0.5 font-semibold text-[var(--color-primary)]">
                        {kindLabel(item.kind)}
                      </span>
                      <span className="rounded-full border border-[var(--color-hairline)] px-3 py-0.5 font-medium text-[var(--color-secondary)]">
                        {item.disciplineLabel}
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

                    <div className="mt-2 flex flex-wrap items-center gap-4">
                      {requiresSignIn ? (
                        <Link
                          href="/cadastro"
                          className="inline-flex rounded-[var(--radius-sm)] border border-[var(--color-brand-primary)] bg-[var(--color-surface)] px-4 py-2.5 text-sm font-medium text-[var(--color-brand-primary)] hover:bg-[var(--color-subtle)]"
                        >
                          {t("accountGateCta")}
                        </Link>
                      ) : item.downloadUrl ? (
                        <a
                          href={item.downloadUrl}
                          className="inline-flex rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
                        >
                          {t("downloadCta")}
                        </a>
                      ) : item.resourceType === "EXTERNAL_LINK" && item.externalUrl ? (
                        <a
                          href={item.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
                        >
                          {isIt ? "Apri link esterno ↗" : "Abrir link externo ↗"}
                        </a>
                      ) : item.kind === "ARTICLE" || item.kind === "COURSE" || item.kind === "EXERCISE" ? (
                        <Link
                          href={item.href}
                          className="inline-flex rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
                        >
                          {item.kind === "EXERCISE"
                            ? isIt
                              ? "Inizia esercizio"
                              : "Praticar agora"
                            : isIt
                              ? "Apri contenuto"
                              : "Acessar conteúdo"}
                        </Link>
                      ) : null}

                      {item.durationLabel ? (
                        <span className="text-xs text-[var(--color-secondary)]">
                          {item.durationLabel}
                        </span>
                      ) : null}
                    </div>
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
