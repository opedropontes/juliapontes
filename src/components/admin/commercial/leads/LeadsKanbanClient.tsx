"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useId, useState, type FormEvent } from "react";
import { AdminActionButton, useAdminApi, useAdminToast } from "@/components/admin/ui";
import type { LeadDetailRecord, LeadNoteRecord, LeadRecord, LeadStageRecord } from "@/domain/leads/types";
import { LeadDrawer } from "./LeadDrawer";
import { LeadsBoard, type StageUpdateInput } from "./LeadsBoard";
import { NewLeadForm, type NewLeadInput } from "./NewLeadForm";

export interface LeadsKanbanClientProps {
  readonly initialStages: readonly LeadStageRecord[];
  readonly initialLeads: readonly LeadRecord[];
}

/**
 * Cliente do kanban de leads (`/admin/comercial/leads`): mantém etapas e leads em estado,
 * chama as rotas `/api/admin/leads*` e `/api/admin/lead-stages*` e coordena o formulário de
 * novo lead, os controles do quadro e o drawer de detalhe.
 *
 * @param props Etapas e leads pré-carregados no Server Component.
 * @returns Toolbar (novo lead/etapa), quadro do kanban e drawer.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <LeadsKanbanClient initialStages={stages} initialLeads={leads} />
 */
