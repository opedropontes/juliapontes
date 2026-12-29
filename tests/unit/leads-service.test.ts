import { describe, expect, it, vi } from "vitest";
import { LeadsService, type LeadClientCreatorPort } from "@/application/leads/leads.service";
import type { AdminClientRecord } from "@/domain/admin/types";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import type { LeadNoteRecord, LeadRecord, LeadStageRecord } from "@/domain/leads/types";
import type { LeadsRepositoryPort } from "@/domain/ports/leads.ports";
import { createAppError, err, ok } from "@/domain/shared/result";

const NOW = new Date("2026-12-29T01:00:00.000Z");
const STAGE_A = "01950700-0000-7000-8000-000000000001";
const STAGE_B = "01950700-0000-7000-8000-000000000002";
const LEAD_ID = "01950700-0000-7000-8000-000000000101";

function makeActor(
  role: UserRole,
  options: { readonly twoFactorVerified?: boolean } = {},
): AuthenticatedActor {
  return {
    sessionId: "session-hash",
    twoFactorEnabled: role === "ADMIN",
    twoFactorVerifiedAt: options.twoFactorVerified ? NOW : null,
    user: {
      id: "01950000-0000-7000-8000-000000000001",
      email: `${role.toLowerCase()}@juliapontes.test`,
      name: "Júlia Pontes",
      passwordHash: "hash",
      role,
      preferredLocale: "pt",
      emailVerifiedAt: NOW,
      phone: null,
      birthDate: null,
      guardianName: null,
      guardianEmail: null,
      guardianConsentAt: null,
      acceptedTermsAt: NOW,
      marketingConsentAt: null,
      anonymizedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    },
  };
}

const admin = makeActor("ADMIN", { twoFactorVerified: true });
const editor = makeActor("EDITOR");
const adminNo2fa = makeActor("ADMIN", { twoFactorVerified: false });

function stage(overrides: Partial<LeadStageRecord> = {}): LeadStageRecord {
  return {
    id: STAGE_A,
    name: "Novo",
    position: 0,
    isWon: false,
    isLost: false,
    color: null,
    createdAt: NOW.toISOString(),
    ...overrides,
  };
}

function lead(overrides: Partial<LeadRecord> = {}): LeadRecord {
  return {
    id: LEAD_ID,
    stageId: STAGE_A,
    position: 0,
    name: "Maria Interessada",
    email: "maria@juliapontes.test",
    phone: "+55 (11) 99999-0000",
    locale: "pt",
    source: "Instagram",
    statusNote: "Pediu proposta",
    convertedUserId: null,
    convertedAt: null,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    notesCount: 0,
    ...overrides,
  };
}

function makeRepo(overrides: Partial<LeadsRepositoryPort> = {}): LeadsRepositoryPort {
  return {
    listStages: vi.fn(async () => [stage(), stage({ id: STAGE_B, name: "Contatado", position: 1 })]),
    findStage: vi.fn(async (id: string) => (id === STAGE_A ? stage() : null)),
    createStage: vi.fn(async (input) =>
      stage({ id: input.id, name: input.name, color: input.color, isWon: input.isWon, isLost: input.isLost }),
    ),
    updateStage: vi.fn(async (input) => stage({ id: input.id, name: input.name ?? "Novo", isWon: input.isWon ?? false, isLost: input.isLost ?? false })),
    deleteStage: vi.fn(async () => "deleted" as const),
    reorderStages: vi.fn(async (ids: readonly string[]) => ids.map((id, position) => stage({ id, position }))),
    listLeads: vi.fn(async () => [lead()]),
    getLead: vi.fn(async (id: string) => (id === LEAD_ID ? lead() : null)),
    createLead: vi.fn(async (input) => lead({ id: input.id, stageId: input.stageId ?? STAGE_A, name: input.name, email: input.email, phone: input.phone, source: input.source, statusNote: input.statusNote, locale: input.locale })),
    updateLead: vi.fn(async (input) => lead({ id: input.id, stageId: input.stageId ?? STAGE_A, position: input.position ?? 0, name: input.name ?? "Maria Interessada" })),
    deleteLead: vi.fn(async (id: string) => id === LEAD_ID),
    listNotes: vi.fn(async () => []),
    addNote: vi.fn(async (input): Promise<LeadNoteRecord> => ({
      id: input.id,
      leadId: input.leadId,
      authorUserId: input.authorUserId,
      authorName: null,
      body: input.body,
      createdAt: input.now.toISOString(),
    })),
    markConverted: vi.fn(async (id, convertedUserId, now) =>
      lead({ id, convertedUserId, convertedAt: now.toISOString(), stageId: STAGE_B, position: 0 }),
    ),
    ...overrides,
  };
}

