import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listQuestionsQuerySchema } from "@/domain/assessments/contracts";
import { ROUTE_CORRELATION_ID_HEADER } from "@/infrastructure/http/route-handler";

const mocks = vi.hoisted(() => ({
  listQuestions: vi.fn(),
  upsertQuestion: vi.fn(),
  createAssessmentsContainer: vi.fn(),
  actor: {
    sessionId: "01950000-0000-7000-8000-000000000010",
    twoFactorEnabled: true,
    twoFactorVerifiedAt: new Date("2026-12-27T02:00:00.000Z"),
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

vi.mock("@/infrastructure/bootstrap/assessments.container", () => ({
  createAssessmentsContainer: mocks.createAssessmentsContainer,
}));

vi.mock("@/infrastructure/http/auth-http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/http/auth-http")>();
  return {
    ...actual,
    getServerSessionActor: vi.fn(async () => ({ container: null, actor: mocks.actor })),
  };
});

import { GET, POST } from "@/app/api/admin/questions/route";

const DISCIPLINE_ID = "123e4567-e89b-42d3-a456-426614174000";

function questionsRequest(query = ""): NextRequest {
  return new NextRequest(`http://localhost/api/admin/questions${query}`, { method: "GET" });
}

describe("Query string de /api/admin/questions validada por Zod (juliapontes#39)", () => {
  beforeEach(() => {
    mocks.listQuestions.mockReset().mockResolvedValue({ ok: true, data: [] });
    mocks.upsertQuestion.mockReset();
    mocks.createAssessmentsContainer.mockReset().mockReturnValue({
      ok: true,
      data: {
        assessmentsService: {
          listQuestions: mocks.listQuestions,
          upsertQuestion: mocks.upsertQuestion,
        },
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("schema aplica defaults seguros e valida enums/uuid contra o domínio", () => {
    const empty = listQuestionsQuerySchema.safeParse({});
    expect(empty.success && empty.data).toEqual({
      disciplineId: undefined,
      cefrLevel: undefined,
      difficulty: undefined,
      questionType: undefined,
      includeDeleted: false,
    });

    const valid = listQuestionsQuerySchema.safeParse({
      disciplineId: DISCIPLINE_ID,
      cefrLevel: "B2",
      difficulty: "HARD",
      questionType: "ESSAY",
      includeDeleted: "1",
    });
    expect(valid.success && valid.data).toEqual({
      disciplineId: DISCIPLINE_ID,
      cefrLevel: "B2",
      difficulty: "HARD",
      questionType: "ESSAY",
      includeDeleted: true,
    });

    expect(listQuestionsQuerySchema.safeParse({ includeDeleted: "0" }).success).toBe(true);
    for (const invalid of [
      { cefrLevel: "Z9" },
      { difficulty: "EXTREME" },
      { questionType: "ORAL" },
      { disciplineId: "nao-e-uuid" },
      { includeDeleted: "2" },
      { desconhecido: "1" },
    ]) {
      expect(listQuestionsQuerySchema.safeParse(invalid).success).toBe(false);
    }
  });

  it("GET repassa filtros já tipados ao serviço (sem cast de string de query)", async () => {
    const response = await GET(
      questionsRequest(
        `?disciplineId=${DISCIPLINE_ID}&cefrLevel=B2&difficulty=HARD&questionType=ESSAY&includeDeleted=1`,
      ),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ questions: [] });
    expect(mocks.listQuestions).toHaveBeenCalledWith(mocks.actor, {
      disciplineId: DISCIPLINE_ID,
      cefrLevel: "B2",
      difficulty: "HARD",
      questionType: "ESSAY",
      includeDeleted: true,
    });
  });

  it("GET sem parâmetros usa defaults (filtros vazios, includeDeleted=false)", async () => {
    const response = await GET(questionsRequest());

    expect(response.status).toBe(200);
    expect(mocks.listQuestions).toHaveBeenCalledWith(mocks.actor, {
      disciplineId: undefined,
      cefrLevel: undefined,
      difficulty: undefined,
      questionType: undefined,
      includeDeleted: false,
    });
  });

  it("GET com enum/uuid inválido responde 400 VALIDATION_ERROR e não chama o serviço", async () => {
    for (const query of [
      "?cefrLevel=Z9",
      "?difficulty=EXTREME",
      "?questionType=ORAL",
      "?disciplineId=nao-e-uuid",
      "?includeDeleted=2",
    ]) {
      const response = await GET(questionsRequest(query));
      expect(response.status, query).toBe(400);
      expect(await response.json(), query).toEqual({
        error: { code: "VALIDATION_ERROR", messageKey: "auth.errors.validationFailed" },
      });
    }
    expect(mocks.listQuestions).not.toHaveBeenCalled();
  });

  it("GET com parâmetros vazios (ex.: cefrLevel=) trata como ausente", async () => {
    const response = await GET(questionsRequest("?cefrLevel=&disciplineId=&includeDeleted="));

    expect(response.status).toBe(200);
    expect(mocks.listQuestions).toHaveBeenCalledWith(mocks.actor, {
      disciplineId: undefined,
      cefrLevel: undefined,
      difficulty: undefined,
      questionType: undefined,
      includeDeleted: false,
    });
  });

  it("exceção inesperada do serviço vira 500 com envelope e log estruturado (rota embrulhada)", async () => {
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      mocks.listQuestions.mockRejectedValue(new Error("connection terminated"));

      const response = await GET(questionsRequest("?cefrLevel=B1"));

      expect(response.status).toBe(500);
      const body = (await response.json()) as {
        error: { code: string; messageKey: string; details?: { correlationId?: string } };
      };
      expect(body.error.code).toBe("INTERNAL_ERROR");
      expect(body.error.messageKey).toBe("errors.generic");
      const correlationId = body.error.details?.correlationId;
      expect(response.headers.get(ROUTE_CORRELATION_ID_HEADER)).toBe(correlationId);
      expect(JSON.stringify(body)).not.toContain("connection terminated");
      const errorLogs = stderrSpy.mock.calls
        .map((call) => String(call[0]))
        .map((line) => JSON.parse(line) as Record<string, unknown>)
        .filter((record) => record.msg === "route.handler_unhandled_error");
      expect(errorLogs).toHaveLength(1);
      expect(errorLogs[0]).toMatchObject({
        level: "error",
        msg: "route.handler_unhandled_error",
        context: { correlationId },
      });
    } finally {
      stderrSpy.mockRestore();
    }
  });

  it("POST também é embrulhado: exceção no container vira 500 com envelope", async () => {
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      mocks.createAssessmentsContainer.mockImplementation(() => {
        throw new Error("env inválido no container");
      });

      const request = new NextRequest("http://localhost/api/admin/questions", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({ questionType: "ESSAY", promptPt: "Escreva sobre o seu dia." }),
      });

      const response = await POST(request);

      expect(response.status).toBe(500);
      const body = (await response.json()) as { error: { code: string; messageKey: string } };
      expect(body.error).toMatchObject({ code: "INTERNAL_ERROR", messageKey: "errors.generic" });
      const errorLogs = stderrSpy.mock.calls
        .map((call) => String(call[0]))
        .filter((line) => line.includes('"msg":"route.handler_unhandled_error"'));
      expect(errorLogs).toHaveLength(1);
      expect(mocks.upsertQuestion).not.toHaveBeenCalled();
    } finally {
      stderrSpy.mockRestore();
    }
  });
});
