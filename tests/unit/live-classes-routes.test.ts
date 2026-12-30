import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  liveClasses: {
    list: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    setProduct: vi.fn(),
    remove: vi.fn(),
    linkCourse: vi.fn(),
    linkFormation: vi.fn(),
    unlink: vi.fn(),
  },
  createTeachingContainer: vi.fn(),
  actor: {
    sessionId: "01950000-0000-7000-8000-000000000030",
    twoFactorEnabled: true,
    twoFactorVerifiedAt: new Date("2026-12-29T12:00:00.000Z"),
    user: {
      id: "01950000-0000-7000-8000-000000000031",
      name: "Júlia Pontes",
      email: "julia@juliapontes.test",
      role: "ADMIN",
      preferredLocale: "pt",
      anonymizedAt: null,
    },
  },
}));

vi.mock("@/infrastructure/bootstrap/teaching.container", () => ({
  createTeachingContainer: mocks.createTeachingContainer,
}));

vi.mock("@/infrastructure/http/auth-http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/http/auth-http")>();
  return {
    ...actual,
    getServerSessionActor: vi.fn(async () => ({ container: null, actor: mocks.actor })),
  };
});

import { GET as GET_LIVE_CLASSES, POST as POST_LIVE_CLASS } from "@/app/api/admin/live-classes/route";
import {
  DELETE as DELETE_LIVE_CLASS,
  GET as GET_LIVE_CLASS,
  PATCH as PATCH_LIVE_CLASS,
} from "@/app/api/admin/live-classes/[id]/route";
import {
  DELETE as DELETE_LIVE_CLASS_LINK,
  POST as POST_LIVE_CLASS_LINK,
} from "@/app/api/admin/live-classes/[id]/links/route";

const LIVE_CLASS_ID = "01950900-0000-7000-8000-000000000401";
const COURSE_ID = "01950900-0000-7000-8000-000000000402";
const FORMATION_ID = "01950900-0000-7000-8000-000000000403";
const PRODUCT_ID = "01950900-0000-7000-8000-000000000404";

const sampleLiveClass = {
  id: LIVE_CLASS_ID,
  titlePt: "Aula aberta: pronúncia",
  titleIt: "Lezione aperta: pronuncia",
  descriptionPt: "",
  descriptionIt: "",
  startsAt: "2027-02-10T22:30:00.000Z",
  endsAt: "2027-02-10T23:59:00.000Z",
  meetingProvider: "ZOOM",
  meetingUrl: null,
  maxSeats: 0,
  enrolledCount: 0,
  productId: null,
  status: "DRAFT",
  createdAt: "2026-12-29T12:00:00.000Z",
  updatedAt: "2026-12-29T12:00:00.000Z",
  deletedAt: null,
  links: [],
};

function jsonRequest(url: string, method: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function ctx(key: "id", value: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ [key]: value }) };
}