function makeClientCreator(
  impl?: LeadClientCreatorPort["createClient"],
): LeadClientCreatorPort {
  return {
    createClient:
      impl ??
      vi.fn(async (_actor, input) =>
        ok<AdminClientRecord>({
          id: "01950700-0000-7000-8000-000000000201",
          name: input.name,
          email: input.email,
          phone: input.phone ?? null,
          preferredLocale: input.locale,
          kind: "FREE",
          activeEntitlementsCount: 0,
          creditBalance: 0,
          createdAt: NOW.toISOString(),
        }),
      ),
  };
}

function makeService(repo = makeRepo(), clientCreator = makeClientCreator()): LeadsService {
  return new LeadsService({ repo, clock: { now: () => NOW }, clientCreator });
}

const ctx = { clientIp: "127.0.0.1", origin: "http://localhost:3001", userAgent: "vitest" };

describe("LeadsService — RBAC e CRUD do funil", () => {
  it("exige commercial:manage_leads (ADMIN + 2FA) em todas as operações", async () => {
    const service = makeService();
    for (const actor of [editor, adminNo2fa, null]) {
      const board = await service.getBoard(actor);
      expect(board.ok).toBe(false);
      if (!board.ok) {
        expect(board.error.code).toBe(actor === null ? "UNAUTHORIZED" : actor === editor ? "FORBIDDEN" : "TWO_FACTOR_REQUIRED");
      }
    }
    expect((await service.listStages(admin)).ok).toBe(true);
    expect((await service.listLeads(admin)).ok).toBe(true);
  });

  it("getBoard devolve etapas e leads do repositório", async () => {
    const service = makeService();
    const res = await service.getBoard(admin);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.stages.map((s) => s.id)).toEqual([STAGE_A, STAGE_B]);
      expect(res.data.leads).toHaveLength(1);
    }
  });

  it("createStage gera UUIDv7 e delega ao repositório com defaults", async () => {
    const repo = makeRepo();
    const service = makeService(repo);
    const res = await service.createStage(admin, {
      name: "Negociação",
      isWon: false,
      isLost: false,
    });
    expect(res.ok).toBe(true);
    const arg = (repo.createStage as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
    expect(arg.name).toBe("Negociação");
    expect(arg.color).toBeNull();
    expect(arg.isWon).toBe(false);
    expect(arg.isLost).toBe(false);
    expect(arg.now).toBe(NOW);
    expect(arg.id).toMatch(/^[0-9a-f-]{36}$/u);
  });

  it("updateStage torna isWon/isLost mutuamente exclusivos e devolve 404 quando ausente", async () => {
    const repo = makeRepo();
    const service = makeService(repo);
    await service.updateStage(admin, STAGE_A, { isWon: true });
    expect(repo.updateStage).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: STAGE_A, isWon: true, isLost: false }),
    );
    await service.updateStage(admin, STAGE_A, { isLost: true });
    expect(repo.updateStage).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: STAGE_A, isLost: true, isWon: false }),
    );

    (repo.updateStage as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const missing = await service.updateStage(admin, STAGE_B, { name: "X" });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.httpStatus).toBe(404);
  });

  it("deleteStage mapeia has_leads → 409 stageHasLeads e not_found → 404", async () => {
    const repo = makeRepo({ deleteStage: vi.fn(async () => "has_leads" as const) });
    const service = makeService(repo);
    const blocked = await service.deleteStage(admin, STAGE_A);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.httpStatus).toBe(409);
      expect(blocked.error.messageKey).toBe("adminStudio.leads.errors.stageHasLeads");
    }

    (repo.deleteStage as ReturnType<typeof vi.fn>).mockResolvedValueOnce("not_found");
    const missing = await service.deleteStage(admin, STAGE_A);
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.httpStatus).toBe(404);

    (repo.deleteStage as ReturnType<typeof vi.fn>).mockResolvedValueOnce("deleted");
    expect((await service.deleteStage(admin, STAGE_A)).ok).toBe(true);
  });

  it("reorderStages recusa permutação inválida sem tocar no repositório", async () => {
    const repo = makeRepo();
    const service = makeService(repo);
    for (const stageIds of [[STAGE_A], [STAGE_A, STAGE_A], [STAGE_A, STAGE_B, STAGE_A]]) {
      const res = await service.reorderStages(admin, { stageIds });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.httpStatus).toBe(422);
        expect(res.error.messageKey).toBe("adminStudio.leads.errors.reorderMismatch");
      }
    }
    expect(repo.reorderStages).not.toHaveBeenCalled();

    const okRes = await service.reorderStages(admin, { stageIds: [STAGE_B, STAGE_A] });
    expect(okRes.ok).toBe(true);
    expect(repo.reorderStages).toHaveBeenCalledWith([STAGE_B, STAGE_A]);

    (repo.reorderStages as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const race = await service.reorderStages(admin, { stageIds: [STAGE_B, STAGE_A] });
    expect(race.ok).toBe(false);
    if (!race.ok) expect(race.error.httpStatus).toBe(422);
  });
});

