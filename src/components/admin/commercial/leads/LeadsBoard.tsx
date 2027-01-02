"use client";

import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Pencil,
  Plus,
  Trash2,
  User,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { AdminActionButton, ConfirmInlineAction } from "@/components/admin/ui";
import type { LeadRecord, LeadStageRecord } from "@/domain/leads/types";

/** Dados editáveis de uma etapa do funil (nome, cor e marcadores ganha/perdido). */
export interface StageUpdateInput {
  readonly name: string;
  readonly color: string | null;
  readonly isWon: boolean;
  readonly isLost: boolean;
}

export interface LeadsBoardProps {
  readonly stages: readonly LeadStageRecord[];
  readonly leads: readonly LeadRecord[];
  readonly busyStageId: string | null;
  readonly busyLeadId: string | null;
  readonly onMoveLead: (leadId: string, stageId: string, position?: number) => void | Promise<void>;
  readonly onOpenLead: (lead: LeadRecord) => void | Promise<void>;
  readonly onMoveStage: (stageId: string, direction: -1 | 1) => void | Promise<void>;
  readonly onDeleteStage: (stageId: string) => void | Promise<void>;
  readonly onUpdateStage: (stageId: string, input: StageUpdateInput) => void | Promise<void>;
  readonly onNewLead: (stageId: string) => void;
}

/**
 * Quadro do kanban de leads: uma coluna por etapa (`lead_stages`) e cards por lead, com
 * mover entre etapas (select acessível), reordenar dentro da etapa (botões subir/descer) e
 * controles de coluna (editar, reordenar, excluir). A rolagem horizontal fica contida no
 * quadro (`relative` + `overflow-x-auto` + `overscroll-x-contain`): os `.visually-hidden`
 * absolutos dos cards ficam presos a esta região e a página nunca estoura em X (#143).
 *
 * @param props Etapas, leads, estado de ocupação e handlers do cliente pai.
 * @returns Grade horizontal acessível de colunas responsivas (mínimo 240px, `1fr` quando sobra
 *   espaço) com `<section aria-label>` por coluna.
 * @throws Nunca lança — ações assíncronas são tratadas pelo cliente pai.
 * @example
 * <LeadsBoard stages={stages} leads={leads} busyStageId={null} busyLeadId={null} onMoveLead={…} />
 */
