import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { createAssessmentsContainer } from "@/application/assessments/container";
import { createContentContainer } from "@/application/content/container";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { AssessmentRunner } from "@/components/lms/AssessmentRunner";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import type { PublicSiteSettings } from "@/domain/content/types";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";
import { Link } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

export default async function FreeExercisePage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);
  const isIt = resolvedLocale === "it";

  const container = createAssessmentsContainer();
  if (!container.ok) notFound();

  const assessment = await container.data.assessmentsRepo.findAssessmentBySlug(slug);
  if (!assessment || !assessment.isFreeArea) notFound();

  const { actor } = await getServerSessionActor();
  const contentContainer = createContentContainer();
  const settings: PublicSiteSettings | null = contentContainer.ok
    ? await contentContainer.data.contentService.getPublicSettings().catch(() => null)
    : null;

  const title = isIt
    ? (assessment.titleIt ?? assessment.titlePt ?? "")
    : (assessment.titlePt ?? assessment.titleIt ?? "");
  const description = isIt
    ? (assessment.descriptionIt ?? assessment.descriptionPt ?? "")
    : (assessment.descriptionPt ?? assessment.descriptionIt ?? "");

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath={`/gratis/exercicios/${slug}`} />

      <main className="mx-auto flex w-full max-w-[920px] flex-1 flex-col gap-6 px-6 py-12">
        <div>
          <Link
            href="/gratis"
            className="text-xs font-medium text-[var(--color-brand-accent)] underline underline-offset-4 hover:text-[var(--color-brand-primary)]"
          >
            ← {isIt ? "Torna all'Area Gratuita" : "Voltar para Área Gratuita"}
          </Link>
        </div>

        <header className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--color-brand-primary)]">
            {assessment.kind === "QUIZ"
              ? isIt
                ? "Quiz gratuito"
                : "Quiz gratuito"
              : isIt
                ? "Lista di esercizi"
                : "Lista de exercícios"}
            {assessment.cefrLevel ? ` · ${assessment.cefrLevel}` : ""}
          </p>
          <h1 className="font-[family-name:var(--font-serif)] text-3xl font-medium text-[var(--color-primary)]">
            {title}
          </h1>
          {description ? (
            <p className="text-sm leading-6 text-[var(--color-secondary)]">{description}</p>
          ) : null}
        </header>

        {assessment.freeAccessGate === "FREE_ACCOUNT" && !actor ? (
          <EditorialCallout tone="info">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                {isIt
                  ? "Crea un account gratuito per iniziare questo esercizio."
                  : "Crie uma conta gratuita para responder este exercício."}
              </span>
              <Link
                href="/cadastro"
                className="inline-flex rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2 text-xs font-medium text-[var(--color-onbrand)]"
              >
                {isIt ? "Crea account" : "Criar conta"}
              </Link>
            </div>
          </EditorialCallout>
        ) : (
          <AssessmentRunner assessmentId={assessment.id} locale={resolvedLocale} />
        )}
      </main>

      <SiteFooter locale={resolvedLocale} settings={settings} />
    </div>
  );
}
