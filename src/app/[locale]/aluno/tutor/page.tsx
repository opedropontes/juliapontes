import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createAiTutorContainer } from "@/infrastructure/bootstrap/ai-tutor.container";
import { createContentContainer } from "@/infrastructure/bootstrap/content.container";
import { StudentTutorClient } from "@/components/ai-tutor/StudentTutorClient";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import type { PublicSiteSettings } from "@/domain/content/types";
import { Link } from "@/i18n/navigation";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export default async function StudentTutorPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ produto?: string }>;
}) {
  const { locale } = await params;
  const { produto } = await searchParams;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  if (!actor) {
    redirect(`/${resolvedLocale}/entrar?next=%2Faluno%2Ftutor`);
  }

  const t = await getTranslations("aiTutor");
  const aiContainer = createAiTutorContainer();
  const contentContainer = createContentContainer();

  let settings: PublicSiteSettings | null = null;
  if (contentContainer.ok) {
    try {
      settings = await contentContainer.data.contentService.getPublicSettings();
    } catch {
      settings = null;
    }
  }

  const overviewRes = aiContainer.ok
    ? await aiContainer.data.aiTutorService.getStudentTutorOverview(actor, resolvedLocale)
    : null;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/aluno/tutor" />

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-8 px-6 py-10">
        <header className="flex flex-col gap-3 border-b border-[var(--color-hairline)] pb-6">
          <p>
            <Link
              href="/aluno"
              className="inline-flex min-h-6 items-center text-meta font-medium text-[var(--color-secondary)] hover:text-[var(--color-brand-primary)]"
            >
              ← {t("backToStudentArea")}
            </Link>
          </p>
          <p className="text-meta font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
            {t("eyebrow")}
          </p>
          <h1 className="font-serif text-display font-medium text-[var(--color-primary)]">
            {t("title")}
          </h1>
          <p className="max-w-[66ch] text-body leading-6 text-[var(--color-secondary)]">
            {t("subtitle")}
          </p>
        </header>

        {overviewRes && overviewRes.ok ? (
          <StudentTutorClient
            locale={resolvedLocale}
            initialOverview={overviewRes.data}
            initialProductId={produto ?? null}
          />
        ) : (
          <EditorialCallout tone="danger" role="alert">
            {t("unavailableNotice")}
          </EditorialCallout>
        )}
      </main>

      <SiteFooter locale={resolvedLocale} settings={settings} />
    </div>
  );
}
