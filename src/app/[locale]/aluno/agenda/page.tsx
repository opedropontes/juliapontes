import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createBookingContainer } from "@/infrastructure/bootstrap/booking.container";
import { createContentContainer } from "@/infrastructure/bootstrap/content.container";
import { StudentBookingClient } from "@/components/booking/StudentBookingClient";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import type { PublicSiteSettings } from "@/domain/content/types";
import { Link } from "@/i18n/navigation";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export default async function StudentBookingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  if (!actor) {
    redirect(`/${resolvedLocale}/entrar?next=%2Faluno%2Fagenda`);
  }

  const t = await getTranslations("booking");
  const bookingContainer = createBookingContainer();
  const contentContainer = createContentContainer();

  let settings: PublicSiteSettings | null = null;
  if (contentContainer.ok) {
    try {
      settings = await contentContainer.data.contentService.getPublicSettings();
    } catch {
      settings = null;
    }
  }

  const dashRes = bookingContainer.ok
    ? await bookingContainer.data.bookingService.getStudentBookingDashboard(actor)
    : null;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/aluno/agenda" />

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

        {dashRes && dashRes.ok ? (
          <StudentBookingClient
            locale={resolvedLocale}
            initialCreditBalance={dashRes.data.creditBalance}
            initialPolicy={dashRes.data.policy}
            initialBookings={dashRes.data.bookings.map((b) => ({
              id: b.id,
              discipline: b.discipline,
              startsAt: b.startsAt.toISOString(),
              endsAt: b.endsAt.toISOString(),
              studentTimezone: b.studentTimezone,
              status: b.status,
              meetingProvider: b.meetingProvider,
              meetingJoinUrl: b.meetingJoinUrl,
              studentNotes: b.studentNotes,
            }))}
          />
        ) : (
          <EditorialCallout tone="danger" role="alert">
            {t("errors.calendarUnavailable")}
          </EditorialCallout>
        )}
      </main>

      <SiteFooter locale={resolvedLocale} settings={settings} />
    </div>
  );
}
