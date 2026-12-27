"use client";

import { AdminListToolbar, AdminPagination, EmptyStateCard } from "@/components/admin/ui";
import { Calendar } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { formatBookingDateTime } from "@/domain/booking/timezone";
import type { SupportedLocale } from "@/domain/identity/types";
import type { SerializedAdminBooking } from "./types";

export interface ScheduleBookingsPanelProps {
  readonly locale: SupportedLocale;
  readonly bookings: readonly SerializedAdminBooking[];
}

/**
 * Aba "Reservas" de `/admin/agenda`: busca por aluno/e-mail, filtro por status, paginação e
 * tabela de reservas com data/hora localizada, disciplina, status e link da sala.
 *
 * @param props Locale e lista de reservas carregada pelo Server Component.
 * @returns Seção com toolbar, tabela de reservas paginada e paginação.
 * @throws Nunca lança.
 * @example
 * <ScheduleBookingsPanel locale={locale} bookings={bookings} />
 */
export function ScheduleBookingsPanel({ locale, bookings }: ScheduleBookingsPanelProps) {
  const t = useTranslations();

  const [bookingSearch, setBookingSearch] = useState("");
  const [bookingStatusFilter, setBookingStatusFilter] = useState("");
  const [bookingPage, setBookingPage] = useState(1);
  const [bookingPageSize, setBookingPageSize] = useState(10);

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    return bookings.filter((b) => {
      if (bookingStatusFilter && b.status !== bookingStatusFilter) return false;
      if (q && !`${b.studentName} ${b.studentEmail}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [bookings, bookingSearch, bookingStatusFilter]);

  const pagedBookings = useMemo(() => {
    const safe = Math.min(bookingPage, Math.max(1, Math.ceil(filteredBookings.length / bookingPageSize)));
    return filteredBookings.slice((safe - 1) * bookingPageSize, safe * bookingPageSize);
  }, [filteredBookings, bookingPage, bookingPageSize]);

  return (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={bookingSearch}
            onSearchChange={(val) => {
              setBookingSearch(val);
              setBookingPage(1);
            }}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={filteredBookings.length}
            filters={
              <select
                aria-label={t("adminStudio.table.status")}
                title={t("adminStudio.table.status")}
                value={bookingStatusFilter}
                onChange={(e) => {
                  setBookingStatusFilter(e.target.value);
                  setBookingPage(1);
                }}
                className="jp-input jp-toolbar-select"
              >
                <option value="">{t("adminStudio.filterAll")}</option>
                <option value="CONFIRMED">{t("adminStudio.enums.bookingStatus.CONFIRMED")}</option>
                <option value="COMPLETED">{t("adminStudio.enums.bookingStatus.COMPLETED")}</option>
                <option value="CANCELLED">{t("adminStudio.enums.bookingStatus.CANCELLED")}</option>
                <option value="NO_SHOW">{t("adminStudio.enums.bookingStatus.NO_SHOW")}</option>
              </select>
            }
          />
          {filteredBookings.length === 0 ? (
            <EmptyStateCard
              icon={<Calendar className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("booking.noAdminBookings")}
              description={t("adminStudio.dashboard.scheduleEmptyBody")}
            />
          ) : (
            <>
              <div tabIndex={0} role="region" aria-label={t("booking.bookingsListTitle")} className="jp-table-wrap rounded-none border-0">
                <table className="text-left text-meta">
                  <caption className="visually-hidden">{t("booking.bookingsListTitle")}</caption>
                  <thead className="text-[var(--color-secondary)]">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.student")}</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("booking.disciplineLabel")}</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.timeSp")}</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.status")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-hairline)]">
                    {pagedBookings.map((item) => (
                      <tr key={item.id}>
                        <td className="px-4 py-3 font-medium text-[var(--color-primary)]">
                          {item.studentName}
                        </td>
                        <td className="px-4 py-3 text-[var(--color-secondary)]">
                          {item.discipline === "PORTUGUESE"
                            ? t("catalog.disciplinePortuguese")
                            : t("catalog.disciplineItalian")}
                        </td>
                        <td className="px-4 py-3 text-[var(--color-secondary)] tabular-nums">
                          {formatBookingDateTime(
                            new Date(item.startsAt),
                            new Date(item.endsAt),
                            "America/Sao_Paulo",
                            locale,
                          ).fullLabel}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-pill px-2.5 py-0.5 text-meta font-semibold ${
                              item.status === "CONFIRMED" || item.status === "COMPLETED"
                                ? "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
                                : item.status === "CANCELLED" || item.status === "NO_SHOW"
                                  ? "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]"
                                  : "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]"
                            }`}
                          >
                            {item.status === "CONFIRMED"
                              ? t("adminStudio.enums.bookingStatus.CONFIRMED")
                              : item.status === "COMPLETED"
                                ? t("adminStudio.enums.bookingStatus.COMPLETED")
                                : item.status === "CANCELLED"
                                  ? t("adminStudio.enums.bookingStatus.CANCELLED")
                                  : item.status === "NO_SHOW"
                                    ? t("adminStudio.enums.bookingStatus.NO_SHOW")
                                    : item.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <AdminPagination
                totalItems={filteredBookings.length}
                page={bookingPage}
                pageSize={bookingPageSize}
                onPageChange={setBookingPage}
                onPageSizeChange={setBookingPageSize}
              />
            </>
          )}
        </section>
  );
}
