import type {
  ConvertLeadInput,
  CreateLeadInput,
  CreateLeadNoteInput,
  CreateLeadStageInput,
  ReorderLeadStagesInput,
  UpdateLeadInput,
  UpdateLeadStageInput,
} from "@/application/contracts/leads.contracts";
import type { RequestContext } from "@/application/identity/identity.service";
import type { AdminClientRecord } from "@/domain/admin/types";
import { assertPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor, SupportedLocale } from "@/domain/identity/types";
import type {
  LeadDetailRecord,
  LeadNoteRecord,
  LeadRecord,
  LeadStageRecord,
  LeadsBoardRecord,
} from "@/domain/leads/types";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { LeadsRepositoryPort } from "@/domain/ports/leads.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";

/**
 * Dependência mínima do fluxo de Clientes usada na conversão de lead em cliente/aluno
 * (`AdminService` a satisfaz estruturalmente; mantém o serviço de leads desacoplado).
 */
export interface LeadClientCreatorPort {
  createClient(
    actor: AuthenticatedActor | null,
    input: {
      readonly name: string;
      readonly email: string;
      readonly phone?: string | null;
      readonly cpf: string;
      readonly locale: SupportedLocale;
    },
    ctx: RequestContext,
  ): Promise<Result<AdminClientRecord, AppError>>;
}

/** Dependências do `LeadsService` (porta de persistência, relógio e fluxo de Clientes). */
export interface LeadsServiceDeps {
  readonly repo: LeadsRepositoryPort;
  readonly clock: ClockPort;
  readonly clientCreator: LeadClientCreatorPort;
}

/** Resultado da conversão de um lead em cliente/aluno. */
export interface LeadConversionRecord {
  readonly lead: LeadRecord;
  readonly client: AdminClientRecord;
}

const NOT_FOUND_KEY = "adminStudio.errors.notFound";

/**
 * Casos de uso do Comercial — kanban de leads (Estúdio IA v2, Fase 4 — `juliapontes#111`):
 * etapas configuráveis do funil (`lead_stages`), CRUD de leads com posição manual
 * (`stageId` + `position`), histórico de anotações (`lead_notes`) e conversão do lead em
 * cliente/aluno pelo fluxo de Clientes (`clients:manage`).
 *
 * Todas as operações exigem `commercial:manage_leads` (`ADMIN` + 2FA); a conversão delega
 * ao fluxo de Clientes, que revalida `clients:manage` e o CPF.
 */
export class LeadsService {
  constructor(private readonly deps: LeadsServiceDeps) {}

  /**
   * Quadro completo do kanban (etapas ordenadas + leads ativos ordenados por etapa/posição).
   *
   * @param actor Ator autenticado; exige `commercial:manage_leads`.
   * @returns `{ stages, leads }` ou erro de RBAC/2FA.
   * @throws Nunca lança — falhas de RBAC voltam como `err`; erros de banco propagam.
   * @example
   * const board = await leadsService.getBoard(admin2fa);
   */
  async getBoard(actor: AuthenticatedActor | null): Promise<Result<LeadsBoardRecord, AppError>> {
    const auth = assertPermission(actor, "commercial:manage_leads");
    if (!auth.ok) return auth;
    const [stages, leads] = await Promise.all([
      this.deps.repo.listStages(),
      this.deps.repo.listLeads(),
    ]);
    return ok({ stages, leads });
  }

