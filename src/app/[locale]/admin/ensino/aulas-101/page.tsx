import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createBookingContainer } from "@/infrastructure/bootstrap/booking.container";
import { AdminScheduleClient } from "@/components/admin/AdminScheduleClient";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { Link } from "@/i18n/navigation";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

/** `/admin/ensino/aulas-101` — Aulas 101 (agenda 1-a-1: regras, bloqueios e aulas particulares), movida de `/admin/agenda`. */
export default async function AdminTeachingLive101Page({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "booking:manage_schedule");

  if (!auth.ok) {
    if (auth.error.code === "UNAUTHORIZED") {
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fensino%2Faulas-101`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") {
      redirect(`/${resolvedLocale}/2fa?next=admin`);
    }

    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/ensino/aulas-101"
        eyebrow={tAdmin("eyebrow")}
        title={tAdmin("forbiddenTitle")}
        subtitle={tAdmin("forbiddenBody")}
      >
        <div className="flex flex-col gap-4">
          <EditorialCallout tone="danger" role="alert">
            {tAdmin("forbiddenBody")}
          </EditorialCallout>
          <Link
            href="/conta"
            className="inline-flex w-fit rounded-sm border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-2 text-body font-medium text-[var(--color-primary)]"
          >
            {tAdmin("goToAccount")}
          </Link>
        </div>
      </AuthPageShell>
    );
  }

  const tBook = await getTranslations("booking");
  const tStudio = await getTranslations("adminStudio");
  const bookingContainer = createBookingContainer();
  if (!bookingContainer.ok) {
    return (
      <AdminStudioShell
        locale={resolvedLocale}
        currentSection="live101"
        actorRole={auth.data.user.role}
        eyebrow={tBook("eyebrow")}
        title={tBook("adminTitle")}
      >
        <ErrorRetryCallout message={tBook("errors.calendarUnavailable")} />
      </AdminStudioShell>
    );
  }

  const overviewRes =
    await bookingContainer.data.bookingService.getAdminScheduleOverview(auth.data);
  if (!overviewRes.ok) {
    return (
      <AdminStudioShell
        locale={resolvedLocale}
        currentSection="live101"
        actorRole={auth.data.user.role}
        eyebrow={tBook("eyebrow")}
        title={tBook("adminTitle")}
      >
        <ErrorRetryCallout message={tBook("errors.calendarUnavailable")} />
      </AdminStudioShell>
    );
  }

  const data = overviewRes.data;
  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="live101"
      actorRole={auth.data.user.role}
      actorName={auth.data.user.name}
      actorEmail={auth.data.user.email}
      eyebrow={tBook("eyebrow")}
      title={tBook("adminTitle")}
      subtitle={tBook("adminSubtitle")}
    >
      <AdminScheduleClient
        locale={resolvedLocale}
        initialPolicy={data.policy}
        initialRules={data.rules.map((r) => ({
          id: r.id,
          weekday: r.weekday,
          startTimeLocal: r.startTimeLocal,
          endTimeLocal: r.endTimeLocal,
          timezone: r.timezone,
          slotDurationMinutes: r.slotDurationMinutes,
          bufferMinutes: r.bufferMinutes,
        }))}
        initialBlocks={data.blocks.map((b) => ({
          id: b.id,
          startsAt: b.startsAt.toISOString(),
          endsAt: b.endsAt.toISOString(),
          reason: b.reason,
        }))}
        initialBookings={data.bookings.map((b) => ({
          id: b.id,
          studentName: b.studentName ?? tStudio("enums.userRole.STUDENT"),
          studentEmail: b.studentEmail ?? "",
          discipline: b.discipline,
          startsAt: b.startsAt.toISOString(),
          endsAt: b.endsAt.toISOString(),
          status: b.status,
          meetingProvider: b.meetingProvider,
          meetingJoinUrl: b.meetingJoinUrl,
        }))}
        outboxSummary={data.outboxSummary}
        googleCalendarConfigured={data.googleCalendarConfigured}
        zoomConfigured={data.zoomConfigured}
      />
    </AdminStudioShell>
  );
}
