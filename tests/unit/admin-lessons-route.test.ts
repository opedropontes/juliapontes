import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  listLibraryLessons: vi.fn(),
  upsertLesson: vi.fn(),
  updateLibraryLesson: vi.fn(),
  deleteLibraryLesson: vi.fn(),
  createAdminContainer: vi.fn(),
  actor: {
    sessionId: "01950000-0000-7000-8000-000000000010",
    twoFactorEnabled: true,
    twoFactorVerifiedAt: new Date("2026-12-28T02:00:00.000Z"),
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

vi.mock("@/infrastructure/bootstrap/admin.container", () => ({
  createAdminContainer: mocks.createAdminContainer,
}));

vi.mock("@/infrastructure/http/auth-http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/http/auth-http")>();
  return {
    ...actual,
    getServerSessionActor: vi.fn(async () => ({ container: null, actor: mocks.actor })),
  };
});

import { GET, POST } from "@/app/api/admin/lessons/route";
import { DELETE, PATCH } from "@/app/api/admin/lessons/[lessonId]/route";

const LESSON_ID = "01950600-0000-7000-8000-000000000101";

const sampleLesson = {
  id: LESSON_ID,
  titlePt: "Aula 1 · Vogais",
  titleIt: "Lezione 1 · Vocali",
  summaryPt: "Resumo",
  summaryIt: "Riassunto",
  contentNotesPt: "Notas",
  contentNotesIt: "Note",
  videoProvider: "YOUTUBE",
  videoExternalId: "M7lc1UVf-VE",
  durationSeconds: 840,
  isFreePreview: false,
  indexInTutor: true,
  usageCount: 0,
  courses: [],
};

const validBody = {
  titlePt: "Aula de Vogais",
  titleIt: "Lezione di Vocali",
  summaryPt: "Resumo da aula",
  summaryIt: "Riassunto della lezione",
  contentNotesPt: "Notas da aula",
  contentNotesIt: "Note della lezione",
};

