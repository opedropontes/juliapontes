import type { SupportedLocale } from "@/domain/identity/types";

/**
 * Etapa configurável do funil de leads (coluna do kanban em `/admin/comercial/leads`).
 * `isWon` marca a etapa de cliente convertido e `isLost` a de lead perdido.
 */
export interface LeadStageRecord {
  readonly id: string;
  readonly name: string;
  readonly position: number;
  readonly isWon: boolean;
  readonly isLost: boolean;
  readonly color: string | null;
  readonly createdAt: string;
}

/**
 * Lead comercial exibido no kanban (posição manual dentro da etapa).
 */
export interface LeadRecord {
  readonly id: string;
  readonly stageId: string;
  readonly position: number;
  readonly name: string;
  readonly email: string | null;
  readonly phone: string | null;
  readonly locale: SupportedLocale;
  readonly source: string | null;
  readonly statusNote: string | null;
  readonly convertedUserId: string | null;
  readonly convertedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly notesCount: number;
}

/**
 * Anotação do histórico de conversas de um lead (`lead_notes`).
 */
export interface LeadNoteRecord {
  readonly id: string;
  readonly leadId: string;
  readonly authorUserId: string | null;
  readonly authorName: string | null;
  readonly body: string;
  readonly createdAt: string;
}

/**
 * Lead com o histórico completo de anotações (drawer do kanban).
 */
export interface LeadDetailRecord extends LeadRecord {
  readonly notes: readonly LeadNoteRecord[];
}

/**
 * Quadro completo do kanban de leads: colunas (etapas) e cards (leads ativos).
 */
export interface LeadsBoardRecord {
  readonly stages: readonly LeadStageRecord[];
  readonly leads: readonly LeadRecord[];
}
