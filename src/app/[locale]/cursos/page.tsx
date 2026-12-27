import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createCatalogBillingContainer } from "@/application/billing/container";
import { createContentContainer } from "@/application/content/container";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { computeMaxInstallmentsForPrice, formatBrlCents } from "@/domain/billing/pricing";
import type {
  CatalogProductSummary,
  ProductDiscipline,
  ProductType,
} from "@/domain/catalog/types";
import type { PublicSiteSettings } from "@/domain/content/types";
import { formatCourseCefrLevelsLabel } from "@/domain/shared/soft-delete";
import { Link } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

function parseProductType(raw: string | undefined): ProductType | undefined {
  switch (raw) {
    case "RECORDED_COURSE":
    case "DIGITAL_MATERIAL":
    case "LIVE_COHORT":
    case "SUBSCRIPTION_PLAN":
    case "PRIVATE_LESSON_PACK":
      return raw;
    default:
      return undefined;
  }
}

function parseDiscipline(raw: string | undefined): ProductDiscipline | undefined {
  if (raw === "ITALIAN" || raw === "PORTUGUESE" || raw === "BOTH") {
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
  const t = await getTranslations({ locale: resolvedLocale, namespace: "catalog" });

  return {
    title: `${t("title")} — Júlia Pontes`,
    description: t("subtitle"),
    alternates: {
      languages: {
        "pt-BR": "/pt/cursos",
        it: "/it/cursos",
        "x-default": "/pt/cursos",
      },
    },
  };
}

export default async function CatalogPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ formato?: string; idioma?: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const query = await searchParams;
  const selectedType = parseProductType(query.formato);
  const selectedDiscipline = parseDiscipline(query.idioma);
  const t = await getTranslations("catalog");

  let items: readonly CatalogProductSummary[] = [];
  let settings: PublicSiteSettings | null = null;
  let loadFailed = false;

  const billingContainer = createCatalogBillingContainer();
  const contentContainer = createContentContainer();

  if (!billingContainer.ok) {
    loadFailed = true;
  } else {
    try {
      const [products, settingsRes] = await Promise.all([
        billingContainer.data.catalogBillingService.listCatalogProducts({
          locale: resolvedLocale,
          productType: selectedType,
          discipline: selectedDiscipline,
        }),
        contentContainer.ok
          ? contentContainer.data.contentService
              .getPublicSettings()
              .catch((): PublicSiteSettings | null => null)
          : Promise.resolve(null),
      ]);
      items = products;
      settings = settingsRes;
    } catch {
      // Falha de dados ≠ lista vazia: a UI mostra erro com retry (issue #42).
      loadFailed = true;
    }
  }

  const formatLabel = (type: ProductType): string => {
    switch (type) {
      case "RECORDED_COURSE":
        return t("typeRecorded");
      case "DIGITAL_MATERIAL":
        return t("typeMaterial");
      case "LIVE_COHORT":
        return t("typeLiveCohort");
      case "SUBSCRIPTION_PLAN":
        return t("typeSubscription");
      case "PRIVATE_LESSON_PACK":
        return t("typePrivatePack");
    }
  };

  const disciplineFilters: ReadonlyArray<{
    readonly key: ProductDiscipline | undefined;
    readonly label: string;
  }> = [
    { key: undefined, label: t("filterAllDisciplines") },
    { key: "ITALIAN", label: t("disciplineItalian") },
    { key: "PORTUGUESE", label: t("disciplinePortuguese") },
  ];

  const disciplineLabel = (discipline: ProductDiscipline): string => {
    switch (discipline) {
      case "ITALIAN":
        return t("disciplineItalian");
      case "PORTUGUESE":
        return t("disciplinePortuguese");
      case "BOTH":
        return t("disciplineBoth");
    }
  };

  const buildFilterHref = (
    nextType: ProductType | undefined,
    nextDiscipline: ProductDiscipline | undefined,
  ): string => {
    const params = new URLSearchParams();
    if (nextDiscipline) params.set("idioma", nextDiscipline);
    if (nextType) params.set("formato", nextType);
    const qs = params.toString();
    return qs ? `/cursos?${qs}` : "/cursos";
  };

  const formatFilters: ReadonlyArray<{
    readonly key: ProductType | undefined;
    readonly label: string;
  }> = [
    { key: undefined, label: t("filterAllFormats") },
    { key: "RECORDED_COURSE", label: t("typeRecorded") },
    { key: "DIGITAL_MATERIAL", label: t("typeMaterial") },
    { key: "LIVE_COHORT", label: t("typeLiveCohort") },
    { key: "SUBSCRIPTION_PLAN", label: t("typeSubscription") },
    { key: "PRIVATE_LESSON_PACK", label: t("typePrivatePack") },
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/cursos" />

      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-10 px-6 py-12">
        <header className="max-w-[68ch]">
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-serif)] text-4xl font-medium text-[var(--color-primary)]">
            {t("title")}
          </h1>
          <p className="mt-3 text-sm leading-6 text-[var(--color-secondary)]">{t("subtitle")}</p>
        </header>

        <div className="flex flex-col gap-3 border-b border-[var(--color-hairline)] pb-6">
          <div className="flex flex-wrap gap-2">
            {disciplineFilters.map((filter) => {
              const active = selectedDiscipline === filter.key;
              return (
                <Link
                  key={filter.label}
                  href={buildFilterHref(selectedType, filter.key)}
                  className={
                    active
                      ? "rounded-full bg-[var(--color-brand-secondary)] px-4 py-1.5 text-xs font-semibold text-[var(--color-onbrand)]"
                      : "rounded-full border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-1.5 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
                  }
                >
                  {filter.label}
                </Link>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-2">
            {formatFilters.map((filter) => {
              const active = selectedType === filter.key;
              return (
                <Link
                  key={filter.label}
                  href={buildFilterHref(filter.key, selectedDiscipline)}
                  className={
                    active
                      ? "rounded-full bg-[var(--color-brand-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--color-onbrand)]"
                      : "rounded-full border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-1.5 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
                  }
                >
                  {filter.label}
                </Link>
              );
            })}
          </div>
        </div>

        {loadFailed ? (
          <ErrorRetryCallout />
        ) : items.length === 0 ? (
          <p className="text-sm text-[var(--color-secondary)]">{t("empty")}</p>
        ) : (
          <div className="divide-y divide-[var(--color-hairline)]">
            {items.map((item) => {
              const firstCohort = item.activeCohorts[0];
              const effectivePriceCents =
                item.activeCampaign?.promotionalPriceCents ?? item.priceCents;
              const effectiveRule = item.effectiveConditions;
              const effectiveMaxInstallments =
                item.billingInterval === "ONE_TIME"
                  ? effectiveRule
                    ? effectiveRule.acceptedPaymentMethods.includes("CREDIT_CARD")
                      ? computeMaxInstallmentsForPrice(
                          effectivePriceCents,
                          effectiveRule.maxInstallments,
                          effectiveRule.minInstallmentCents,
                        )
                      : 1
                    : item.maxInstallments
                  : 1;
              const pixDiscountPct =
                effectiveRule &&
                effectiveRule.acceptedPaymentMethods.includes("PIX") &&
                effectiveRule.pixDiscountPct > 0
                  ? effectiveRule.pixDiscountPct
                  : 0;
              const levelDisplay = formatCourseCefrLevelsLabel(item.cefrLevels, t("levelAll"));
              return (
                <article
                  key={item.id}
                  className="grid grid-cols-1 gap-6 py-8 md:grid-cols-12 md:items-center"
                >
                  {item.coverImagePath ? (
                    <Link
                      href={`/cursos/${item.slug}`}
                      className="group relative block aspect-[16/10] w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-subtle)] md:col-span-4"
                    >
                      <Image
                        src={item.coverImagePath}
                        alt={item.title}
                        fill
                        sizes="(max-width: 768px) 100vw, 380px"
                        className="object-cover transition-transform duration-200 ease-out group-hover:scale-[1.02] motion-reduce:transform-none"
                      />
                    </Link>
                  ) : null}

                  <div className={item.coverImagePath ? "md:col-span-5" : "md:col-span-9"}>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-full bg-[var(--color-brand-secondary)]/12 px-2.5 py-0.5 font-semibold text-[var(--color-brand-secondary)]">
                        {disciplineLabel(item.discipline)}
                      </span>
                      <span className="rounded-full bg-[var(--color-subtle)] px-2.5 py-0.5 font-semibold text-[var(--color-brand-primary)]">
                        {formatLabel(item.productType)}
                      </span>
                      <span className="text-[var(--color-secondary)]">
                        {item.cefrLevels.length === 0
                          ? t("levelAll")
                          : `${t("levelPrefix")} ${levelDisplay}`}
                      </span>
                      {item.includesAiTutor ? (
                        <span className="rounded-full bg-[var(--color-success-bg)] px-2.5 py-0.5 font-medium text-[var(--color-success-text)]">
                          {t("includesTutor")}
                        </span>
                      ) : null}
                      {item.activeCampaign?.badge ? (
                        <span className="rounded-full bg-[var(--color-brand-primary)]/12 px-2.5 py-0.5 font-semibold text-[var(--color-brand-primary)]">
                          {item.activeCampaign.badge}
                        </span>
                      ) : null}
                    </div>

                    <h2 className="mt-2 font-[family-name:var(--font-serif)] text-2xl font-medium leading-snug text-[var(--color-primary)]">
                      <Link
                        href={`/cursos/${item.slug}`}
                        className="hover:text-[var(--color-brand-primary)]"
                      >
                        {item.title}
                      </Link>
                    </h2>

                    <p className="mt-2 max-w-[56ch] text-sm leading-6 text-[var(--color-secondary)]">
                      {item.subtitle}
                    </p>

                    {firstCohort ? (
                      <p className="mt-2 text-xs font-medium text-[var(--color-brand-secondary)]">
                        {firstCohort.remainingSeats > 0
                          ? t("seatsLeft", {
                              remaining: firstCohort.remainingSeats,
                              max: firstCohort.maxSeats,
                            })
                          : t("cohortSoldOut")}
                      </p>
                    ) : null}

                    {item.creditsGranted > 0 ? (
                      <p className="mt-2 text-xs font-medium text-[var(--color-brand-accent)]">
                        {t("creditsIncluded", { count: item.creditsGranted })}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col items-start gap-3 md:col-span-3 md:items-end">
                    <div className="md:text-right">
                      {item.activeCampaign && item.activeCampaign.discountCents > 0 ? (
                        <p className="text-xs tabular-nums text-[var(--color-secondary)] line-through">
                          {formatBrlCents(item.priceCents, resolvedLocale)}
                        </p>
                      ) : null}
                      <p className="font-[family-name:var(--font-serif)] text-2xl font-medium tabular-nums text-[var(--color-primary)]">
                        {formatBrlCents(effectivePriceCents, resolvedLocale)}
                        {item.billingInterval === "MONTHLY" ? (
                          <span className="ml-1 font-sans text-xs font-normal text-[var(--color-secondary)]">
                            {t("perMonth")}
                          </span>
                        ) : item.billingInterval === "ANNUAL" ? (
                          <span className="ml-1 font-sans text-xs font-normal text-[var(--color-secondary)]">
                            {t("perYear")}
                          </span>
                        ) : null}
                      </p>
                      {item.billingInterval === "ONE_TIME" && effectiveMaxInstallments > 1 ? (
                        <p className="mt-0.5 text-xs text-[var(--color-secondary)]">
                          {t("installmentsHint", { count: effectiveMaxInstallments })}
                        </p>
                      ) : null}
                      {pixDiscountPct > 0 ? (
                        <p className="mt-0.5 text-xs font-medium text-[var(--color-success-text)]">
                          {t("pixDiscountHint", { pct: pixDiscountPct })}
                        </p>
                      ) : null}
                    </div>

                    <Link
                      href={`/cursos/${item.slug}`}
                      className="rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
                    >
                      {t("viewDetails")} →
                    </Link>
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
