import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createCatalogBillingContainer } from "@/application/billing/container";
import { createContentContainer } from "@/application/content/container";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { computeMaxInstallmentsForPrice, formatBrlCents } from "@/domain/billing/pricing";
import type { PublicSiteSettings } from "@/domain/content/types";
import { serializeJsonLd } from "@/domain/shared/json-ld";
import { formatCourseCefrLevelsLabel } from "@/domain/shared/soft-delete";
import { Link } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";

  const billingContainer = createCatalogBillingContainer();
  if (!billingContainer.ok) return {};

  const product = await billingContainer.data.catalogBillingService.getProductBySlug(
    slug,
    resolvedLocale,
  );
  if (!product) return {};

  const ptSlug = product.alternateSlugs.pt ?? product.slug;
  const itSlug = product.alternateSlugs.it ?? product.slug;

  return {
    title: `${product.title} — Júlia Pontes`,
    description: product.subtitle,
    alternates: {
      languages: {
        "pt-BR": `/pt/cursos/${ptSlug}`,
        it: `/it/cursos/${itSlug}`,
        "x-default": `/pt/cursos/${ptSlug}`,
      },
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const billingContainer = createCatalogBillingContainer();
  if (!billingContainer.ok) {
    // Falha de serviço ≠ 404: o error.tsx do locale mostra erro + retry (issue #42).
    throw new Error("catalog-service-unavailable");
  }

  const product = await billingContainer.data.catalogBillingService.getProductBySlug(
    slug,
    resolvedLocale,
  );
  if (!product) {
    notFound();
  }

  const contentContainer = createContentContainer();
  let settings: PublicSiteSettings | null = null;
  if (contentContainer.ok) {
    try {
      settings = await contentContainer.data.contentService.getPublicSettings();
    } catch {
      settings = null;
    }
  }

  const t = await getTranslations("catalog");
  const otherLocale = resolvedLocale === "pt" ? "it" : "pt";
  const alternateSlug = product.alternateSlugs[otherLocale] ?? product.slug;

  const effectivePriceCents = product.activeCampaign?.promotionalPriceCents ?? product.priceCents;
  const effectiveRule = product.effectiveConditions;
  const effectiveMaxInstallments =
    product.billingInterval === "ONE_TIME"
      ? effectiveRule
        ? effectiveRule.acceptedPaymentMethods.includes("CREDIT_CARD")
          ? computeMaxInstallmentsForPrice(
              effectivePriceCents,
              effectiveRule.maxInstallments,
              effectiveRule.minInstallmentCents,
            )
          : 1
        : product.maxInstallments
      : 1;
  const pixDiscountPct =
    effectiveRule &&
    effectiveRule.acceptedPaymentMethods.includes("PIX") &&
    effectiveRule.pixDiscountPct > 0
      ? effectiveRule.pixDiscountPct
      : 0;
  const levelDisplay = formatCourseCefrLevelsLabel(product.cefrLevels, t("levelAll"));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.description,
    offers: {
      "@type": "Offer",
      priceCurrency: product.currency,
      price: (effectivePriceCents / 100).toFixed(2),
      availability:
        product.productType === "LIVE_COHORT" &&
        product.activeCohorts.every((c) => c.remainingSeats <= 0)
          ? "https://schema.org/SoldOut"
          : "https://schema.org/InStock",
    },
  };

  return (
    <div className="flex min-h-screen flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      <SiteHeader
        locale={resolvedLocale}
        currentPath={`/cursos/${product.slug}`}
        alternateHref={`/cursos/${alternateSlug}`}
      />

      <main className="mx-auto flex w-full max-w-[1160px] flex-1 flex-col gap-10 px-6 py-12">
        <p>
          <Link
            href="/cursos"
            className="text-xs font-medium text-[var(--color-secondary)] hover:text-[var(--color-brand-primary)]"
          >
            ← {t("backToCatalog")}
          </Link>
        </p>

        <section className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="flex flex-col gap-5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-[var(--color-subtle)] px-3 py-1 font-semibold text-[var(--color-brand-primary)]">
                {product.cefrLevels.length === 0
                  ? t("levelAll")
                  : `${t("levelPrefix")} ${levelDisplay}`}
              </span>
              {product.includesAiTutor ? (
                <span className="rounded-full bg-[var(--color-success-bg)] px-3 py-1 font-medium text-[var(--color-success-text)]">
                  {t("includesTutor")}
                </span>
              ) : null}
              {product.activeCampaign?.badge ? (
                <span className="rounded-full bg-[var(--color-brand-primary)]/12 px-3 py-1 font-semibold text-[var(--color-brand-primary)]">
                  {product.activeCampaign.badge}
                </span>
              ) : null}
            </div>

            <h1 className="font-[family-name:var(--font-serif)] text-4xl font-medium leading-tight text-[var(--color-primary)]">
              {product.title}
            </h1>
            <p className="text-base leading-7 text-[var(--color-secondary)]">{product.subtitle}</p>
            <p className="max-w-[65ch] text-sm leading-7 text-[var(--color-primary)]">
              {product.description}
            </p>

            {product.highlights.length > 0 ? (
              <section className="mt-2 border-t border-[var(--color-hairline)] pt-6">
                <h2 className="font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
                  {t("highlightsTitle")}
                </h2>
                <ul className="mt-3 space-y-2.5 text-sm leading-6 text-[var(--color-primary)]">
                  {product.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-brand-primary)]"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          <aside className="flex flex-col gap-6 lg:col-span-5">
            {product.coverImagePath ? (
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-subtle)]">
                <Image
                  src={product.coverImagePath}
                  alt={product.title}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 460px"
                  className="object-cover"
                />
              </div>
            ) : null}

            <div className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
              <div>
                {product.activeCampaign?.badge ? (
                  <p className="mb-1 inline-flex rounded-full bg-[var(--color-brand-primary)]/12 px-2.5 py-0.5 text-xs font-semibold text-[var(--color-brand-primary)]">
                    {product.activeCampaign.badge}
                  </p>
                ) : null}
                {product.activeCampaign && product.activeCampaign.discountCents > 0 ? (
                  <p className="text-sm tabular-nums text-[var(--color-secondary)] line-through">
                    {formatBrlCents(product.priceCents, resolvedLocale)}
                  </p>
                ) : null}
                <p className="font-[family-name:var(--font-serif)] text-3xl font-medium tabular-nums text-[var(--color-primary)]">
                  {formatBrlCents(effectivePriceCents, resolvedLocale)}
                  {product.billingInterval === "MONTHLY" ? (
                    <span className="ml-1 font-sans text-sm font-normal text-[var(--color-secondary)]">
                      {t("perMonth")}
                    </span>
                  ) : product.billingInterval === "ANNUAL" ? (
                    <span className="ml-1 font-sans text-sm font-normal text-[var(--color-secondary)]">
                      {t("perYear")}
                    </span>
                  ) : null}
                </p>
                {product.billingInterval === "ONE_TIME" && effectiveMaxInstallments > 1 ? (
                  <p className="mt-1 text-xs text-[var(--color-secondary)]">
                    {t("installmentsHint", { count: effectiveMaxInstallments })}
                  </p>
                ) : null}
                {pixDiscountPct > 0 ? (
                  <p className="mt-1 text-xs font-medium text-[var(--color-success-text)]">
                    {t("pixDiscountHint", { pct: pixDiscountPct })}
                  </p>
                ) : null}
              </div>

              {product.productType === "LIVE_COHORT" ? (
                <div className="flex flex-col gap-3 border-t border-[var(--color-hairline)] pt-4">
                  <h2 className="text-sm font-semibold text-[var(--color-primary)]">
                    {t("cohortSectionTitle")}
                  </h2>
                  {product.activeCohorts.length === 0 ? (
                    <p className="text-xs text-[var(--color-secondary)]">
                      {t("chooseCohortFirst")}
                    </p>
                  ) : (
                    product.activeCohorts.map((cohort) => (
                      <div
                        key={cohort.id}
                        className="flex flex-col gap-2 rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-4"
                      >
                        <p className="text-sm font-semibold text-[var(--color-primary)]">
                          {cohort.name}
                        </p>
                        <p className="text-xs text-[var(--color-secondary)]">
                          {cohort.scheduleDescription}
                        </p>
                        <p className="text-xs font-medium text-[var(--color-brand-secondary)]">
                          {cohort.remainingSeats > 0
                            ? t("seatsLeft", {
                                remaining: cohort.remainingSeats,
                                max: cohort.maxSeats,
                              })
                            : t("cohortSoldOut")}
                        </p>
                        {cohort.remainingSeats > 0 ? (
                          <Link
                            href={`/checkout?produto=${product.id}&turma=${cohort.id}`}
                            className="mt-1 inline-flex justify-center rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
                          >
                            {t("proceedToCheckout")} →
                          </Link>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <Link
                  href={`/checkout?produto=${product.id}`}
                  className="inline-flex justify-center rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-5 py-3 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
                >
                  {t("proceedToCheckout")} →
                </Link>
              )}
            </div>
          </aside>
        </section>
      </main>

      <SiteFooter locale={resolvedLocale} settings={settings} />
    </div>
  );
}
