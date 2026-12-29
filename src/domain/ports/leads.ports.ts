import type { SupportedLocale } from "@/domain/identity/types";
import type { LeadNoteRecord, LeadRecord, LeadStageRecord } from "@/domain/leads/types";

/** Entrada do repositório para criar uma etapa do funil de leads. */
export interface CreateLeadStageRepoInput {
  readonly id: string;
  readonly name: string;
  readonly color: string | null;
  readonly isWon: boolean;
  readonly isLost: boolean;
  readonly now: Date;
}

/** Entrada do repositório para atualizar uma etapa (campos ausentes permanecem). */
export interface UpdateLeadStageRepoInput {
  readonly id: string;
  readonly name?: string;
  readonly color?: string | null;
  readonly isWon?: boolean;
  readonly isLost?: boolean;
}

/** Entrada do repositório para criar um lead (`stageId: null` → primeira etapa). */
export interface CreateLeadRepoInput {
  readonly id: string;
  readonly stageId: string | null;
  readonly name: string;
  readonly email: string | null;
  readonly phone: string | null;
  readonly locale: SupportedLocale;
  readonly source: string | null;
  readonly statusNote: string | null;
  readonly now: Date;
}

/**
 * Entrada do repositório para atualizar/mover um lead. `stageId`/`position` ausentes mantêm a
 * posição atual; `stageId` sem `position` anexa ao fim da etapa de destino; `position` é o índice
 * final (0-based) dentro da etapa de destino, com renumeração transacional das etapas afetadas.
 */
export interface UpdateLeadRepoInput {
  readonly id: string;
  readonly name?: string;
  readonly email?: string | null;
  readonly phone?: string | null;
  readonly locale?: SupportedLocale;
  readonly source?: string | null;
  readonly statusNote?: string | null;
  readonly stageId?: string;
  readonly position?: number;
  readonly now: Date;
}

/** Entrada do repositório para registrar uma anotação no histórico do lead. */
export interface AddLeadNoteRepoInput {
  readonly id: string;
  readonly leadId: string;
  readonly authorUserId: string | null;
  readonly body: string;
  readonly now: Date;
}

/** Resultado da exclusão de uma etapa do funil. */
export type DeleteLeadStageResult = "deleted" | "not_found" | "has_leads";

/**
 * Porta de persistência do kanban de leads (etapas configuráveis, leads, anotações e conversão).
 */
export interface LeadsRepositoryPort {
  listStages(): Promise<readonly LeadStageRecord[]>;
  findStage(stageId: string): Promise<LeadStageRecord | null>;
  createStage(input: CreateLeadStageRepoInput): Promise<LeadStageRecord>;
  updateStage(input: UpdateLeadStageRepoInput): Promise<LeadStageRecord | null>;
  deleteStage(stageId: string): Promise<DeleteLeadStageResult>;
  reorderStages(stageIds: readonly string[]): Promise<readonly LeadStageRecord[] | null>;
  listLeads(): Promise<readonly LeadRecord[]>;
  getLead(leadId: string): Promise<LeadRecord | null>;
  /** Cria o lead no fim da etapa; `null` quando a etapa (ou o funil) não existe mais. */
  createLead(input: CreateLeadRepoInput): Promise<LeadRecord | null>;
  updateLead(input: UpdateLeadRepoInput): Promise<LeadRecord | null>;
  deleteLead(leadId: string, now: Date): Promise<boolean>;
  listNotes(leadId: string): Promise<readonly LeadNoteRecord[]>;
  addNote(input: AddLeadNoteRepoInput): Promise<LeadNoteRecord>;
  /**
   * Marca o lead como convertido (`converted_user_id`/`converted_at`) e o move para a primeira
   * etapa `isWon` (por `position`), anexando ao fim dela; sem etapa ganha, mantém a etapa atual.
   */
  markConverted(id: string, convertedUserId: string, now: Date): Promise<LeadRecord | null>;
}
