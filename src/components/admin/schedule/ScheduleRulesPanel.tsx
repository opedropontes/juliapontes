"use client";

import {
  AdminRestoreButton,
  AdminTrashToggle,
  ConfirmInlineAction,
  EmptyStateCard,
  useAdminToast,
  handleIntegerKeyDown,
  sanitizeIntegerInput,
} from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { validateFormOnSubmit } from "@/components/ui/form-validation";
import { Calendar } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import type { AvailabilityRuleRecord } from "@/domain/booking/types";
import { COMMON_TIMEZONES } from "@/domain/booking/timezone";
import { useTranslateKey } from "@/i18n/translate-key";
import type { SerializedRule } from "./types";

export interface ScheduleRulesPanelProps {
  readonly rules: readonly SerializedRule[];
  readonly setRules: Dispatch<SetStateAction<readonly SerializedRule[]>>;
  readonly showTrashRules: boolean;
  readonly loadingTrashRules: boolean;
  /** Alterna a lixeira de regras (o orquestrador recarrega a agenda). */
  readonly onToggleTrash: () => void;
  readonly restoringId: string | null;
  readonly onRestore: (entityType: "AVAILABILITY_RULE" | "AVAILABILITY_BLOCK", id: string) => void;
}

/**
 * Aba "Grade semanal" de `/admin/agenda`: formulário de nova regra de disponibilidade
 * (dia, horário, timezone, duração e buffer), lista de regras (com lixeira/restauração) e exclusão.
 *
 * @param props Regras + setter, estado da lixeira, restauração e callbacks do orquestrador.
 * @returns Seção com formulário de regra e lista de regras.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <ScheduleRulesPanel rules={rules} setRules={setRules} showTrashRules={showTrashRules}
 *   loadingTrashRules={loadingTrashRules} onToggleTrash={onToggleTrash}
 *   restoringId={restoringId} onRestore={onRestore} />
 */