export function LeadsBoard({
  stages,
  leads,
  busyStageId,
  busyLeadId,
  onMoveLead,
  onOpenLead,
  onMoveStage,
  onDeleteStage,
  onUpdateStage,
  onNewLead,
}: LeadsBoardProps) {
  const t = useTranslations();
  const [editingStageId, setEditingStageId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState("");
  const [editWon, setEditWon] = useState(false);
  const [editLost, setEditLost] = useState(false);

  function startEditStage(stage: LeadStageRecord): void {
    setEditingStageId(stage.id);
    setEditName(stage.name);
    setEditColor(stage.color ?? "");
    setEditWon(stage.isWon);
    setEditLost(stage.isLost);
  }

  function cancelEditStage(): void {
    setEditingStageId(null);
  }

  async function saveEditStage(stageId: string): Promise<void> {
    await onUpdateStage(stageId, {
      name: editName.trim(),
      color: editColor.trim().length > 0 ? editColor.trim() : null,
      isWon: editWon,
      isLost: editLost,
    });
    setEditingStageId(null);
  }

  const leadsByStage = new Map<string, LeadRecord[]>();
  for (const stage of stages) leadsByStage.set(stage.id, []);
  for (const lead of leads) {
    const bucket = leadsByStage.get(lead.stageId);
    if (bucket) bucket.push(lead);
  }

  return (
    <div
      role="region"
      aria-label={t("adminStudio.leads.boardAriaLabel")}
      className="relative grid auto-cols-[minmax(240px,1fr)] grid-flow-col gap-4 overflow-x-auto overscroll-x-contain pb-2"
    >
      {stages.map((stage, stageIndex) => {
        const stageLeads = (leadsByStage.get(stage.id) ?? []).slice().sort((a, b) => a.position - b.position);
        const editing = editingStageId === stage.id;
        const stageBusy = busyStageId === stage.id;
        return (
          <section
            key={stage.id}
            aria-label={stage.name}
            className="flex min-w-0 flex-col gap-3 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/40 p-3"
          >
            <header className="space-y-2 border-b border-[var(--admin-border)] pb-2">
              {editing ? (
                <div className="space-y-2">
                  <label className="block text-meta font-medium text-[var(--admin-text)]">
                    <span>{t("adminStudio.leads.stageNameLabel")}</span>
                    <input
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                      placeholder={t("adminStudio.leads.stageNamePlaceholder")}
                      className="mt-1 w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2 py-1.5 text-meta text-[var(--admin-text)]"
                    />
                  </label>
                  <label className="block text-meta font-medium text-[var(--admin-text)]">
                    <span>{t("adminStudio.leads.stageColorLabel")}</span>
                    <input
                      value={editColor}
                      onChange={(event) => setEditColor(event.target.value)}
                      placeholder={t("adminStudio.leads.stageColorPlaceholder")}
                      className="mt-1 w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2 py-1.5 text-meta text-[var(--admin-text)]"
                    />
                  </label>
                  <div className="flex flex-wrap gap-3">
                    <label className="inline-flex items-center gap-2 text-meta text-[var(--admin-text)]">
                      <input
                        type="checkbox"
                        checked={editWon}
                        className="h-6 w-6"
                        onChange={(event) => {
                          setEditWon(event.target.checked);
                          if (event.target.checked) setEditLost(false);
                        }}
                      />
                      <span>{t("adminStudio.leads.stageWonLabel")}</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-meta text-[var(--admin-text)]">
                      <input
                        type="checkbox"
                        checked={editLost}
                        className="h-6 w-6"
                        onChange={(event) => {
                          setEditLost(event.target.checked);
                          if (event.target.checked) setEditWon(false);
                        }}
                      />
                      <span>{t("adminStudio.leads.stageLostLabel")}</span>
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <AdminActionButton
                      type="button"
                      variant="primary"
                      icon={<Pencil className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />}
                      label={t("adminStudio.leads.renameStageSave")}
                      tooltip={t("adminStudio.leads.renameStageSave")}
                      disabled={stageBusy || editName.trim().length === 0}
                      onClick={() => {
                        void saveEditStage(stage.id);
                      }}
                    />
                    <AdminActionButton
                      type="button"
                      variant="ghost"
                      icon={<span aria-hidden="true">×</span>}
                      label={t("adminStudio.cancelCta")}
                      tooltip={t("adminStudio.cancelCta")}
                      onClick={cancelEditStage}
                    />
                  </div>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    {stage.color ? (
                      <span
                        aria-hidden="true"
                        className="inline-block h-3 w-3 shrink-0 rounded-pill"
                        style={{ backgroundColor: stage.color }}
                      />
                    ) : null}
                    <h2 className="truncate text-block font-semibold text-[var(--admin-text)]">
                      {stage.name}
                    </h2>
                    <span className="rounded-pill bg-[var(--admin-accent-soft)] px-2 py-1 text-meta text-[var(--admin-accent)]">
                      {stageLeads.length}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label={`${t("adminStudio.leads.moveStageLeft")}: ${stage.name}`}
                      title={t("adminStudio.leads.moveStageLeft")}
                      disabled={stageIndex === 0 || busyStageId !== null}
                      onClick={() => {
                        void onMoveStage(stage.id, -1);
                      }}
                      className="inline-flex min-h-control-md min-w-control-md cursor-pointer items-center justify-center rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] disabled:cursor-not-allowed disabled:opacity-55"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`${t("adminStudio.leads.moveStageRight")}: ${stage.name}`}
                      title={t("adminStudio.leads.moveStageRight")}
                      disabled={stageIndex === stages.length - 1 || busyStageId !== null}
                      onClick={() => {
                        void onMoveStage(stage.id, 1);
                      }}
                      className="inline-flex min-h-control-md min-w-control-md cursor-pointer items-center justify-center rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] disabled:cursor-not-allowed disabled:opacity-55"
                    >
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`${t("adminStudio.leads.editStageCta")}: ${stage.name}`}
                      title={t("adminStudio.leads.editStageCta")}
                      onClick={() => startEditStage(stage)}
                      className="inline-flex min-h-control-md min-w-control-md cursor-pointer items-center justify-center rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)]"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </header>

            <div className="flex flex-1 flex-col gap-2">
              {stageLeads.length === 0 ? (
                <p className="text-meta text-[var(--admin-text-muted)]">
                  {t("adminStudio.leads.emptyStage")}
                </p>
              ) : (
                stageLeads.map((lead, leadIndex) => (
                  <article
                    key={lead.id}
                    className="space-y-2 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void onOpenLead(lead);
                        }}
                        aria-label={t("adminStudio.leads.openLeadLabel", { name: lead.name })}
                        className="truncate text-left text-meta font-semibold text-[var(--admin-text)] underline-offset-2 hover:underline"
                      >
                        {lead.name}
                      </button>
                      {lead.convertedUserId ? (
                        <span className="shrink-0 rounded-pill bg-[var(--admin-positive-soft)] px-2 py-1 text-meta text-[var(--admin-text)]">
                          {t("adminStudio.leads.convertedBadge")}
                        </span>
                      ) : null}
                    </div>
                    {lead.source ? (
                      <p className="text-meta text-[var(--admin-text-muted)]">{lead.source}</p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="min-w-0 flex-1 text-meta text-[var(--admin-text)]">
                        <span className="visually-hidden">
                          {t("adminStudio.leads.moveStageSelectLabel", { name: lead.name })}
                        </span>
                        <select
                          value={lead.stageId}
                          disabled={busyLeadId === lead.id}
                          onChange={(event) => {
                            void onMoveLead(lead.id, event.target.value);
                          }}
                          className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2 py-1 text-meta text-[var(--admin-text)]"
                        >
                          {stages.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        aria-label={t("adminStudio.leads.moveUpLabel", { name: lead.name })}
                        title={t("adminStudio.leads.moveUpLabel", { name: lead.name })}
                        disabled={leadIndex === 0 || busyLeadId === lead.id}
                        onClick={() => {
                          void onMoveLead(lead.id, lead.stageId, leadIndex - 1);
                        }}
                        className="inline-flex min-h-control-md min-w-control-md cursor-pointer items-center justify-center rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={t("adminStudio.leads.moveDownLabel", { name: lead.name })}
                        title={t("adminStudio.leads.moveDownLabel", { name: lead.name })}
                        disabled={leadIndex === stageLeads.length - 1 || busyLeadId === lead.id}
                        onClick={() => {
                          void onMoveLead(lead.id, lead.stageId, leadIndex + 1);
                        }}
                        className="inline-flex min-h-control-md min-w-control-md cursor-pointer items-center justify-center rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)] disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[var(--admin-border)] pt-2">
              <AdminActionButton
                type="button"
                variant="outline"
                icon={<Plus className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />}
                label={t("adminStudio.leads.newLeadCta")}
                tooltip={t("adminStudio.leads.newLeadCta")}
                onClick={() => onNewLead(stage.id)}
              />
              <ConfirmInlineAction
                triggerLabel={t("adminStudio.leads.deleteStageCta")}
                triggerTooltip={`${t("adminStudio.leads.deleteStageCta")}: ${stage.name}`}
                triggerIcon={<Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />}
                triggerSrSuffix={stage.name}
                confirmMessage={`${t("adminStudio.leads.deleteStageCta")}: ${stage.name}`}
                confirmLabel={t("adminStudio.confirmDeleteCta")}
                cancelLabel={t("adminStudio.cancelCta")}
                loading={stageBusy}
                onConfirm={() => {
                  void onDeleteStage(stage.id);
                }}
              />
            </div>
          </section>
        );
      })}

      {stages.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-[var(--admin-border)] p-8 text-center">
          <User className="h-5 w-5 text-[var(--admin-text-muted)]" strokeWidth={1.6} aria-hidden="true" />
          <p className="text-meta text-[var(--admin-text-muted)]">
            {t("adminStudio.leads.emptyBoard")}
          </p>
        </div>
      ) : null}
    </div>
  );
}
