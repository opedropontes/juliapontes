import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createBookingContainer } from "@/application/booking/container";
import { AdminScheduleClient } from "@/components/admin/AdminScheduleClient";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { assertPermission } from "@/domain/identity/rbac";
import { Link } from "@/i18n/navigation";
import { getServerSessionActor } from "@/infrastructure/http/auth-http";

export const dynamic = "force-dynamic";

export default async function AdminSchedulePage({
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
      redirect(`/${resolvedLocale}/entrar?next=%2Fadmin%2Fagenda`);
    }
    if (auth.error.code === "TWO_FACTOR_REQUIRED") {
      redirect(`/${resolvedLocale}/2fa?next=admin`);
    }

    const tAdmin = await getTranslations("auth.admin");
    return (
      <AuthPageShell
        locale={resolvedLocale}
        currentPath="/admin/agenda"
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
            className="inline-flex w-fit rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-primary)]"
          >
            {resolvedLocale === "it" ? "Torna al mio account" : "Voltar para minha conta"}
          </Link>
        </div>
      </AuthPageShell>
    );
  }

  const tBook = await getTranslations("booking");
  const bookingContainer = createBookingContainer();
  if (!bookingContainer.ok) {
    return (
      <AdminStudioShell
        locale={resolvedLocale}
        currentSection="schedule"
        actorRole={auth.data.user.role}
        eyebrow={tBook("eyebrow")}
        title={tBook("adminTitle")}
      >
        <EditorialCallout tone="danger" role="alert">
          {tBook("errors.calendarUnavailable")}
        </EditorialCallout>
      </AdminStudioShell>
    );
  }

  const overviewRes =
    await bookingContainer.data.bookingService.getAdminScheduleOverview(auth.data);
  if (!overviewRes.ok) {
    return (
      <AdminStudioShell
        locale={resolvedLocale}
        currentSection="schedule"
        actorRole={auth.data.user.role}
        eyebrow={tBook("eyebrow")}
        title={tBook("adminTitle")}
      >
        <EditorialCallout tone="danger" role="alert">
          {tBook("errors.calendarUnavailable")}
        </EditorialCallout>
      </AdminStudioShell>
    );
  }

  const data = overviewRes.data;
  return (
    <AdminStudioShell
      locale={resolvedLocale}
      currentSection="schedule"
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
          studentName: b.studentName ?? "Aluno",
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