export function ScheduleRulesPanel({
  rules,
  setRules,
  showTrashRules,
  loadingTrashRules,
  onToggleTrash,
  restoringId,
  onRestore,
}: ScheduleRulesPanelProps) {
  const t = useTranslations();
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [newWeekday, setNewWeekday] = useState("1");
  const [newStartTime, setNewStartTime] = useState("09:00");
  const [newEndTime, setNewEndTime] = useState("12:00");
  const [newRuleTz, setNewRuleTz] = useState("America/Sao_Paulo");
  const [newDuration, setNewDuration] = useState("60");
  const [newBuffer, setNewBuffer] = useState("15");
  const [addingRule, setAddingRule] = useState(false);

  const visibleRules = useMemo(
    () => rules.filter((r) => (showTrashRules ? Boolean(r.deletedAt) : !r.deletedAt)),
    [rules, showTrashRules],
  );

  async function handleAddRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateFormOnSubmit(event.currentTarget)) return;
    setAddingRule(true);
    try {
      const response = await fetch("/api/admin/booking/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weekday: Number.parseInt(newWeekday, 10),
          startTimeLocal: newStartTime,
          endTimeLocal: newEndTime,
          timezone: newRuleTz,
          slotDurationMinutes: Number.parseInt(newDuration, 10),
          bufferMinutes: Number.parseInt(newBuffer, 10),
        }),
      });
      const data = (await response.json()) as {
        readonly rule?: AvailabilityRuleRecord;
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok || !data.rule) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      setRules((prev) => [
        ...prev,
        {
          id: data.rule!.id,
          weekday: data.rule!.weekday,
          startTimeLocal: data.rule!.startTimeLocal,
          endTimeLocal: data.rule!.endTimeLocal,
          timezone: data.rule!.timezone,
          slotDurationMinutes: data.rule!.slotDurationMinutes,
          bufferMinutes: data.rule!.bufferMinutes,
        },
      ]);
      pushToast({ tone: "success", title: t("booking.ruleAddedSuccess") });
    } catch {
      pushToast({ tone: "error", title: t("errors.generic") });
    } finally {
      setAddingRule(false);
    }
  }

  async function handleDeleteRule(ruleId: string) {
    const response = await fetch(`/api/admin/booking/rules/${ruleId}`, { method: "DELETE" });
    if (response.ok) {
      setRules((prev) => prev.filter((r) => r.id !== ruleId));
      pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
    } else {
      pushToast({ tone: "error", title: t("errors.generic") });
    }
  }


  return (
        <section className="jp-bento-card overflow-hidden">
          <div className="flex items-center justify-end border-b border-[var(--admin-border)] px-5 py-3">
            <AdminTrashToggle
              showingTrash={showTrashRules}
              loading={loadingTrashRules}
              onToggle={() => void onToggleTrash()}
            />
          </div>

          {!showTrashRules ? (
            <form
              noValidate
              onSubmit={(e) => void handleAddRule(e)}
              className="grid grid-cols-2 items-end gap-3 border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-5 md:grid-cols-6"
            >
              <div className="flex flex-col gap-1">
                <label htmlFor="rule-weekday" className="text-meta font-medium text-[var(--color-primary)]">
                  {t("booking.weekdayLabel")}
                </label>
                <select
                  id="rule-weekday"
                  value={newWeekday}
                  onChange={(e) => setNewWeekday(e.target.value)}
                  className="jp-input"
                >
                  {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                    <option key={d} value={d}>
                      {t(`booking.weekdays.${d}` as never)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="rule-start" className="text-meta font-medium text-[var(--color-primary)]">
                  {t("booking.startTimeLabel")}
                </label>
                <input
                  id="rule-start"
                  type="time"
                  required
                  value={newStartTime}
                  onChange={(e) => setNewStartTime(e.target.value)}
                  className="jp-input tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="rule-end" className="text-meta font-medium text-[var(--color-primary)]">
                  {t("booking.endTimeLabel")}
                </label>
                <input
                  id="rule-end"
                  type="time"
                  required
                  value={newEndTime}
                  onChange={(e) => setNewEndTime(e.target.value)}
                  className="jp-input tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="rule-duration" className="text-meta font-medium text-[var(--color-primary)]">
                  {t("booking.durationLabel")}
                </label>
                <input
                  id="rule-duration"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  required
                  value={newDuration}
                  onKeyDown={handleIntegerKeyDown}
                  onChange={(e) => setNewDuration(sanitizeIntegerInput(e.target.value))}
                  className="jp-input tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="rule-buffer" className="text-meta font-medium text-[var(--color-primary)]">
                  {t("booking.bufferLabel")}
                </label>
                <input
                  id="rule-buffer"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  required
                  value={newBuffer}
                  onKeyDown={handleIntegerKeyDown}
                  onChange={(e) => setNewBuffer(sanitizeIntegerInput(e.target.value))}
                  className="jp-input tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="rule-tz" className="text-meta font-medium text-[var(--color-primary)]">
                  {t("booking.timezoneLabel")}
                </label>
                <select
                  id="rule-tz"
                  value={newRuleTz}
                  onChange={(e) => setNewRuleTz(e.target.value)}
                  className="jp-input"
                >
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 md:col-span-6">
                <Button type="submit" disabled={addingRule} className="min-h-control-lg">
                  {t("booking.addRuleCta")}
                </Button>
              </div>
            </form>
          ) : null}

          {visibleRules.length === 0 ? (
            <EmptyStateCard
              icon={<Calendar className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={
                showTrashRules
                  ? t("adminStudio.trash.emptyTrashTitle")
                  : t("booking.noAdminBookings")
              }
              description={
                showTrashRules
                  ? t("adminStudio.trash.emptyTrashBody")
                  : t("adminStudio.dashboard.scheduleEmptyBody")
              }
            />
          ) : (
            <ul className="divide-y divide-[var(--color-hairline)]">
              {visibleRules.map((rule) => (
                <li
                  key={rule.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-body"
                >
                  <span className="tabular-nums">
                    <strong>{t(`booking.weekdays.${rule.weekday}` as never)}</strong> ·{" "}
                    {rule.startTimeLocal} – {rule.endTimeLocal} ({rule.timezone}) ·{" "}
                    {rule.slotDurationMinutes} min (+{rule.bufferMinutes} min)
                  </span>
                  {rule.deletedAt ? (
                    <AdminRestoreButton
                      itemLabel={`${t(`booking.weekdays.${rule.weekday}` as never)} ${rule.startTimeLocal}`}
                      loading={restoringId === rule.id}
                      onRestore={() => void onRestore("AVAILABILITY_RULE", rule.id)}
                    />
                  ) : (
                    <ConfirmInlineAction
                      triggerLabel={t("booking.removeCta")}
                      triggerSrSuffix={`${t(`booking.weekdays.${rule.weekday}` as never)} ${rule.startTimeLocal}`}
                      confirmMessage={t("adminStudio.confirmRemoveRuleMessage")}
                      confirmLabel={t("adminStudio.confirmDeleteCta")}
                      cancelLabel={t("adminStudio.cancelCta")}
                      onConfirm={() => handleDeleteRule(rule.id)}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
  );
}
