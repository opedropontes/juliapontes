import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  listLeads: vi.fn(),
  listStages: vi.fn(),
  getLead: vi.fn(),
  createLead: vi.fn(),
  updateLead: vi.fn(),
  deleteLead: vi.fn(),
  addNote: vi.fn(),
  convertLead: vi.fn(),
  createStage: vi.fn(),
  updateStage: vi.fn(),
  deleteStage: vi.fn(),
  reorderStages: vi.fn(),
  createLeadsContainer: vi.fn(),
  actor: {
    sessionId: "01950000-0000-7000-8000-000000000010",
    twoFactorEnabled: true,
    twoFactorVerifiedAt: new Date("2026-12-29T01:00:00.000Z"),
    user: {
      id: "01950000-0000-7000-8000-000000000011",
      name: "Júlia Pontes",
      email: "julia@juliapontes.test",
      role: "ADMIN",
      preferredLocale: "pt",
      anonymizedAt: null,
    },
  },
}));

vi.mock("@/infrastructure/bootstrap/leads.container", () => ({
  createLeadsContainer: mocks.createLeadsContainer,
}));

vi.mock("@/infrastructure/http/auth-http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/http/auth-http")>();
  return {
    ...actual,
    getServerSessionActor: vi.fn(async () => ({ container: null, actor: mocks.actor })),
  };
});

import { GET as GET_LEADS, POST as POST_LEAD } from "@/app/api/admin/leads/route";
import {
  DELETE as DELETE_LEAD,
  GET as GET_LEAD,
  PATCH as PATCH_LEAD,
} from "@/app/api/admin/leads/[leadId]/route";
import { POST as POST_NOTE } from "@/app/api/admin/leads/[leadId]/notes/route";
import { POST as POST_CONVERT } from "@/app/api/admin/leads/[leadId]/convert/route";
import { GET as GET_STAGES, POST as POST_STAGE } from "@/app/api/admin/lead-stages/route";
import {
  DELETE as DELETE_STAGE,
  PATCH as PATCH_STAGE,
} from "@/app/api/admin/lead-stages/[stageId]/route";
import { POST as POST_REORDER } from "@/app/api/admin/lead-stages/reorder/route";

const LEAD_ID = "01950700-0000-7000-8000-000000000101";
const STAGE_ID = "01950700-0000-7000-8000-000000000001";
const STAGE_ID_2 = "01950700-0000-7000-8000-000000000002";

const sampleStage = {
  id: STAGE_ID,
  name: "Novo",
  position: 0,
  isWon: false,
  isLost: false,
  color: null,
  createdAt: "2026-12-29T01:00:00.000Z",
};

const sampleLead = {
  id: LEAD_ID,
  stageId: STAGE_ID,
  position: 0,
  name: "Maria Interessada",
  email: "maria@juliapontes.test",
  phone: null,
  locale: "pt",
  source: "Instagram",
  statusNote: null,
  convertedUserId: null,
  convertedAt: null,
  createdAt: "2026-12-29T01:00:00.000Z",
  updatedAt: "2026-12-29T01:00:00.000Z",
  notesCount: 0,
};

const sampleNote = {
  id: "01950700-0000-7000-8000-000000000301",
  leadId: LEAD_ID,
  authorUserId: mocks.actor.user.id,
  authorName: "Júlia Pontes",
  body: "Ligação: pediu proposta.",
  createdAt: "2026-12-29T01:00:00.000Z",
};