  /**
   * Lista as etapas do funil ordenadas por `position`.
   *
   * @param actor Ator autenticado; exige `commercial:manage_leads`.
   * @returns Etapas ordenadas.
   * @throws Nunca lança — falhas de RBAC voltam como `err`.
   * @example
   * const stages = await leadsService.listStages(admin2fa);
   */
  async listStages(
    actor: AuthenticatedActor | null,
  ): Promise<Result<readonly LeadStageRecord[], AppError>> {
    const auth = assertPermission(actor, "commercial:manage_leads");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listStages());
  }

  /**
   * Cria uma etapa no fim do funil (`position = max + 1`).
   *
   * @param actor Ator autenticado; exige `commercial:manage_leads`.
   * @param input Nome, cor opcional e marcadores `isWon`/`isLost` (exclusivos).
   * @returns Etapa criada.
   * @throws Nunca lança — falhas de RBAC voltam como `err`.
   * @example
   * await leadsService.createStage(admin2fa, { name: "Negociação", isWon: false, isLost: false });
   */
  async createStage(
    actor: AuthenticatedActor | null,
    input: CreateLeadStageInput,
  ): Promise<Result<LeadStageRecord, AppError>> {
    const auth = assertPermission(actor, "commercial:manage_leads");
    if (!auth.ok) return auth;
    const now = this.deps.clock.now();
    return ok(
      await this.deps.repo.createStage({
        id: generateUuidV7(now.getTime()),
        name: input.name,
        color: input.color ?? null,
        isWon: input.isWon,
        isLost: input.isLost,
        now,
      }),
    );
  }

  /**
   * Atualiza nome/cor/marcadores de uma etapa. `isWon: true` limpa `isLost` e vice-versa.
   *
   * @param actor Ator autenticado; exige `commercial:manage_leads`.
   * @param stageId Id da etapa.
   * @param input Campos a alterar (ao menos um; contrato garante).
   * @returns Etapa atualizada; `404 NOT_FOUND` quando a etapa não existe.
   * @throws Nunca lança — falhas de RBAC voltam como `err`.
   * @example
   * await leadsService.updateStage(admin2fa, stageId, { name: "Proposta enviada" });
   */
  async updateStage(
    actor: AuthenticatedActor | null,
    stageId: string,
    input: UpdateLeadStageInput,
  ): Promise<Result<LeadStageRecord, AppError>> {
    const auth = assertPermission(actor, "commercial:manage_leads");
    if (!auth.ok) return auth;
    let wantsWon = input.isWon;
    let wantsLost = input.isLost;
    if (wantsWon === true) wantsLost = false;
    if (wantsLost === true) wantsWon = false;
    const updated = await this.deps.repo.updateStage({
      id: stageId,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      ...(wantsWon !== undefined ? { isWon: wantsWon } : {}),
      ...(wantsLost !== undefined ? { isLost: wantsLost } : {}),
    });
    if (!updated) return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    return ok(updated);
  }

  /**
   * Exclui uma etapa sem leads ativos (leads soft-deleted são reaproveitados na primeira
   * etapa restante). Etapa com leads ativos → `409 VALIDATION_ERROR` (`stageHasLeads`).
   *
   * @param actor Ator autenticado; exige `commercial:manage_leads`.
   * @param stageId Id da etapa.
   * @returns `ok(undefined)` quando excluída.
   * @throws Nunca lança — falhas de RBAC voltam como `err`.
   * @example
   * await leadsService.deleteStage(admin2fa, stageId);
   */
  async deleteStage(
    actor: AuthenticatedActor | null,
    stageId: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "commercial:manage_leads");
    if (!auth.ok) return auth;
    const result = await this.deps.repo.deleteStage(stageId);
    if (result === "not_found") return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    if (result === "has_leads") {
      return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.leads.errors.stageHasLeads"));
    }
    return ok(undefined);
  }

  /**
   * Reordena as colunas do kanban: `stageIds` precisa ser uma permutação exata das etapas
   * existentes (qualquer divergência → `422 VALIDATION_ERROR` `reorderMismatch`).
   *
   * @param actor Ator autenticado; exige `commercial:manage_leads`.
   * @param input Lista completa de ids na nova ordem.
   * @returns Etapas já reordenadas.
   * @throws Nunca lança — falhas de RBAC voltam como `err`.
   * @example
   * await leadsService.reorderStages(admin2fa, { stageIds: [bId, aId] });
   */
  async reorderStages(
    actor: AuthenticatedActor | null,
    input: ReorderLeadStagesInput,
  ): Promise<Result<readonly LeadStageRecord[], AppError>> {
    const auth = assertPermission(actor, "commercial:manage_leads");
    if (!auth.ok) return auth;
    const current = await this.deps.repo.listStages();
    const currentIds = new Set(current.map((stage) => stage.id));
    const requested = new Set(input.stageIds);
    const matches =
      requested.size === input.stageIds.length &&
      currentIds.size === requested.size &&
      input.stageIds.every((id) => currentIds.has(id));
    if (!matches) {
      return err(
        createAppError("VALIDATION_ERROR", 422, "adminStudio.leads.errors.reorderMismatch"),
      );
    }
    const reordered = await this.deps.repo.reorderStages(input.stageIds);
    if (!reordered) {
      return err(
        createAppError("VALIDATION_ERROR", 422, "adminStudio.leads.errors.reorderMismatch"),
      );
    }
    return ok(reordered);
  }

  /**
   * Lista os leads ativos (ordenados por etapa e posição).
   *
   * @param actor Ator autenticado; exige `commercial:manage_leads`.
   * @returns Leads ativos.
   * @throws Nunca lança — falhas de RBAC voltam como `err`.
   * @example
   * const leads = await leadsService.listLeads(admin2fa);
   */
  async listLeads(
    actor: AuthenticatedActor | null,
  ): Promise<Result<readonly LeadRecord[], AppError>> {
    const auth = assertPermission(actor, "commercial:manage_leads");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listLeads());
  }

  /**
   * Detalhe do lead com o histórico completo de anotações (drawer do kanban).
   *
   * @param actor Ator autenticado; exige `commercial:manage_leads`.
   * @param leadId Id do lead.
   * @returns Lead + notas (`404 NOT_FOUND` quando ausente/excluído).
   * @throws Nunca lança — falhas de RBAC voltam como `err`.
   * @example
   * const detail = await leadsService.getLead(admin2fa, leadId);
   */
  async getLead(
    actor: AuthenticatedActor | null,
    leadId: string,
  ): Promise<Result<LeadDetailRecord, AppError>> {
    const auth = assertPermission(actor, "commercial:manage_leads");
    if (!auth.ok) return auth;
    const lead = await this.deps.repo.getLead(leadId);
    if (!lead) return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    const notes = await this.deps.repo.listNotes(leadId);
    return ok({ ...lead, notes });
  }

  /**
   * Cria um lead (anexado ao fim da etapa informada ou da primeira etapa do funil).
   *
   * @param actor Ator autenticado; exige `commercial:manage_leads`.
   * @param input Dados pessoais, `source`, `statusNote`, `locale` e etapa opcional.
   * @returns Lead criado; `422 VALIDATION_ERROR` quando `stageId` não existe ou não há etapas.
   * @throws Nunca lança — falhas de RBAC voltam como `err`.
   * @example
   * await leadsService.createLead(admin2fa, { name: "Maria", email: "maria@x.test", locale: "pt" });
   */
  async createLead(
    actor: AuthenticatedActor | null,
    input: CreateLeadInput,
  ): Promise<Result<LeadRecord, AppError>> {
    const auth = assertPermission(actor, "commercial:manage_leads");
    if (!auth.ok) return auth;
    if (input.stageId) {
      const stage = await this.deps.repo.findStage(input.stageId);
      if (!stage) {
        return err(
          createAppError("VALIDATION_ERROR", 422, "adminStudio.leads.errors.stageNotFound"),
        );
      }
    } else {
      const stages = await this.deps.repo.listStages();
      if (stages.length === 0) {
        return err(createAppError("VALIDATION_ERROR", 422, "adminStudio.leads.errors.noStages"));
      }
    }
    const now = this.deps.clock.now();
    const created = await this.deps.repo.createLead({
      id: generateUuidV7(now.getTime()),
      stageId: input.stageId ?? null,
      name: input.name,
      email: input.email ?? null,
      phone: input.phone ?? null,
      locale: input.locale,
      source: input.source ?? null,
      statusNote: input.statusNote ?? null,
      now,
    });
    if (!created) {
      return err(
        createAppError(
          "VALIDATION_ERROR",
          422,
          input.stageId ? "adminStudio.leads.errors.stageNotFound" : "adminStudio.leads.errors.noStages",
        ),
      );
    }
    return ok(created);
  }

  /**
   * Atualiza os dados do lead e/ou o move no kanban (`stageId` e `position` 0-based;
   * `stageId` sem `position` anexa ao fim da etapa de destino).
   *
   * @param actor Ator autenticado; exige `commercial:manage_leads`.
   * @param leadId Id do lead.
   * @param input Campos a alterar e/ou destino.
   * @returns Lead atualizado (`404 NOT_FOUND`; `422` etapa inexistente).
   * @throws Nunca lança — falhas de RBAC voltam como `err`.
   * @example
   * await leadsService.updateLead(admin2fa, leadId, { stageId, position: 0 });
   */
  async updateLead(
    actor: AuthenticatedActor | null,
    leadId: string,
    input: UpdateLeadInput,
  ): Promise<Result<LeadRecord, AppError>> {
    const auth = assertPermission(actor, "commercial:manage_leads");
    if (!auth.ok) return auth;
    if (input.stageId) {
      const stage = await this.deps.repo.findStage(input.stageId);
      if (!stage) {
        return err(
          createAppError("VALIDATION_ERROR", 422, "adminStudio.leads.errors.stageNotFound"),
        );
      }
    }
    const updated = await this.deps.repo.updateLead({
      id: leadId,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.locale !== undefined ? { locale: input.locale } : {}),
      ...(input.source !== undefined ? { source: input.source } : {}),
      ...(input.statusNote !== undefined ? { statusNote: input.statusNote } : {}),
      ...(input.stageId !== undefined ? { stageId: input.stageId } : {}),
      ...(input.position !== undefined ? { position: input.position } : {}),
      now: this.deps.clock.now(),
    });
    if (!updated) return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    return ok(updated);
  }

  /**
   * Exclui (soft delete) um lead.
   *
   * @param actor Ator autenticado; exige `commercial:manage_leads`.
   * @param leadId Id do lead.
   * @returns `ok(undefined)` (`404 NOT_FOUND` quando ausente).
   * @throws Nunca lança — falhas de RBAC voltam como `err`.
   * @example
   * await leadsService.deleteLead(admin2fa, leadId);
   */
  async deleteLead(
    actor: AuthenticatedActor | null,
    leadId: string,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "commercial:manage_leads");
    if (!auth.ok) return auth;
    const deleted = await this.deps.repo.deleteLead(leadId, this.deps.clock.now());
    if (!deleted) return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    return ok(undefined);
  }

  /**
   * Registra uma anotação no histórico do lead (autor = ator autenticado).
   *
   * @param actor Ator autenticado; exige `commercial:manage_leads`.
   * @param leadId Id do lead.
   * @param input Corpo da anotação (1..2000 caracteres).
   * @returns Anotação criada (`404 NOT_FOUND` quando o lead não existe).
   * @throws Nunca lança — falhas de RBAC voltam como `err`.
   * @example
   * await leadsService.addNote(admin2fa, leadId, { body: "Ligação: pediu proposta." });
   */
  async addNote(
    actor: AuthenticatedActor | null,
    leadId: string,
    input: CreateLeadNoteInput,
  ): Promise<Result<LeadNoteRecord, AppError>> {
    const auth = assertPermission(actor, "commercial:manage_leads");
    if (!auth.ok) return auth;
    const lead = await this.deps.repo.getLead(leadId);
    if (!lead) return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    const now = this.deps.clock.now();
    const note = await this.deps.repo.addNote({
      id: generateUuidV7(now.getTime()),
      leadId,
      authorUserId: auth.data.user.id,
      body: input.body,
      now,
    });
    return ok({ ...note, authorName: auth.data.user.name });
  }

  /**
   * Converte o lead em cliente/aluno pelo fluxo de Clientes (`clients:manage`): cria o
   * usuário com CPF (convite por e-mail), grava `converted_user_id`/`converted_at` e move o
   * lead para a primeira etapa `isWon` (quando existe). Lead já convertido → `409`.
   *
   * @param actor Ator autenticado; exige `commercial:manage_leads` e, via fluxo de Clientes, `clients:manage`.
   * @param leadId Id do lead.
   * @param input CPF do cliente (obrigatório no fluxo de Clientes).
   * @param ctx Contexto da requisição (auditoria/convite).
   * @returns `{ lead, client }` — lead convertido e cliente criado.
   * @throws Nunca lança — falhas de RBAC/CPF/e-mail propagam como `err`.
   * @example
   * await leadsService.convertLead(admin2fa, leadId, { cpf: "529.982.247-25" }, ctx);
   */
  async convertLead(
    actor: AuthenticatedActor | null,
    leadId: string,
    input: ConvertLeadInput,
    ctx: RequestContext,
  ): Promise<Result<LeadConversionRecord, AppError>> {
    const auth = assertPermission(actor, "commercial:manage_leads");
    if (!auth.ok) return auth;
    const lead = await this.deps.repo.getLead(leadId);
    if (!lead) return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    if (lead.convertedUserId) {
      return err(
        createAppError("VALIDATION_ERROR", 409, "adminStudio.leads.errors.alreadyConverted"),
      );
    }
    if (!lead.email) {
      return err(
        createAppError("VALIDATION_ERROR", 422, "adminStudio.leads.errors.emailRequired"),
      );
    }
    const clientRes = await this.deps.clientCreator.createClient(
      auth.data,
      {
        name: lead.name,
        email: lead.email,
        phone: lead.phone,
        cpf: input.cpf,
        locale: lead.locale,
      },
      ctx,
    );
    if (!clientRes.ok) return clientRes;
    const converted = await this.deps.repo.markConverted(
      lead.id,
      clientRes.data.id,
      this.deps.clock.now(),
    );
    if (!converted) return err(createAppError("NOT_FOUND", 404, NOT_FOUND_KEY));
    return ok({ lead: converted, client: clientRes.data });
  }
}
