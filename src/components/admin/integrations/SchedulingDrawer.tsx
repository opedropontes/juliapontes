"use client";

import { useBookingPolicyForm } from "@/components/admin/booking/useBookingPolicyForm";
import { Calendar, Video } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { SideDrawer, HelpTooltip, handleIntegerKeyDown, sanitizeIntegerInput } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";

export interface SchedulingDrawerProps {
  /** Módulo aberto: `"zoom"`, `"calendar"` ou `null` (fechado). */
  readonly mode: "zoom" | "calendar" | null;
  readonly onClose: () => void;
  /** Controlador de `useBookingPolicyForm` compartilhado com `/admin/agenda`. */
  readonly policy: ReturnType<typeof useBookingPolicyForm>;
}

/**
 * Drawers "Salas Zoom / Google Agenda" do hub de integrações: provedor padrão de reunião,
 * antecedência mínima, janela de reagendamento e URL de fallback, salvando via
 * `savePolicy` do `useBookingPolicyForm`.
 *
 * @param props Modo aberto, `onClose` e o controlador de política de agenda.
 * @returns `SideDrawer` com o formulário de política de agenda.
 * @throws Nunca lança — erros de API viram toasts no hook.
 * @example
 * <SchedulingDrawer mode={openModule === "zoom" ? "zoom" : openModule === "calendar" ? "calendar" : null}
 *   onClose={() => setOpenModule(null)} policy={bookingPolicy} />
 */
export function SchedulingDrawer({ mode, onClose, policy }: SchedulingDrawerProps) {
  const t = useTranslations();
  const {
    defaultMeetingProvider,
    setDefaultMeetingProvider,
    rescheduleMinHours,
    setRescheduleMinHours,
    minLeadHours,
    setMinLeadHours,
    fallbackMeetingUrl,
    setFallbackMeetingUrl,
    savingPolicy,
    savePolicy: handleSaveBookingPolicy,
  } = policy;

  return (
      <SideDrawer
        open={mode !== null}
        onClose={onClose}
        title={
          mode === "calendar"
            ? t("adminStudio.hub.moduleCalendarTitle")
            : t("adminStudio.hub.moduleZoomTitle")
        }
        subtitle={
          mode === "calendar"
            ? t("adminStudio.hub.moduleCalendarDesc")
            : t("adminStudio.hub.moduleZoomDesc")
        }
        icon={
          mode === "calendar" ? (
            <Calendar className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Video className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          )
        }
        closeLabel={t("adminStudio.hub.closeDrawerLabel")}
      >
        <form noValidate onSubmit={(e) => void handleSaveBookingPolicy(e)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="hub-meeting-provider" className="text-meta font-medium">
              {t("adminStudio.hub.zoomProviderLabel")}
            </label>
            <select
              id="hub-meeting-provider"
              value={defaultMeetingProvider}
              onChange={(e) => setDefaultMeetingProvider(e.target.value as "ZOOM" | "GOOGLE_MEET")}
              className="jp-input"
            >
              <option value="ZOOM">Zoom</option>
              <option value="GOOGLE_MEET">Google Meet</option>
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <label htmlFor="hub-lead-hours" className="text-meta font-medium">
                  {t("booking.minLeadHoursLabel")}
                </label>
                <HelpTooltip
                  label={t("booking.minLeadHoursLabel")}
                  content={t("adminStudio.tooltips.minLeadHours")}
                />
              </div>
              <input
                id="hub-lead-hours"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                required
                value={minLeadHours}
                onKeyDown={handleIntegerKeyDown}
                onChange={(e) => setMinLeadHours(sanitizeIntegerInput(e.target.value))}
                className="jp-input tabular-nums"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-1">
                <label htmlFor="hub-reschedule-hours" className="text-meta font-medium">
                  {t("booking.rescheduleMinHoursLabel")}
                </label>
                <HelpTooltip
                  label={t("booking.rescheduleMinHoursLabel")}
                  content={t("adminStudio.tooltips.rescheduleMinHours")}
                />
              </div>
              <input
                id="hub-reschedule-hours"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                required
                value={rescheduleMinHours}
                onKeyDown={handleIntegerKeyDown}
                onChange={(e) => setRescheduleMinHours(sanitizeIntegerInput(e.target.value))}
                className="jp-input tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="hub-fallback-url" className="text-meta font-medium">
              {t("adminStudio.hub.fallbackMeetingLabel")}
            </label>
            <input
              id="hub-fallback-url"
              type="url"
              placeholder="https://zoom.us/j/..."
              value={fallbackMeetingUrl}
              onChange={(e) => setFallbackMeetingUrl(e.target.value)}
              className="jp-input"
            />
            <p className="text-meta text-[var(--admin-text-muted)]">
              {t("adminStudio.hub.fallbackMeetingHelp")}
            </p>
          </div>

          <Button type="submit" disabled={savingPolicy} className="min-h-control-lg">
            {t("adminStudio.hub.saveSchedulePrefsCta")}
          </Button>

          <Link
            href="/admin/ensino/aulas-101"
            className="inline-flex min-h-control-md items-center justify-center rounded-control border border-[var(--admin-border-strong)] text-meta font-medium text-[var(--admin-text)] hover:bg-[var(--admin-surface-muted)]"
          >
            {t("adminStudio.hub.openFullScheduleCta")} →
          </Link>
        </form>
      </SideDrawer>
  );
}