describe("LeadsService — leads, posição e histórico", () => {
  it("createLead valida etapa existente e ausência de funil", async () => {
    const repo = makeRepo();
    const service = makeService(repo);
    const badStage = await service.createLead(admin, {
      name: "Maria",
      locale: "pt",
      stageId: STAGE_B,
    });
    expect(badStage.ok).toBe(false);
    if (!badStage.ok) expect(badStage.error.messageKey).toBe("adminStudio.leads.errors.stageNotFound");

    (repo.listStages as ReturnType<typeof vi.fn>).mockResolvedValueOnce([]);
    const noStages = await service.createLead(admin, { name: "Maria", locale: "pt" });
    expect(noStages.ok).toBe(false);
    if (!noStages.ok) expect(noStages.error.messageKey).toBe("adminStudio.leads.errors.noStages");

    const okRes = await service.createLead(admin, {
      name: "Maria",
      email: "maria@x.test",
      locale: "it",
      source: "Instagram",
    });
    expect(okRes.ok).toBe(true);
    expect(repo.createLead).toHaveBeenCalledWith(
      expect.objectContaining({ stageId: null, email: "maria@x.test", locale: "it", source: "Instagram" }),
    );
  });

  it("updateLead valida destino, devolve 404 quando ausente e repassa stageId/position", async () => {
    const repo = makeRepo();
    const service = makeService(repo);
    const badStage = await service.updateLead(admin, LEAD_ID, { stageId: STAGE_B, position: 1 });
    expect(badStage.ok).toBe(false);
    if (!badStage.ok) expect(badStage.error.messageKey).toBe("adminStudio.leads.errors.stageNotFound");

    const moved = await service.updateLead(admin, LEAD_ID, { stageId: STAGE_A, position: 2 });
    expect(moved.ok).toBe(true);
    expect(repo.updateLead).toHaveBeenCalledWith(
      expect.objectContaining({ id: LEAD_ID, stageId: STAGE_A, position: 2, now: NOW }),
    );

    (repo.updateLead as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    const missing = await service.updateLead(admin, LEAD_ID, { name: "Outra" });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.httpStatus).toBe(404);
  });

  it("getLead devolve o detalhe com notas e 404 quando não existe", async () => {
    const repo = makeRepo({
      listNotes: vi.fn(async () => [
        { id: "n1", leadId: LEAD_ID, authorUserId: "u1", authorName: "Júlia", body: "Ligação", createdAt: NOW.toISOString() },
      ]),
    });
    const service = makeService(repo);
    const res = await service.getLead(admin, LEAD_ID);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.notes).toHaveLength(1);
    const missing = await service.getLead(admin, "01950700-0000-7000-8000-000000000999");
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.httpStatus).toBe(404);
  });

  it("addNote preenche o autor pelo ator e recusa lead inexistente", async () => {
    const repo = makeRepo();
    const service = makeService(repo);
    const res = await service.addNote(admin, LEAD_ID, { body: "Pediu desconto" });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.authorUserId).toBe(admin.user.id);
      expect(res.data.authorName).toBe(admin.user.name);
    }
    const missing = await service.addNote(admin, "01950700-0000-7000-8000-000000000999", { body: "X" });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.httpStatus).toBe(404);
  });

  it("deleteLead devolve 404 quando o repositório não remove nada", async () => {
    const repo = makeRepo({ deleteLead: vi.fn(async () => false) });
    const service = makeService(repo);
    const res = await service.deleteLead(admin, LEAD_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.httpStatus).toBe(404);

    (repo.deleteLead as ReturnType<typeof vi.fn>).mockResolvedValueOnce(true);
    expect((await service.deleteLead(admin, LEAD_ID)).ok).toBe(true);
  });
});

