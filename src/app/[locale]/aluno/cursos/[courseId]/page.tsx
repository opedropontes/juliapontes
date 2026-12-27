import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { parseEnv } from "@/application/env";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { CourseWorkspaceClient } from "@/components/lms/CourseWorkspaceClient";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import type { PublicSiteSettings } from "@/domain/content/types";
import type { LessonDetailView } from "@/domain/lms/types";
import type { AppError, Result } from "@/domain/shared/result";
import type { ContentRuntimeContainer } from "@/infrastructure/bootstrap/content.container";
import { createContentContainer } from "@/infrastructure/bootstrap/content.container";
import { createLmsContainer } from "@/infrastructure/bootstrap/lms.container";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";
import {
  listCourseModuleItems,
  type HydratedModuleItem,
} from "@/infrastructure/lms/module-items.repository";
import { Link } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

/**
 * Resolve a URL de embed da aula ativa pela porta `VideoProviderPort` (fonte única da regra).
 * Devolve `null` quando o container falhou ou o provedor rejeita o vídeo.
 */
function resolveActiveLessonEmbedUrl(
  container: Result<ContentRuntimeContainer, AppError>,
  lesson: LessonDetailView | null,
): string | null {
  if (!container.ok || !lesson?.videoExternalId) return null;
  const embed = container.data.videoProvider.buildPrivacyEmbedUrl(
    lesson.videoProvider ?? "YOUTUBE",
    lesson.videoExternalId,
  );
  return embed.ok ? embed.data : null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CourseWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; courseId: string }>;
  searchParams: Promise<{ aula?: string }>;
}) {
  const { locale, courseId } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const query = await searchParams;
  const requestedLessonId = query.aula && UUID_RE.test(query.aula) ? query.aula : undefined;

  const { actor } = await getServerSessionActor();
  if (!actor) {
    redirect(`/${resolvedLocale}/entrar?next=${encodeURIComponent(`/aluno/cursos/${courseId}`)}`);
  }

  const t = await getTranslations("lms");
  const contentContainer = createContentContainer();
  let settings: PublicSiteSettings | null = null;
  if (contentContainer.ok) {
    try {
      settings = await contentContainer.data.contentService.getPublicSettings();
    } catch {
      settings = null;
    }
  }

  const lmsContainer = createLmsContainer();
  const workspaceRes =
    lmsContainer.ok && UUID_RE.test(courseId)
      ? await lmsContainer.data.lmsService.getCourseWorkspace(
          actor,
          courseId,
          requestedLessonId,
          resolvedLocale,
        )
      : null;

  let moduleItems: Readonly<Record<string, readonly HydratedModuleItem[]>> = {};
  const envRes = parseEnv(process.env);
  if (workspaceRes?.ok && envRes.ok && envRes.data.DATABASE_URL) {
    try {
      moduleItems = await listCourseModuleItems(
        envRes.data.DATABASE_URL,
        workspaceRes.data.courseId,
      );
    } catch {
      moduleItems = {};
    }
  }

  const activeLessonEmbedUrl = resolveActiveLessonEmbedUrl(
    contentContainer,
    workspaceRes?.ok ? workspaceRes.data.activeLesson : null,
  );

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath={`/aluno/cursos/${courseId}`} />

      <main className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col px-6 py-10">
        {!workspaceRes || !workspaceRes.ok ? (
          <div className="mx-auto flex max-w-[600px] flex-col gap-5 py-12">
            <EditorialCallout tone="warning" role="status" title={t("restrictedTitle")}>
              {t("restrictedBody")}
            </EditorialCallout>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/cursos"
                className="rounded-sm bg-[var(--color-brand-primary)] px-4 py-2.5 text-body font-medium text-[var(--color-onbrand)]"
              >
                {t("exploreCatalogCta")} →
              </Link>
              <Link
                href="/aluno"
                className="rounded-sm border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-2.5 text-body font-medium text-[var(--color-primary)]"
              >
                {t("backToDashboard")}
              </Link>
            </div>
          </div>
        ) : (
          <CourseWorkspaceClient
            key={workspaceRes.data.activeLesson?.id ?? workspaceRes.data.courseId}
            locale={resolvedLocale}
            workspace={workspaceRes.data}
            moduleItems={moduleItems}
            activeLessonEmbedUrl={activeLessonEmbedUrl}
          />
        )}
      </main>

      <SiteFooter locale={resolvedLocale} settings={settings} />
    </div>
  );
}