function jsonRequest(url: string, method: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function leadCtx(leadId: string) {
  return { params: Promise.resolve({ leadId }) };
}

function stageCtx(stageId: string) {
  return { params: Promise.resolve({ stageId }) };
}

describe("Rotas /api/admin/leads e /api/admin/lead-stages (issue #111)", () => {
  beforeEach(() => {
    mocks.listLeads.mockReset().mockResolvedValue(ok([sampleLead]));
    mocks.listStages.mockReset().mockResolvedValue(ok([sampleStage]));
    mocks.getLead.mockReset().mockResolvedValue(ok({ ...sampleLead, notes: [sampleNote] }));
    mocks.createLead.mockReset().mockResolvedValue(ok(sampleLead));
    mocks.updateLead.mockReset().mockResolvedValue(ok(sampleLead));
    mocks.deleteLead.mockReset().mockResolvedValue(ok(undefined));
    mocks.addNote.mockReset().mockResolvedValue(ok(sampleNote));
    mocks.convertLead.mockReset().mockResolvedValue(
      ok({ lead: { ...sampleLead, convertedUserId: "u-1" }, client: { id: "u-1", kind: "FREE" } }),
    );
    mocks.createStage.mockReset().mockResolvedValue(ok(sampleStage));
    mocks.updateStage.mockReset().mockResolvedValue(ok(sampleStage));
    mocks.deleteStage.mockReset().mockResolvedValue(ok(undefined));
    mocks.reorderStages.mockReset().mockResolvedValue(ok([sampleStage]));
    mocks.createLeadsContainer.mockReset().mockReturnValue({
      ok: true,
      data: {
        leadsService: {
          listLeads: mocks.listLeads,
          listStages: mocks.listStages,
          getLead: mocks.getLead,
          createLead: mocks.createLead,
          updateLead: mocks.updateLead,
          deleteLead: mocks.deleteLead,
          addNote: mocks.addNote,
          convertLead: mocks.convertLead,
          createStage: mocks.createStage,
          updateStage: mocks.updateStage,
          deleteStage: mocks.deleteStage,
          reorderStages: mocks.reorderStages,
        },
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("GET /api/admin/leads devolve { leads } com Cache-Control no-store", async () => {
    const res = await GET_LEADS(new NextRequest("http://localhost/api/admin/leads"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ leads: [sampleLead] });
    expect(mocks.listLeads).toHaveBeenCalledWith(mocks.actor);
  });

  it("POST /api/admin/leads valida corpo, aplica locale padrão pt e devolve 201 { lead }", async () => {
    const res = await POST_LEAD(
      jsonRequest("http://localhost/api/admin/leads", "POST", { name: "Maria Interessada" }),
    );
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ lead: sampleLead });
    expect(mocks.createLead).toHaveBeenCalledWith(mocks.actor, {
      name: "Maria Interessada",
      locale: "pt",
    });

    const invalid = await POST_LEAD(
      jsonRequest("http://localhost/api/admin/leads", "POST", { name: "M" }),
    );
    expect(invalid.status).toBe(400);
    expect(mocks.createLead).toHaveBeenCalledTimes(1);
  });

  it("propaga erro de permissão do serviço (403)", async () => {
    mocks.listLeads.mockResolvedValue(err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden")));
    const res = await GET_LEADS(new NextRequest("http://localhost/api/admin/leads"));
    expect(res.status).toBe(403);
  });

  it("GET /api/admin/leads/[leadId] valida UUID, devolve detalhe com notas e propaga 404", async () => {
    const res = await GET_LEAD(new NextRequest(`http://localhost/api/admin/leads/${LEAD_ID}`), leadCtx(LEAD_ID));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ lead: { ...sampleLead, notes: [sampleNote] } });
    expect(mocks.getLead).toHaveBeenCalledWith(mocks.actor, LEAD_ID);

    const invalid = await GET_LEAD(
      new NextRequest("http://localhost/api/admin/leads/nao-uuid"),
      leadCtx("nao-uuid"),
    );
    expect(invalid.status).toBe(400);

    mocks.getLead.mockResolvedValue(err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound")));
    const missing = await GET_LEAD(new NextRequest(`http://localhost/api/admin/leads/${LEAD_ID}`), leadCtx(LEAD_ID));
    expect(missing.status).toBe(404);
  });

  it("PATCH /api/admin/leads/[leadId] repassa stageId+position e rejeita corpo inválido", async () => {
    const res = await PATCH_LEAD(
      jsonRequest(`http://localhost/api/admin/leads/${LEAD_ID}`, "PATCH", {
        stageId: STAGE_ID_2,
        position: 3,
      }),
      leadCtx(LEAD_ID),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ lead: sampleLead });
    expect(mocks.updateLead).toHaveBeenCalledWith(mocks.actor, LEAD_ID, {
      stageId: STAGE_ID_2,
      position: 3,
    });

    const invalid = await PATCH_LEAD(
      jsonRequest(`http://localhost/api/admin/leads/${LEAD_ID}`, "PATCH", { position: -2 }),
      leadCtx(LEAD_ID),
    );
    expect(invalid.status).toBe(400);
    expect(mocks.updateLead).toHaveBeenCalledTimes(1);
  });

  it("DELETE /api/admin/leads/[leadId] devolve { ok: true } e valida UUID", async () => {
    const res = await DELETE_LEAD(
      new NextRequest(`http://localhost/api/admin/leads/${LEAD_ID}`, { method: "DELETE" }),
      leadCtx(LEAD_ID),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(mocks.deleteLead).toHaveBeenCalledWith(mocks.actor, LEAD_ID);

    const invalid = await DELETE_LEAD(
      new NextRequest("http://localhost/api/admin/leads/x", { method: "DELETE" }),
      leadCtx("x"),
    );
    expect(invalid.status).toBe(400);
  });

  it("POST /api/admin/leads/[leadId]/notes cria nota (201) e rejeita corpo vazio", async () => {
    const res = await POST_NOTE(
      jsonRequest(`http://localhost/api/admin/leads/${LEAD_ID}/notes`, "POST", {
        body: "Ligação: pediu proposta.",
      }),
      leadCtx(LEAD_ID),
    );
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ note: sampleNote });
    expect(mocks.addNote).toHaveBeenCalledWith(mocks.actor, LEAD_ID, {
      body: "Ligação: pediu proposta.",
    });

    const empty = await POST_NOTE(
      jsonRequest(`http://localhost/api/admin/leads/${LEAD_ID}/notes`, "POST", { body: " " }),
      leadCtx(LEAD_ID),
    );
    expect(empty.status).toBe(400);
    expect(mocks.addNote).toHaveBeenCalledTimes(1);
  });

  it("POST /api/admin/leads/[leadId]/convert exige CPF válido e devolve { lead, client }", async () => {
    const res = await POST_CONVERT(
      jsonRequest(`http://localhost/api/admin/leads/${LEAD_ID}/convert`, "POST", {
        cpf: "529.982.247-25",
      }),
      leadCtx(LEAD_ID),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      lead: { ...sampleLead, convertedUserId: "u-1" },
      client: { id: "u-1", kind: "FREE" },
    });
    expect(mocks.convertLead).toHaveBeenCalledWith(
      mocks.actor,
      LEAD_ID,
      { cpf: "529.982.247-25" },
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );

    const badCpf = await POST_CONVERT(
      jsonRequest(`http://localhost/api/admin/leads/${LEAD_ID}/convert`, "POST", {
        cpf: "111.111.111-11",
      }),
      leadCtx(LEAD_ID),
    );
    expect(badCpf.status).toBe(400);
    expect(mocks.convertLead).toHaveBeenCalledTimes(1);
  });

  it("GET/POST /api/admin/lead-stages lista e cria etapas", async () => {
    const list = await GET_STAGES(new NextRequest("http://localhost/api/admin/lead-stages"));
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ stages: [sampleStage] });

    const created = await POST_STAGE(
      jsonRequest("http://localhost/api/admin/lead-stages", "POST", { name: "Negociação" }),
    );
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ stage: sampleStage });
    expect(mocks.createStage).toHaveBeenCalledWith(mocks.actor, {
      name: "Negociação",
      isWon: false,
      isLost: false,
    });

    const both = await POST_STAGE(
      jsonRequest("http://localhost/api/admin/lead-stages", "POST", {
        name: "X",
        isWon: true,
        isLost: true,
      }),
    );
    expect(both.status).toBe(400);
    expect(mocks.createStage).toHaveBeenCalledTimes(1);
  });

  it("PATCH/DELETE /api/admin/lead-stages/[stageId] validam UUID e propagam conflito 409", async () => {
    const patched = await PATCH_STAGE(
      jsonRequest(`http://localhost/api/admin/lead-stages/${STAGE_ID}`, "PATCH", {
        name: "Novo contato",
      }),
      stageCtx(STAGE_ID),
    );
    expect(patched.status).toBe(200);
    expect(await patched.json()).toEqual({ stage: sampleStage });
    expect(mocks.updateStage).toHaveBeenCalledWith(mocks.actor, STAGE_ID, {
      name: "Novo contato",
    });

    mocks.deleteStage.mockResolvedValue(
      err(createAppError("VALIDATION_ERROR", 409, "adminStudio.leads.errors.stageHasLeads")),
    );
    const blocked = await DELETE_STAGE(
      new NextRequest(`http://localhost/api/admin/lead-stages/${STAGE_ID}`, { method: "DELETE" }),
      stageCtx(STAGE_ID),
    );
    expect(blocked.status).toBe(409);

    const invalid = await PATCH_STAGE(
      jsonRequest("http://localhost/api/admin/lead-stages/x", "PATCH", { name: "Novo" }),
      stageCtx("x"),
    );
    expect(invalid.status).toBe(400);
  });

  it("POST /api/admin/lead-stages/reorder exige stageIds não vazio e devolve { stages }", async () => {
    const res = await POST_REORDER(
      jsonRequest("http://localhost/api/admin/lead-stages/reorder", "POST", {
        stageIds: [STAGE_ID_2, STAGE_ID],
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ stages: [sampleStage] });
    expect(mocks.reorderStages).toHaveBeenCalledWith(mocks.actor, {
      stageIds: [STAGE_ID_2, STAGE_ID],
    });

    const empty = await POST_REORDER(
      jsonRequest("http://localhost/api/admin/lead-stages/reorder", "POST", { stageIds: [] }),
    );
    expect(empty.status).toBe(400);
    expect(mocks.reorderStages).toHaveBeenCalledTimes(1);
  });
});