describe("LeadsService — conversão em cliente/aluno via fluxo de Clientes", () => {
  it("recusa lead já convertido e lead sem e-mail antes de chamar o fluxo de Clientes", async () => {
    const repo = makeRepo({ getLead: vi.fn(async () => lead({ convertedUserId: "u-1" })) });
    const clientCreator = makeClientCreator();
    const service = makeService(repo, clientCreator);
    const already = await service.convertLead(admin, LEAD_ID, { cpf: "529.982.247-25" }, ctx);
    expect(already.ok).toBe(false);
    if (!already.ok) {
      expect(already.error.httpStatus).toBe(409);
      expect(already.error.messageKey).toBe("adminStudio.leads.errors.alreadyConverted");
    }
    expect(clientCreator.createClient).not.toHaveBeenCalled();

    (repo.getLead as ReturnType<typeof vi.fn>).mockResolvedValueOnce(lead({ email: null }));
    const noEmail = await service.convertLead(admin, LEAD_ID, { cpf: "529.982.247-25" }, ctx);
    expect(noEmail.ok).toBe(false);
    if (!noEmail.ok) {
      expect(noEmail.error.httpStatus).toBe(422);
      expect(noEmail.error.messageKey).toBe("adminStudio.leads.errors.emailRequired");
    }
    expect(clientCreator.createClient).not.toHaveBeenCalled();
  });

  it("cria o cliente pelo fluxo de Clientes, propaga erro dele e marca o lead convertido no sucesso", async () => {
    const repo = makeRepo();
    const failing = makeClientCreator(vi.fn(async () => err(createAppError("VALIDATION_ERROR", 400, "auth.errors.cpfInvalid"))));
    const failingService = makeService(repo, failing);
    const badCpf = await failingService.convertLead(admin, LEAD_ID, { cpf: "529.982.247-25" }, ctx);
    expect(badCpf.ok).toBe(false);
    if (!badCpf.ok) expect(badCpf.error.messageKey).toBe("auth.errors.cpfInvalid");
    expect(repo.markConverted).not.toHaveBeenCalled();

    const clientCreator = makeClientCreator();
    const service = makeService(repo, clientCreator);
    const res = await service.convertLead(admin, LEAD_ID, { cpf: "529.982.247-25" }, ctx);
    expect(res.ok).toBe(true);
    expect(clientCreator.createClient).toHaveBeenCalledWith(
      admin,
      {
        name: "Maria Interessada",
        email: "maria@juliapontes.test",
        phone: "+55 (11) 99999-0000",
        cpf: "529.982.247-25",
        locale: "pt",
      },
      ctx,
    );
    expect(repo.markConverted).toHaveBeenCalledWith(
      LEAD_ID,
      "01950700-0000-7000-8000-000000000201",
      NOW,
    );
    if (res.ok) {
      expect(res.data.lead.convertedUserId).toBe("01950700-0000-7000-8000-000000000201");
      expect(res.data.lead.stageId).toBe(STAGE_B);
    }
  });
});
