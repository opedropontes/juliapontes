import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  formations: {
    list: vi.fn(),
    getById: vi.fn(),
    upsert: vi.fn(),
    remove: vi.fn(),
    addCourse: vi.fn(),
    removeCourse: vi.fn(),
    reorderCourses: vi.fn(),
    publish: vi.fn(),
  },
  modules: {
    list: vi.fn(),
    getById: vi.fn(),
    upsert: vi.fn(),
    remove: vi.fn(),
    linkLesson: vi.fn(),
    unlinkLesson: vi.fn(),
    linkToCourse: vi.fn(),
    unlinkFromCourse: vi.fn(),
  },
  prerequisites: {
    list: vi.fn(),
    add: vi.fn(),
    remove: vi.fn(),
  },
  contentLinks: {
    list: vi.fn(),
    link: vi.fn(),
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

import {
  GET as GET_FORMATIONS,
  POST as POST_FORMATION,
} from "@/app/api/admin/formations/route";
import {
  DELETE as DELETE_FORMATION,
  GET as GET_FORMATION,
  PATCH as PATCH_FORMATION,
} from "@/app/api/admin/formations/[formationId]/route";
import { GET as GET_MODULES, POST as POST_MODULE } from "@/app/api/admin/modules/route";
import {
  DELETE as DELETE_MODULE,
  GET as GET_MODULE,
  PATCH as PATCH_MODULE,
} from "@/app/api/admin/modules/[moduleId]/route";
import {
  DELETE as DELETE_MODULE_LESSON,
  GET as GET_MODULE_LESSONS,
  POST as POST_MODULE_LESSON,
} from "@/app/api/admin/modules/[moduleId]/lessons/route";
import {
  GET as GET_PREREQUISITES,
  POST as POST_PREREQUISITE,
} from "@/app/api/admin/prerequisites/route";
import { DELETE as DELETE_PREREQUISITE } from "@/app/api/admin/prerequisites/[prerequisiteId]/route";
import {
  DELETE as DELETE_CONTENT_LINK,
  GET as GET_CONTENT_LINKS,
  POST as POST_CONTENT_LINK,
} from "@/app/api/admin/content-links/route";

const FORMATION_ID = "01950900-0000-7000-8000-000000000301";
const MODULE_ID = "01950900-0000-7000-8000-000000000302";
const COURSE_ID = "01950900-0000-7000-8000-000000000303";
const LESSON_ID = "01950900-0000-7000-8000-000000000304";
const PREREQ_ID = "01950900-0000-7000-8000-000000000305";
const LINK_ID = "01950900-0000-7000-8000-000000000306";
const MATERIAL_ID = "01950900-0000-7000-8000-000000000307";

const sampleFormation = {
  id: FORMATION_ID,
  slug: "formacao-a1",
  status: "DRAFT",
  position: 0,
  createdAt: "2026-12-29T12:00:00.000Z",
  updatedAt: "2026-12-29T12:00:00.000Z",
  deletedAt: null,
  translations: {},
  courses: [],
};

const sampleModule = {
  id: MODULE_ID,
  slug: "modulo-1",
  status: "DRAFT",
  position: 1,
  titlePt: "Módulo 1",
  titleIt: "Modulo 1",
  createdAt: "2026-12-29T12:00:00.000Z",
  deletedAt: null,
  lessons: [{ lessonId: LESSON_ID, position: 1, title: "Aula 1" }],
  courses: [],
};

const samplePrerequisite = {
  id: PREREQ_ID,
  entityType: "LESSON",
  entityId: LESSON_ID,
  prerequisiteType: "ASSESSMENT",
  prerequisiteId: "01950900-0000-7000-8000-000000000308",
  blocksAccess: true,
};

const sampleLink = {
  id: LINK_ID,
  parentType: "COURSE",
  parentId: COURSE_ID,
  childType: "SUPPORT_MATERIAL",
  childId: MATERIAL_ID,
  position: 1,
  createdAt: "2026-12-29T12:00:00.000Z",
};

function jsonRequest(url: string, method: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function ctx<T extends string>(key: T, value: string): { params: Promise<Record<T, string>> } {
  return { params: Promise.resolve({ [key]: value } as Record<T, string>) };
}

describe("Rotas /api/admin de Ensino — formações, módulos, pré-requisitos e content links (#115)", () => {
  beforeEach(() => {
    mocks.createTeachingContainer.mockReset().mockReturnValue({
      ok: true,
      data: {
        formationsService: mocks.formations,
        modulesService: mocks.modules,
        prerequisitesService: mocks.prerequisites,
        contentLinksService: mocks.contentLinks,
      },
    });
    for (const group of [mocks.formations, mocks.modules, mocks.prerequisites, mocks.contentLinks]) {
      for (const fn of Object.values(group)) fn.mockReset();
    }
    mocks.formations.list.mockResolvedValue(ok([sampleFormation]));
    mocks.formations.getById.mockResolvedValue(ok(sampleFormation));
    mocks.formations.upsert.mockResolvedValue(ok(sampleFormation));
    mocks.formations.remove.mockResolvedValue(ok(undefined));
    mocks.formations.publish.mockResolvedValue(ok({ ...sampleFormation, status: "PUBLISHED" }));
    mocks.formations.addCourse.mockResolvedValue(ok(sampleFormation));
    mocks.formations.removeCourse.mockResolvedValue(ok(sampleFormation));
    mocks.formations.reorderCourses.mockResolvedValue(ok(sampleFormation));

    mocks.modules.list.mockResolvedValue(ok([sampleModule]));
    mocks.modules.getById.mockResolvedValue(ok(sampleModule));
    mocks.modules.upsert.mockResolvedValue(ok(sampleModule));
    mocks.modules.remove.mockResolvedValue(ok(undefined));
    mocks.modules.linkLesson.mockResolvedValue(ok(undefined));
    mocks.modules.unlinkLesson.mockResolvedValue(ok(undefined));
    mocks.modules.linkToCourse.mockResolvedValue(ok(undefined));
    mocks.modules.unlinkFromCourse.mockResolvedValue(ok(undefined));

    mocks.prerequisites.list.mockResolvedValue(ok([samplePrerequisite]));
    mocks.prerequisites.add.mockResolvedValue(ok(samplePrerequisite));
    mocks.prerequisites.remove.mockResolvedValue(ok(undefined));

    mocks.contentLinks.list.mockResolvedValue(ok([sampleLink]));
    mocks.contentLinks.link.mockResolvedValue(ok(sampleLink));
    mocks.contentLinks.unlink.mockResolvedValue(ok(undefined));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ------------------------------------------------------------- Formações
  it("GET /api/admin/formations devolve { formations } com no-store", async () => {
    const res = await GET_FORMATIONS(new NextRequest("http://localhost/api/admin/formations"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ formations: [sampleFormation] });
    expect(mocks.formations.list).toHaveBeenCalledWith(mocks.actor);

    const detail = await GET_FORMATION(
      new NextRequest(`http://localhost/api/admin/formations/${FORMATION_ID}`),
      ctx("formationId", FORMATION_ID),
    );
    expect(detail.status).toBe(200);
    expect(await detail.json()).toEqual({ formation: sampleFormation });
  });

  it("POST /api/admin/formations cria (201) e atualiza (200) com id", async () => {
    const body = {
      slug: "formacao-a1",
      pt: { title: "Formação A1", summary: "Do zero ao A1." },
    };
    const created = await POST_FORMATION(
      jsonRequest("http://localhost/api/admin/formations", "POST", body),
    );
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ formation: sampleFormation });

    const updated = await POST_FORMATION(
      jsonRequest("http://localhost/api/admin/formations", "POST", {
        ...body,
        id: FORMATION_ID,
      }),
    );
    expect(updated.status).toBe(200);
  });

  it("POST /api/admin/formations rejeita corpo inválido com 400 e propaga 409 de slug", async () => {
    const invalid = await POST_FORMATION(
      jsonRequest("http://localhost/api/admin/formations", "POST", { slug: "formacao-x" }),
    );
    expect(invalid.status).toBe(400);

    mocks.formations.upsert.mockResolvedValue(
      err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.slugAlreadyExists")),
    );
    const conflict = await POST_FORMATION(
      jsonRequest("http://localhost/api/admin/formations", "POST", {
        slug: "formacao-a1",
        pt: { title: "Formação A1", summary: "Do zero ao A1." },
      }),
    );
    expect(conflict.status).toBe(409);
  });

  it("PATCH /api/admin/formations/[formationId] roteia publish, add_course, remove_course e reorder_courses", async () => {
    const publish = await PATCH_FORMATION(
      jsonRequest(`http://localhost/api/admin/formations/${FORMATION_ID}`, "PATCH", {
        action: "publish",
      }),
      ctx("formationId", FORMATION_ID),
    );
    expect(publish.status).toBe(200);
    expect(mocks.formations.publish).toHaveBeenCalledWith(mocks.actor, FORMATION_ID);

    await PATCH_FORMATION(
      jsonRequest(`http://localhost/api/admin/formations/${FORMATION_ID}`, "PATCH", {
        action: "add_course",
        courseId: COURSE_ID,
        position: 2,
      }),
      ctx("formationId", FORMATION_ID),
    );
    expect(mocks.formations.addCourse).toHaveBeenCalledWith(
      mocks.actor,
      FORMATION_ID,
      COURSE_ID,
      2,
    );

    await PATCH_FORMATION(
      jsonRequest(`http://localhost/api/admin/formations/${FORMATION_ID}`, "PATCH", {
        action: "remove_course",
        courseId: COURSE_ID,
      }),
      ctx("formationId", FORMATION_ID),
    );
    expect(mocks.formations.removeCourse).toHaveBeenCalledWith(
      mocks.actor,
      FORMATION_ID,
      COURSE_ID,
    );

    await PATCH_FORMATION(
      jsonRequest(`http://localhost/api/admin/formations/${FORMATION_ID}`, "PATCH", {
        action: "reorder_courses",
        courseIds: [COURSE_ID],
      }),
      ctx("formationId", FORMATION_ID),
    );
    expect(mocks.formations.reorderCourses).toHaveBeenCalledWith(mocks.actor, FORMATION_ID, [
      COURSE_ID,
    ]);
  });

  it("PATCH publish propaga 422 FORMATION_MIN_COURSES; UUID inválido → 400; DELETE → { ok: true }", async () => {
    mocks.formations.publish.mockResolvedValue(
      err(createAppError("FORMATION_MIN_COURSES", 422, "teaching.errors.formationMinCourses")),
    );
    const res = await PATCH_FORMATION(
      jsonRequest(`http://localhost/api/admin/formations/${FORMATION_ID}`, "PATCH", {
        action: "publish",
      }),
      ctx("formationId", FORMATION_ID),
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: { code: "FORMATION_MIN_COURSES" } });

    const badId = await PATCH_FORMATION(
      jsonRequest("http://localhost/api/admin/formations/nope", "PATCH", { action: "publish" }),
      ctx("formationId", "nope"),
    );
    expect(badId.status).toBe(400);

    const del = await DELETE_FORMATION(
      new NextRequest(`http://localhost/api/admin/formations/${FORMATION_ID}`, { method: "DELETE" }),
      ctx("formationId", FORMATION_ID),
    );
    expect(del.status).toBe(200);
    expect(await del.json()).toEqual({ ok: true });
    expect(mocks.formations.remove).toHaveBeenCalledWith(mocks.actor, FORMATION_ID);
  });

  // --------------------------------------------------------------- Módulos
  it("GET/POST /api/admin/modules e GET/PATCH/DELETE /api/admin/modules/[moduleId]", async () => {
    const list = await GET_MODULES(new NextRequest("http://localhost/api/admin/modules"));
    expect(await list.json()).toEqual({ modules: [sampleModule] });

    const created = await POST_MODULE(
      jsonRequest("http://localhost/api/admin/modules", "POST", {
        titlePt: "Módulo 1",
        titleIt: "Modulo 1",
      }),
    );
    expect(created.status).toBe(201);
    expect(mocks.modules.upsert).toHaveBeenCalledWith(mocks.actor, {
      titlePt: "Módulo 1",
      titleIt: "Modulo 1",
      status: "DRAFT",
      position: 1,
    });

    const detail = await GET_MODULE(
      new NextRequest(`http://localhost/api/admin/modules/${MODULE_ID}`),
      ctx("moduleId", MODULE_ID),
    );
    expect(await detail.json()).toEqual({ module: sampleModule });

    const link = await PATCH_MODULE(
      jsonRequest(`http://localhost/api/admin/modules/${MODULE_ID}`, "PATCH", {
        action: "link_course",
        courseId: COURSE_ID,
      }),
      ctx("moduleId", MODULE_ID),
    );
    expect(link.status).toBe(200);
    expect(mocks.modules.linkToCourse).toHaveBeenCalledWith(
      mocks.actor,
      MODULE_ID,
      COURSE_ID,
      undefined,
    );

    await PATCH_MODULE(
      jsonRequest(`http://localhost/api/admin/modules/${MODULE_ID}`, "PATCH", {
        action: "unlink_course",
        courseId: COURSE_ID,
      }),
      ctx("moduleId", MODULE_ID),
    );
    expect(mocks.modules.unlinkFromCourse).toHaveBeenCalledWith(mocks.actor, MODULE_ID, COURSE_ID);

    const del = await DELETE_MODULE(
      new NextRequest(`http://localhost/api/admin/modules/${MODULE_ID}`, { method: "DELETE" }),
      ctx("moduleId", MODULE_ID),
    );
    expect(del.status).toBe(200);
    expect(mocks.modules.remove).toHaveBeenCalledWith(mocks.actor, MODULE_ID);
  });

  it("rotas /api/admin/modules/[moduleId]/lessons: GET lista, POST vincula (201), DELETE desvincula (?lessonId)", async () => {
    const list = await GET_MODULE_LESSONS(
      new NextRequest(`http://localhost/api/admin/modules/${MODULE_ID}/lessons`),
      ctx("moduleId", MODULE_ID),
    );
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ lessons: sampleModule.lessons });

    const post = await POST_MODULE_LESSON(
      jsonRequest(`http://localhost/api/admin/modules/${MODULE_ID}/lessons`, "POST", {
        lessonId: LESSON_ID,
        position: 3,
      }),
      ctx("moduleId", MODULE_ID),
    );
    expect(post.status).toBe(201);
    expect(mocks.modules.linkLesson).toHaveBeenCalledWith(mocks.actor, MODULE_ID, LESSON_ID, 3);

    const missing = await DELETE_MODULE_LESSON(
      new NextRequest(`http://localhost/api/admin/modules/${MODULE_ID}/lessons`, {
        method: "DELETE",
      }),
      ctx("moduleId", MODULE_ID),
    );
    expect(missing.status).toBe(400);

    const del = await DELETE_MODULE_LESSON(
      new NextRequest(
        `http://localhost/api/admin/modules/${MODULE_ID}/lessons?lessonId=${LESSON_ID}`,
        { method: "DELETE" },
      ),
      ctx("moduleId", MODULE_ID),
    );
    expect(del.status).toBe(200);
    expect(mocks.modules.unlinkLesson).toHaveBeenCalledWith(mocks.actor, MODULE_ID, LESSON_ID);
  });

  // ---------------------------------------------------------- Pré-requisitos
  it("GET/POST /api/admin/prerequisites e DELETE /[prerequisiteId]", async () => {
    const list = await GET_PREREQUISITES(
      new NextRequest(
        `http://localhost/api/admin/prerequisites?entityType=LESSON&entityId=${LESSON_ID}`,
      ),
    );
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ prerequisites: [samplePrerequisite] });
    expect(mocks.prerequisites.list).toHaveBeenCalledWith(mocks.actor, "LESSON", LESSON_ID);

    const badQuery = await GET_PREREQUISITES(
      new NextRequest("http://localhost/api/admin/prerequisites?entityType=NOPE"),
    );
    expect(badQuery.status).toBe(400);

    const created = await POST_PREREQUISITE(
      jsonRequest("http://localhost/api/admin/prerequisites", "POST", {
        entityType: "LESSON",
        entityId: LESSON_ID,
        prerequisiteType: "ASSESSMENT",
        prerequisiteId: "01950900-0000-7000-8000-000000000308",
      }),
    );
    expect(created.status).toBe(201);
    expect(mocks.prerequisites.add).toHaveBeenCalledWith(mocks.actor, {
      entityType: "LESSON",
      entityId: LESSON_ID,
      prerequisiteType: "ASSESSMENT",
      prerequisiteId: "01950900-0000-7000-8000-000000000308",
      blocksAccess: false,
    });

    mocks.prerequisites.add.mockResolvedValue(
      err(createAppError("PREREQUISITE_CYCLE", 422, "teaching.errors.prerequisiteCycle")),
    );
    const cycle = await POST_PREREQUISITE(
      jsonRequest("http://localhost/api/admin/prerequisites", "POST", {
        entityType: "LESSON",
        entityId: LESSON_ID,
        prerequisiteType: "LESSON",
        prerequisiteId: "01950900-0000-7000-8000-000000000309",
      }),
    );
    expect(cycle.status).toBe(422);
    expect(await cycle.json()).toMatchObject({ error: { code: "PREREQUISITE_CYCLE" } });

    const del = await DELETE_PREREQUISITE(
      new NextRequest(`http://localhost/api/admin/prerequisites/${PREREQ_ID}`, { method: "DELETE" }),
      ctx("prerequisiteId", PREREQ_ID),
    );
    expect(del.status).toBe(200);
    expect(mocks.prerequisites.remove).toHaveBeenCalledWith(mocks.actor, PREREQ_ID);
  });

  // ------------------------------------------------------------ Content links
  it("GET/POST/DELETE /api/admin/content-links validam query, corpo e ?id", async () => {
    const list = await GET_CONTENT_LINKS(
      new NextRequest(
        `http://localhost/api/admin/content-links?parentType=COURSE&parentId=${COURSE_ID}`,
      ),
    );
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ links: [sampleLink] });
    expect(mocks.contentLinks.list).toHaveBeenCalledWith(mocks.actor, "COURSE", COURSE_ID);

    const badQuery = await GET_CONTENT_LINKS(
      new NextRequest("http://localhost/api/admin/content-links?parentType=LESSON"),
    );
    expect(badQuery.status).toBe(400);

    const created = await POST_CONTENT_LINK(
      jsonRequest("http://localhost/api/admin/content-links", "POST", {
        parentType: "COURSE",
        parentId: COURSE_ID,
        childType: "SUPPORT_MATERIAL",
        childId: MATERIAL_ID,
      }),
    );
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ link: sampleLink });
    expect(mocks.contentLinks.link).toHaveBeenCalledWith(mocks.actor, {
      parentType: "COURSE",
      parentId: COURSE_ID,
      childType: "SUPPORT_MATERIAL",
      childId: MATERIAL_ID,
      position: 1,
    });

    mocks.contentLinks.link.mockResolvedValue(
      err(createAppError("VALIDATION_ERROR", 409, "teaching.errors.contentLinkExists")),
    );
    const dup = await POST_CONTENT_LINK(
      jsonRequest("http://localhost/api/admin/content-links", "POST", {
        parentType: "COURSE",
        parentId: COURSE_ID,
        childType: "SUPPORT_MATERIAL",
        childId: MATERIAL_ID,
      }),
    );
    expect(dup.status).toBe(409);

    const badDelete = await DELETE_CONTENT_LINK(
      new NextRequest("http://localhost/api/admin/content-links", { method: "DELETE" }),
    );
    expect(badDelete.status).toBe(400);

    const del = await DELETE_CONTENT_LINK(
      new NextRequest(`http://localhost/api/admin/content-links?id=${LINK_ID}`, {
        method: "DELETE",
      }),
    );
    expect(del.status).toBe(200);
    expect(mocks.contentLinks.unlink).toHaveBeenCalledWith(mocks.actor, LINK_ID);
  });
});