export function LeadsKanbanClient({
  initialStages,
  initialLeads,
}: LeadsKanbanClientProps) {
  const t = useTranslations();
  const api = useAdminApi();
  const { pushToast } = useAdminToast();
  const uid = useId();

  const [stages, setStages] = useState<readonly LeadStageRecord[]>(initialStages);
  const [leads, setLeads] = useState<readonly LeadRecord[]>(initialLeads);
  const [showNewLead, setShowNewLead] = useState(false);
  const [newLeadStageId, setNewLeadStageId] = useState("");
  const [savingLead, setSavingLead] = useState(false);
  const [showNewStage, setShowNewStage] = useState(false);
  const [newStageName, setNewStageName] = useState("");
  const [savingStage, setSavingStage] = useState(false);
  const [busyStageId, setBusyStageId] = useState<string | null>(null);
  const [busyLeadId, setBusyLeadId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerDetail, setDrawerDetail] = useState<LeadDetailRecord | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [converting, setConverting] = useState(false);
  const [deletingLead, setDeletingLead] = useState(false);

  const refresh = useCallback(async (): Promise<void> => {
    const [stagesRes, leadsRes] = await Promise.all([
      api.request<{ stages: readonly LeadStageRecord[] }>("/api/admin/lead-stages"),
      api.request<{ leads: readonly LeadRecord[] }>("/api/admin/leads"),
    ]);
    if (!stagesRes.ok) {
      api.errorToast(stagesRes);
      return;
    }
    if (!leadsRes.ok) {
      api.errorToast(leadsRes);
      return;
    }
    setStages(stagesRes.data?.stages ?? []);
    setLeads(leadsRes.data?.leads ?? []);
  }, [api]);

  async function handleCreateStage(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const name = newStageName.trim();
    if (name.length === 0) return;
    setSavingStage(true);
    try {
      const res = await api.request("/api/admin/lead-stages", {
        method: "POST",
        body: { name },
      });
      if (!res.ok) return api.errorToast(res);
      setNewStageName("");
      setShowNewStage(false);
      await refresh();
    } finally {
      setSavingStage(false);
    }
  }

  async function handleUpdateStage(stageId: string, input: StageUpdateInput): Promise<void> {
    setBusyStageId(stageId);
    try {
      const res = await api.request(`/api/admin/lead-stages/${stageId}`, {
        method: "PATCH",
        body: input,
      });
      if (!res.ok) return api.errorToast(res);
      await refresh();
    } finally {
      setBusyStageId(null);
    }
  }

  async function handleDeleteStage(stageId: string): Promise<void> {
    setBusyStageId(stageId);
    try {
      const res = await api.request(`/api/admin/lead-stages/${stageId}`, { method: "DELETE" });
      if (!res.ok) return api.errorToast(res);
      await refresh();
    } finally {
      setBusyStageId(null);
    }
  }

  async function handleMoveStage(stageId: string, direction: -1 | 1): Promise<void> {
    const index = stages.findIndex((stage) => stage.id === stageId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= stages.length) return;
    const next = [...stages];
    const current = next[index]!;
    next[index] = next[target]!;
    next[target] = current;
    setBusyStageId(stageId);
    try {
      const res = await api.request<{ stages: readonly LeadStageRecord[] }>(
        "/api/admin/lead-stages/reorder",
        { method: "POST", body: { stageIds: next.map((stage) => stage.id) } },
      );
      if (!res.ok) return api.errorToast(res);
      if (res.data?.stages) setStages(res.data.stages);
      else await refresh();
    } finally {
      setBusyStageId(null);
    }
  }

  async function handleCreateLead(input: NewLeadInput): Promise<void> {
    setSavingLead(true);
    try {
      const res = await api.request("/api/admin/leads", { method: "POST", body: input });
      if (!res.ok) return api.errorToast(res);
      setShowNewLead(false);
      await refresh();
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
    } finally {
      setSavingLead(false);
    }
  }

  async function handleMoveLead(leadId: string, stageId: string, position?: number): Promise<void> {
    setBusyLeadId(leadId);
    try {
      const res = await api.request(`/api/admin/leads/${leadId}`, {
        method: "PATCH",
        body: { stageId, ...(position !== undefined ? { position } : {}) },
      });
      if (!res.ok) return api.errorToast(res);
      await refresh();
    } finally {
      setBusyLeadId(null);
    }
  }

  async function handleOpenLead(lead: LeadRecord): Promise<void> {
    setDrawerOpen(true);
    setDrawerDetail(null);
    setDrawerLoading(true);
    try {
      const res = await api.request<{ lead: LeadDetailRecord }>(`/api/admin/leads/${lead.id}`);
      if (!res.ok) {
        api.errorToast(res);
        setDrawerOpen(false);
        return;
      }
      setDrawerDetail(res.data?.lead ?? null);
    } finally {
      setDrawerLoading(false);
    }
  }

  async function handleAddNote(body: string): Promise<void> {
    if (!drawerDetail) return;
    setSavingNote(true);
    try {
      const res = await api.request<{ note: LeadNoteRecord }>(
        `/api/admin/leads/${drawerDetail.id}/notes`,
        { method: "POST", body: { body } },
      );
      if (!res.ok) return api.errorToast(res);
      const note = res.data?.note;
      if (note) {
        setDrawerDetail({
          ...drawerDetail,
          notes: [...drawerDetail.notes, note],
          notesCount: drawerDetail.notesCount + 1,
        });
      }
      await refresh();
    } finally {
      setSavingNote(false);
    }
  }

  async function handleConvert(cpf: string): Promise<void> {
    if (!drawerDetail) return;
    setConverting(true);
    try {
      const res = await api.request<{ lead: LeadRecord }>(
        `/api/admin/leads/${drawerDetail.id}/convert`,
        { method: "POST", body: { cpf } },
      );
      if (!res.ok) return api.errorToast(res);
      const updated = res.data?.lead;
      if (updated) setDrawerDetail({ ...drawerDetail, ...updated });
      await refresh();
      pushToast({ tone: "success", title: t("adminStudio.leads.convertSuccess") });
    } finally {
      setConverting(false);
    }
  }

  async function handleDeleteLead(): Promise<void> {
    if (!drawerDetail) return;
    setDeletingLead(true);
    try {
      const res = await api.request(`/api/admin/leads/${drawerDetail.id}`, { method: "DELETE" });
      if (!res.ok) return api.errorToast(res);
      setDrawerOpen(false);
      setDrawerDetail(null);
      await refresh();
      pushToast({ tone: "success", title: t("adminStudio.deletedSuccess") });
    } finally {
      setDeletingLead(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <AdminActionButton
          type="button"
          variant="primary"
          icon={<Plus className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />}
          label={t("adminStudio.leads.newLeadCta")}
          tooltip={t("adminStudio.leads.newLeadCta")}
          disabled={stages.length === 0}
          onClick={() => {
            setNewLeadStageId(stages[0]?.id ?? "");
            setShowNewLead(true);
          }}
        />
        <AdminActionButton
          type="button"
          variant="outline"
          icon={<Plus className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />}
          label={t("adminStudio.leads.newStageCta")}
          tooltip={t("adminStudio.leads.newStageCta")}
          onClick={() => setShowNewStage((value) => !value)}
        />
      </div>

      {showNewStage ? (
        <form
          onSubmit={(event) => {
            void handleCreateStage(event);
          }}
          className="flex flex-wrap items-end gap-2 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4"
        >
          <label htmlFor={`${uid}-stage-name`} className="min-w-[220px] flex-1 space-y-1 text-meta font-medium text-[var(--admin-text)]">
            <span>{t("adminStudio.leads.stageNameLabel")}</span>
            <input
              id={`${uid}-stage-name`}
              value={newStageName}
              onChange={(event) => setNewStageName(event.target.value)}
              placeholder={t("adminStudio.leads.stageNamePlaceholder")}
              className="w-full rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-2 text-meta text-[var(--admin-text)]"
            />
          </label>
          <AdminActionButton
            type="submit"
            variant="primary"
            icon={<Plus className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />}
            label={savingStage ? t("adminStudio.savingCta") : t("adminStudio.leads.newStageCta")}
            tooltip={t("adminStudio.leads.newStageCta")}
            disabled={savingStage || newStageName.trim().length === 0}
          />
          <AdminActionButton
            type="button"
            variant="ghost"
            icon={<span aria-hidden="true">×</span>}
            label={t("adminStudio.cancelCta")}
            tooltip={t("adminStudio.cancelCta")}
            onClick={() => {
              setShowNewStage(false);
              setNewStageName("");
            }}
          />
        </form>
      ) : null}

      {showNewLead ? (
        <NewLeadForm
          stages={stages}
          initialStageId={newLeadStageId || (stages[0]?.id ?? "")}
          saving={savingLead}
          onSubmit={handleCreateLead}
          onCancel={() => setShowNewLead(false)}
        />
      ) : null}

      <LeadsBoard
        stages={stages}
        leads={leads}
        busyStageId={busyStageId}
        busyLeadId={busyLeadId}
        onMoveLead={handleMoveLead}
        onOpenLead={handleOpenLead}
        onMoveStage={handleMoveStage}
        onDeleteStage={handleDeleteStage}
        onUpdateStage={handleUpdateStage}
        onNewLead={(stageId) => {
          setNewLeadStageId(stageId);
          setShowNewLead(true);
        }}
      />

      <LeadDrawer
        open={drawerOpen}
        loading={drawerLoading}
        detail={drawerDetail}
        stages={stages}
        savingNote={savingNote}
        converting={converting}
        deleting={deletingLead}
        onClose={() => setDrawerOpen(false)}
        onAddNote={handleAddNote}
        onConvert={handleConvert}
        onDelete={handleDeleteLead}
      />
    </div>
  );
}