function jsonRequest(url: string, method: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function ctx(lessonId: string) {
  return { params: Promise.resolve({ lessonId }) };
}

describe("Rotas /api/admin/lessons — biblioteca de aulas (item 9 do PO)", () => {
  beforeEach(() => {
    mocks.listLibraryLessons.mockReset().mockResolvedValue(
      ok({ items: [sampleLesson], total: 1, page: 1, pageSize: 10 }),
    );
    mocks.upsertLesson.mockReset().mockResolvedValue(ok(LESSON_ID));
    mocks.updateLibraryLesson.mockReset().mockResolvedValue(ok(LESSON_ID));
    mocks.deleteLibraryLesson.mockReset().mockResolvedValue(ok(undefined));
    mocks.createAdminContainer.mockReset().mockReturnValue({
      ok: true,
      data: {
        adminService: {
          listLibraryLessons: mocks.listLibraryLessons,
          upsertLesson: mocks.upsertLesson,
          updateLibraryLesson: mocks.updateLibraryLesson,
          deleteLibraryLesson: mocks.deleteLibraryLesson,
        },
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("GET lista a biblioteca com q/page/pageSize e Cache-Control no-store", async () => {
    const response = await GET(
      new NextRequest("http://localhost/api/admin/lessons?q=vogais&page=2&pageSize=10"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      items: [sampleLesson],
      total: 1,
      page: 1,
      pageSize: 10,
    });
    expect(mocks.listLibraryLessons).toHaveBeenCalledWith(mocks.actor, {
      q: "vogais",
      page: 2,
      pageSize: 10,
    });
  });

  it("GET rejeita pageSize > 100 com 400 antes de chamar o serviço", async () => {
    const badSize = await GET(new NextRequest("http://localhost/api/admin/lessons?pageSize=101"));
    expect(badSize.status).toBe(400);
    const badPage = await GET(new NextRequest("http://localhost/api/admin/lessons?page=0"));
    expect(badPage.status).toBe(400);
    expect(mocks.listLibraryLessons).not.toHaveBeenCalled();
  });

  it("GET propaga erro de permissão do serviço (403)", async () => {
    mocks.listLibraryLessons.mockResolvedValue(
      err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden")),
    );
    const response = await GET(new NextRequest("http://localhost/api/admin/lessons"));
    expect(response.status).toBe(403);
  });

  it("POST cria aula na biblioteca (201 { ok, id }) com moduleId null e defaults do contrato", async () => {
    const response = await POST(jsonRequest("http://localhost/api/admin/lessons", "POST", validBody));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true, id: LESSON_ID });
    expect(mocks.upsertLesson).toHaveBeenCalledWith(
      mocks.actor,
      {
        ...validBody,
        durationSeconds: 600,
        isFreePreview: false,
        indexInTutor: false,
        categoryIds: [],
        tagIds: [],
        disciplineIds: [],
        moduleId: null,
        position: 1,
      },
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
  });

  it("POST rejeita corpo inválido (título curto / chave extra) com 400 sem chamar o serviço", async () => {
    const shortTitle = await POST(
      jsonRequest("http://localhost/api/admin/lessons", "POST", { ...validBody, titlePt: "A" }),
    );
    expect(shortTitle.status).toBe(400);

    const extraKey = await POST(
      jsonRequest("http://localhost/api/admin/lessons", "POST", { ...validBody, moduleId: LESSON_ID }),
    );
    expect(extraKey.status).toBe(400);
    expect(mocks.upsertLesson).not.toHaveBeenCalled();
  });

  it("PATCH atualiza aula existente (200 { ok, id }) e rejeita id inválido/corpo com id", async () => {
    const response = await PATCH(
      jsonRequest(`http://localhost/api/admin/lessons/${LESSON_ID}`, "PATCH", validBody),
      ctx(LESSON_ID),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, id: LESSON_ID });
    expect(mocks.updateLibraryLesson).toHaveBeenCalledWith(
      mocks.actor,
      LESSON_ID,
      expect.objectContaining({ ...validBody, durationSeconds: 600 }),
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );

    const invalidId = await PATCH(
      jsonRequest("http://localhost/api/admin/lessons/nao-e-uuid", "PATCH", validBody),
      ctx("nao-e-uuid"),
    );
    expect(invalidId.status).toBe(400);

    const bodyWithId = await PATCH(
      jsonRequest(`http://localhost/api/admin/lessons/${LESSON_ID}`, "PATCH", {
        ...validBody,
        id: LESSON_ID,
      }),
      ctx(LESSON_ID),
    );
    expect(bodyWithId.status).toBe(400);
  });

  it("PATCH propaga 404 do serviço quando a aula não existe", async () => {
    mocks.updateLibraryLesson.mockResolvedValue(
      err(createAppError("NOT_FOUND", 404, "lms.errors.lessonNotFound")),
    );
    const response = await PATCH(
      jsonRequest(`http://localhost/api/admin/lessons/${LESSON_ID}`, "PATCH", validBody),
      ctx(LESSON_ID),
    );
    expect(response.status).toBe(404);
  });

  it("DELETE exclui (200 { ok: true }), rejeita uuid inválido (400) e propaga 409 LESSON_IN_USE", async () => {
    const okResponse = await DELETE(
      new NextRequest(`http://localhost/api/admin/lessons/${LESSON_ID}`, { method: "DELETE" }),
      ctx(LESSON_ID),
    );
    expect(okResponse.status).toBe(200);
    expect(await okResponse.json()).toEqual({ ok: true });
    expect(mocks.deleteLibraryLesson).toHaveBeenCalledWith(
      mocks.actor,
      LESSON_ID,
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );

    const invalid = await DELETE(
      new NextRequest("http://localhost/api/admin/lessons/x", { method: "DELETE" }),
      ctx("x"),
    );
    expect(invalid.status).toBe(400);

    mocks.deleteLibraryLesson.mockResolvedValue(
      err(createAppError("LESSON_IN_USE", 409, "adminStudio.lessons.errors.inUse")),
    );
    const conflict = await DELETE(
      new NextRequest(`http://localhost/api/admin/lessons/${LESSON_ID}`, { method: "DELETE" }),
      ctx(LESSON_ID),
    );
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ error: { code: "LESSON_IN_USE" } });
  });
});
