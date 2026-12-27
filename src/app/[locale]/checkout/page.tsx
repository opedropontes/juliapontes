import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createCatalogBillingContainer } from "@/infrastructure/bootstrap/billing.container";
import { createContentContainer } from "@/infrastructure/bootstrap/content.container";
import { CheckoutForm } from "@/components/billing/CheckoutForm";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import type { PublicSiteSettings } from "@/domain/content/types";
import { Link } from "@/i18n/navigation";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ produto?: string; turma?: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const query = await searchParams;
  const productId = query.produto && UUID_REGEX.test(query.produto) ? query.produto : null;
  const cohortId = query.turma && UUID_REGEX.test(query.turma) ? query.turma : null;

  const { actor } = await getServerSessionActor();
  if (!actor) {
    const nextParams = new URLSearchParams();
    if (productId) nextParams.set("produto", productId);
    if (cohortId) nextParams.set("turma", cohortId);
    const nextPath =
      nextParams.toString().length > 0 ? `/checkout?${nextParams.toString()}` : "/cursos";
    redirect(`/${resolvedLocale}/entrar?next=${encodeURIComponent(nextPath)}`);
  }

  const t = await getTranslations("billing");
  const tCat = await getTranslations("catalog");

  const billingRes = createCatalogBillingContainer();
  const contentRes = createContentContainer();
  let settings: PublicSiteSettings | null = null;
  if (contentRes.ok) {
    try {
      settings = await contentRes.data.contentService.getPublicSettings();
    } catch {
      settings = null;
    }
  }

  if (!billingRes.ok || !productId) {
    redirect(`/${resolvedLocale}/cursos`);
  }

  const productSummary = await billingRes.data.catalogBillingService.getProductById(
    productId,
    resolvedLocale,
  );
  const initialPaymentMethod =
    productSummary?.effectiveConditions?.acceptedPaymentMethods[0] ?? "PIX";

  const previewRes = await billingRes.data.catalogBillingService.previewCheckout(
    {
      productId,
      cohortId,
      paymentMethod: initialPaymentMethod,
      installments: 1,
    },
    resolvedLocale,
  );

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/cursos" />

      <main className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col gap-8 px-6 py-12">
        <header className="max-w-[66ch]">
          <p className="text-meta font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 font-serif text-display font-medium text-[var(--color-primary)]">
            {t("title")}
          </h1>
          <p className="mt-3 text-body leading-6 text-[var(--color-secondary)]">{t("subtitle")}</p>
        </header>

        {!previewRes.ok ? (
          <div className="flex flex-col gap-4">
            <EditorialCallout tone="danger" role="alert">
              {t(`errors.${previewRes.error.messageKey.replace(/^billing\.errors\./u, "")}` as never)}
            </EditorialCallout>
            <div>
              <Link
                href="/cursos"
                className="inline-flex min-h-6 items-center text-body font-medium text-[var(--color-brand-primary)] underline underline-offset-4"
              >
                ← {tCat("backToCatalog")}
              </Link>
            </div>
          </div>
        ) : (
          <CheckoutForm
            locale={resolvedLocale}
            product={previewRes.data.product}
            selectedCohort={previewRes.data.cohort}
            initialPricing={previewRes.data.pricing}
            isLocalSandboxMode={billingRes.data.isLocalSandboxMode}
          />
        )}
      </main>

      <SiteFooter locale={resolvedLocale} settings={settings} />
    </div>
  );
}