describe("Rotas /api/admin/live-classes — Aulas Ao Vivo (Estúdio IA v2, M5 — #119)", () => {
  beforeEach(() => {
    mocks.createTeachingContainer.mockReset().mockReturnValue({
      ok: true,
      data: { liveClassesService: mocks.liveClasses },
    });
    for (const fn of Object.values(mocks.liveClasses)) fn.mockReset();
    mocks.liveClasses.list.mockResolvedValue(ok([sampleLiveClass]));
    mocks.liveClasses.getById.mockResolvedValue(ok(sampleLiveClass));
    mocks.liveClasses.create.mockResolvedValue(ok(sampleLiveClass));
    mocks.liveClasses.update.mockResolvedValue(ok(sampleLiveClass));
    mocks.liveClasses.setProduct.mockResolvedValue(ok(sampleLiveClass));
    mocks.liveClasses.remove.mockResolvedValue(ok(undefined));
    mocks.liveClasses.linkCourse.mockResolvedValue(ok(sampleLiveClass));
    mocks.liveClasses.linkFormation.mockResolvedValue(ok(sampleLiveClass));
    mocks.liveClasses.unlink.mockResolvedValue(ok(sampleLiveClass));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("GET /api/admin/live-classes devolve { liveClasses } com no-store e exige o ator da sessão", async () => {
    const res = await GET_LIVE_CLASSES(new NextRequest("http://localhost/api/admin/live-classes"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ liveClasses: [sampleLiveClass] });
    expect(mocks.liveClasses.list).toHaveBeenCalledWith(mocks.actor);
  });

  it("POST /api/admin/live-classes cria (201) aplicando os defaults do contrato", async () => {
    const res = await POST_LIVE_CLASS(
      jsonRequest("http://localhost/api/admin/live-classes", "POST", {
        titlePt: "Aula aberta: pronúncia",
        titleIt: "Lezione aperta: pronuncia",
        startsAt: "2027-02-10T22:30:00.000Z",
        endsAt: "2027-02-10T23:59:00.000Z",
      }),
    );
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ liveClass: sampleLiveClass });
    expect(mocks.liveClasses.create).toHaveBeenCalledWith(mocks.actor, {
      titlePt: "Aula aberta: pronúncia",
      titleIt: "Lezione aperta: pronuncia",
      descriptionPt: "",
      descriptionIt: "",
      startsAt: "2027-02-10T22:30:00.000Z",
      endsAt: "2027-02-10T23:59:00.000Z",
      meetingProvider: "ZOOM",
      maxSeats: 0,
      status: "DRAFT",
    });
  });

  it("POST rejeita corpo inválido com 400 e propaga 422 de produto inválido", async () => {
    const invalid = await POST_LIVE_CLASS(
      jsonRequest("http://localhost/api/admin/live-classes", "POST", {
        titlePt: "Aula sem título em italiano",
        startsAt: "2027-02-10T22:30:00.000Z",
        endsAt: "2027-02-10T23:59:00.000Z",
      }),
    );
    expect(invalid.status).toBe(400);
    expect(mocks.liveClasses.create).not.toHaveBeenCalled();

    mocks.liveClasses.create.mockResolvedValue(
      err(createAppError("VALIDATION_ERROR", 422, "teaching.errors.liveClassProductInvalid")),
    );
    const product = await POST_LIVE_CLASS(
      jsonRequest("http://localhost/api/admin/live-classes", "POST", {
        titlePt: "Aula avulsa",
        titleIt: "Lezione singola",
        startsAt: "2027-02-10T22:30:00.000Z",
        endsAt: "2027-02-10T23:59:00.000Z",
        productId: PRODUCT_ID,
      }),
    );
    expect(product.status).toBe(422);
    expect(await product.json()).toMatchObject({
      error: { code: "VALIDATION_ERROR", messageKey: "teaching.errors.liveClassProductInvalid" },
    });
  });

  it("GET /api/admin/live-classes/[id] devolve o detalhe, 400 para UUID inválido e propaga 404", async () => {
    const okRes = await GET_LIVE_CLASS(
      new NextRequest(`http://localhost/api/admin/live-classes/${LIVE_CLASS_ID}`),
      ctx("id", LIVE_CLASS_ID),
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ liveClass: sampleLiveClass });
    expect(mocks.liveClasses.getById).toHaveBeenCalledWith(mocks.actor, LIVE_CLASS_ID);

    const badId = await GET_LIVE_CLASS(
      new NextRequest("http://localhost/api/admin/live-classes/nope"),
      ctx("id", "nope"),
    );
    expect(badId.status).toBe(400);

    mocks.liveClasses.getById.mockResolvedValue(
      err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound")),
    );
    const missing = await GET_LIVE_CLASS(
      new NextRequest(`http://localhost/api/admin/live-classes/${LIVE_CLASS_ID}`),
      ctx("id", LIVE_CLASS_ID),
    );
    expect(missing.status).toBe(404);
  });

  it("PATCH /api/admin/live-classes/[id] roteia update e set_product", async () => {
    const update = await PATCH_LIVE_CLASS(
      jsonRequest(`http://localhost/api/admin/live-classes/${LIVE_CLASS_ID}`, "PATCH", {
        action: "update",
        maxSeats: 40,
        status: "PUBLISHED",
      }),
      ctx("id", LIVE_CLASS_ID),
    );
    expect(update.status).toBe(200);
    expect(await update.json()).toEqual({ liveClass: sampleLiveClass });
    expect(mocks.liveClasses.update).toHaveBeenCalledWith(mocks.actor, LIVE_CLASS_ID, {
      maxSeats: 40,
      status: "PUBLISHED",
    });

    await PATCH_LIVE_CLASS(
      jsonRequest(`http://localhost/api/admin/live-classes/${LIVE_CLASS_ID}`, "PATCH", {
        action: "set_product",
        productId: PRODUCT_ID,
      }),
      ctx("id", LIVE_CLASS_ID),
    );
    expect(mocks.liveClasses.setProduct).toHaveBeenCalledWith(mocks.actor, LIVE_CLASS_ID, PRODUCT_ID);

    await PATCH_LIVE_CLASS(
      jsonRequest(`http://localhost/api/admin/live-classes/${LIVE_CLASS_ID}`, "PATCH", {
        action: "set_product",
        productId: null,
      }),
      ctx("id", LIVE_CLASS_ID),
    );
    expect(mocks.liveClasses.setProduct).toHaveBeenLastCalledWith(mocks.actor, LIVE_CLASS_ID, null);
  });

  it("PATCH rejeita ação inválida com 400, UUID inválido com 400 e propaga 422 de capacidade", async () => {
    const emptyUpdate = await PATCH_LIVE_CLASS(
      jsonRequest(`http://localhost/api/admin/live-classes/${LIVE_CLASS_ID}`, "PATCH", {
        action: "update",
      }),
      ctx("id", LIVE_CLASS_ID),
    );
    expect(emptyUpdate.status).toBe(400);

    const badAction = await PATCH_LIVE_CLASS(
      jsonRequest(`http://localhost/api/admin/live-classes/${LIVE_CLASS_ID}`, "PATCH", {
        action: "publish",
      }),
      ctx("id", LIVE_CLASS_ID),
    );
    expect(badAction.status).toBe(400);

    const badId = await PATCH_LIVE_CLASS(
      jsonRequest("http://localhost/api/admin/live-classes/nope", "PATCH", {
        action: "update",
        titlePt: "Novo título",
      }),
      ctx("id", "nope"),
    );
    expect(badId.status).toBe(400);

    mocks.liveClasses.update.mockResolvedValue(
      err(createAppError("VALIDATION_ERROR", 422, "teaching.errors.liveClassCapacityExceeded")),
    );
    const capacity = await PATCH_LIVE_CLASS(
      jsonRequest(`http://localhost/api/admin/live-classes/${LIVE_CLASS_ID}`, "PATCH", {
        action: "update",
        maxSeats: 2,
      }),
      ctx("id", LIVE_CLASS_ID),
    );
    expect(capacity.status).toBe(422);
    expect(await capacity.json()).toMatchObject({
      error: { code: "VALIDATION_ERROR", messageKey: "teaching.errors.liveClassCapacityExceeded" },
    });
  });

  it("DELETE /api/admin/live-classes/[id] faz soft delete e devolve { ok: true }", async () => {
    const res = await DELETE_LIVE_CLASS(
      new NextRequest(`http://localhost/api/admin/live-classes/${LIVE_CLASS_ID}`, {
        method: "DELETE",
      }),
      ctx("id", LIVE_CLASS_ID),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(mocks.liveClasses.remove).toHaveBeenCalledWith(mocks.actor, LIVE_CLASS_ID);

    const badId = await DELETE_LIVE_CLASS(
      new NextRequest("http://localhost/api/admin/live-classes/nope", { method: "DELETE" }),
      ctx("id", "nope"),
    );
    expect(badId.status).toBe(400);
  });

  it("POST /api/admin/live-classes/[id]/links vincula Curso (linkCourse) e Formação (linkFormation)", async () => {
    const course = await POST_LIVE_CLASS_LINK(
      jsonRequest(`http://localhost/api/admin/live-classes/${LIVE_CLASS_ID}/links`, "POST", {
        linkType: "COURSE",
        linkId: COURSE_ID,
      }),
      ctx("id", LIVE_CLASS_ID),
    );
    expect(course.status).toBe(201);
    expect(await course.json()).toEqual({ liveClass: sampleLiveClass });
    expect(mocks.liveClasses.linkCourse).toHaveBeenCalledWith(mocks.actor, LIVE_CLASS_ID, COURSE_ID);

    const formation = await POST_LIVE_CLASS_LINK(
      jsonRequest(`http://localhost/api/admin/live-classes/${LIVE_CLASS_ID}/links`, "POST", {
        linkType: "FORMATION",
        linkId: FORMATION_ID,
      }),
      ctx("id", LIVE_CLASS_ID),
    );
    expect(formation.status).toBe(201);
    expect(mocks.liveClasses.linkFormation).toHaveBeenCalledWith(
      mocks.actor,
      LIVE_CLASS_ID,
      FORMATION_ID,
    );
  });

  it("POST links rejeita corpo inválido com 400 e propaga 404 de curso inexistente", async () => {
    const invalid = await POST_LIVE_CLASS_LINK(
      jsonRequest(`http://localhost/api/admin/live-classes/${LIVE_CLASS_ID}/links`, "POST", {
        linkType: "MODULE",
        linkId: COURSE_ID,
      }),
      ctx("id", LIVE_CLASS_ID),
    );
    expect(invalid.status).toBe(400);

    mocks.liveClasses.linkCourse.mockResolvedValue(
      err(createAppError("NOT_FOUND", 404, "lms.errors.courseNotFound")),
    );
    const missing = await POST_LIVE_CLASS_LINK(
      jsonRequest(`http://localhost/api/admin/live-classes/${LIVE_CLASS_ID}/links`, "POST", {
        linkType: "COURSE",
        linkId: COURSE_ID,
      }),
      ctx("id", LIVE_CLASS_ID),
    );
    expect(missing.status).toBe(404);
  });

  it("DELETE /api/admin/live-classes/[id]/links?linkType=&linkId= desvincula e valida a query", async () => {
    const res = await DELETE_LIVE_CLASS_LINK(
      new NextRequest(
        `http://localhost/api/admin/live-classes/${LIVE_CLASS_ID}/links?linkType=COURSE&linkId=${COURSE_ID}`,
        { method: "DELETE" },
      ),
      ctx("id", LIVE_CLASS_ID),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ liveClass: sampleLiveClass });
    expect(mocks.liveClasses.unlink).toHaveBeenCalledWith(
      mocks.actor,
      LIVE_CLASS_ID,
      "COURSE",
      COURSE_ID,
    );

    const missingQuery = await DELETE_LIVE_CLASS_LINK(
      new NextRequest(`http://localhost/api/admin/live-classes/${LIVE_CLASS_ID}/links`, {
        method: "DELETE",
      }),
      ctx("id", LIVE_CLASS_ID),
    );
    expect(missingQuery.status).toBe(400);
  });
});
