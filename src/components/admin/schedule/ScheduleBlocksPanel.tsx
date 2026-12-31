"use client";

import {
  AdminRestoreButton,
  AdminTrashToggle,
  ConfirmInlineAction,
  EmptyStateCard,
  useAdminToast,
} from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { validateFormOnSubmit } from "@/components/ui/form-validation";
import { Calendar } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import type { AvailabilityBlockRecord } from "@/domain/booking/types";
import { formatBookingDateTime } from "@/domain/booking/timezone";
import type { SupportedLocale } from "@/domain/identity/types";
import { useTranslateKey } from "@/i18n/translate-key";
import type { SerializedBlock } from "./types";

export interface ScheduleBlocksPanelProps {
  readonly locale: SupportedLocale;
  readonly blocks: readonly SerializedBlock[];
  readonly setBlocks: Dispatch<SetStateAction<readonly SerializedBlock[]>>;
  readonly showTrashBlocks: boolean;
  readonly loadingTrashBlocks: boolean;
  /** Alterna a lixeira de bloqueios (o orquestrador recarrega a agenda). */
  readonly onToggleTrash: () => void;
  readonly restoringId: string | null;
  readonly onRestore: (entityType: "AVAILABILITY_RULE" | "AVAILABILITY_BLOCK", id: string) => void;
}

/**
 * Aba "Bloqueios" de `/admin/agenda`: formulário de bloqueio pontual (início, fim e motivo),
 * lista de bloqueios (com lixeira/restauração) e exclusão.
 *
 * @param props Locale, bloqueios + setter, estado da lixeira, restauração e callbacks do orquestrador.
 * @returns Seção com formulário de bloqueio e lista de bloqueios.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <ScheduleBlocksPanel locale={locale} blocks={blocks} setBlocks={setBlocks} showTrashBlocks={showTrashBlocks}
 *   loadingTrashBlocks={loadingTrashBlocks} onToggleTrash={onToggleTrash}
 *   restoringId={restoringId} onRestore={onRestore} />
 */
export function ScheduleBlocksPanel({
  locale,
  blocks,
  setBlocks,
  showTrashBlocks,
  loadingTrashBlocks,
  onToggleTrash,
  restoringId,
  onRestore,
}: ScheduleBlocksPanelProps) {
  const t = useTranslations();
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [blockStart, setBlockStart] = useState("");
  const [blockEnd, setBlockEnd] = useState("");
  const [blockReason, setBlockReason] = useState("");
  const [addingBlock, setAddingBlock] = useState(false);

  const visibleBlocks = useMemo(
    () => blocks.filter((b) => (showTrashBlocks ? Boolean(b.deletedAt) : !b.deletedAt)),
    [blocks, showTrashBlocks],
  );

  async function handleAddBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateFormOnSubmit(event.currentTarget)) return;
    setAddingBlock(true);
    try {
      const response = await fetch("/api/admin/booking/blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startsAt: new Date(blockStart).toISOString(),
          endsAt: new Date(blockEnd).toISOString(),
          reason: blockReason.trim(),
        }),
      });
      const data = (await response.json()) as {
        readonly block?: AvailabilityBlockRecord;
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok || !data.block) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "errors.generic"),
        });
        return;
      }
      setBlocks((prev) => [
        ...prev,
        {
          id: data.block!.id,
          startsAt:
            data.block!.startsAt instanceof Date
              ? data.block!.startsAt.toISOString()
              : String(data.block!.startsAt),
          endsAt:
            data.block!.endsAt instanceof Date
              ? data.block!.endsAt.toISOString()
              : String(data.block!.endsAt),
          reason: data.block!.reason,
        },
      ]);
      setBlockStart("");
      setBlockEnd("");
      setBlockReason("");
      pushToast({ tone: "success", title: t("booking.blockAddedSuccess") });
    } catch {
      pushToast({ tone: "error", title: t("errors.generic") });
    } finally {
      setAddingBlock(false);
    }
  }

  async function handleDeleteBlock(blockId: string) {
    const response = await fetch(`/api/admin/booking/blocks/${blockId}`, { method: "DELETE" });
    if (response.ok) {
      setBlocks((prev) => prev.filter((b) => b.id !== blockId));
      pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
    } else {
      pushToast({ tone: "error", title: t("errors.generic") });
    }
  }


  return (
        <section className="jp-bento-card overflow-hidden">
          <div className="flex items-center justify-end border-b border-[var(--admin-border)] px-5 py-3">
            <AdminTrashToggle
              showingTrash={showTrashBlocks}
              loading={loadingTrashBlocks}
              onToggle={() => void onToggleTrash()}
            />
          </div>

          {!showTrashBlocks ? (
            <form
              noValidate
              onSubmit={(e) => void handleAddBlock(e)}
              className="grid grid-cols-1 items-end gap-3 border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/60 p-5 md:grid-cols-4"
            >
              <div className="flex flex-col gap-1">
                <label htmlFor="block-start" className="text-meta font-medium text-[var(--color-primary)]">
                  {t("booking.blockStartLabel")}
                </label>
                <input
                  id="block-start"
                  type="datetime-local"
                  required
                  value={blockStart}
                  onChange={(e) => setBlockStart(e.target.value)}
                  className="jp-input tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="block-end" className="text-meta font-medium text-[var(--color-primary)]">
                  {t("booking.blockEndLabel")}
                </label>
                <input
                  id="block-end"
                  type="datetime-local"
                  required
                  value={blockEnd}
                  onChange={(e) => setBlockEnd(e.target.value)}
                  className="jp-input tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="block-reason" className="text-meta font-medium text-[var(--color-primary)]">
                  {t("booking.blockReasonLabel")}
                </label>
                <input
                  id="block-reason"
                  type="text"
                  required
                  minLength={3}
                  maxLength={200}
                  value={blockReason}
                  onChange={(e) => setBlockReason(e.target.value)}
                  className="jp-input"
                />
              </div>
              <Button type="submit" disabled={addingBlock} className="min-h-control-lg">
                {t("booking.addBlockCta")}
              </Button>
            </form>
          ) : null}

          {visibleBlocks.length === 0 ? (
            <EmptyStateCard
              icon={<Calendar className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={
                showTrashBlocks
                  ? t("adminStudio.trash.emptyTrashTitle")
                  : t("booking.noAdminBookings")
              }
              description={
                showTrashBlocks
                  ? t("adminStudio.trash.emptyTrashBody")
                  : t("adminStudio.dashboard.scheduleEmptyBody")
              }
            />
          ) : (
            <ul className="divide-y divide-[var(--color-hairline)]">
              {visibleBlocks.map((block) => (
                <li
                  key={block.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-body"
                >
                  <span>
                    <strong>{block.reason}</strong> ·{" "}
                    {formatBookingDateTime(
                      new Date(block.startsAt),
                      new Date(block.endsAt),
                      "America/Sao_Paulo",
                      locale,
                    ).fullLabel}
                  </span>
                  {block.deletedAt ? (
                    <AdminRestoreButton
                      itemLabel={block.reason}
                      loading={restoringId === block.id}
                      onRestore={() => void onRestore("AVAILABILITY_BLOCK", block.id)}
                    />
                  ) : (
                    <ConfirmInlineAction
                      triggerLabel={t("booking.removeCta")}
                      triggerSrSuffix={block.reason}
                      confirmMessage={t("adminStudio.confirmRemoveBlockMessage")}
                      confirmLabel={t("adminStudio.confirmDeleteCta")}
                      cancelLabel={t("adminStudio.cancelCta")}
                      onConfirm={() => handleDeleteBlock(block.id)}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
  );
}
