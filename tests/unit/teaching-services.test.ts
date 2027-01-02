import { describe, expect, it, vi } from "vitest";
import { ContentLinksService } from "@/application/teaching/content-links.service";
import { FormationsService } from "@/application/teaching/formations.service";
import { ModulesService } from "@/application/teaching/modules.service";
import { PrerequisitesService } from "@/application/teaching/prerequisites.service";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import type { TeachingRepositoryPort } from "@/domain/ports/teaching.ports";
import { createAppError, err, ok } from "@/domain/shared/result";
import type {
  ContentLinkRecord,
  FormationRecord,
  ModuleRecord,
  PrerequisiteRecord,
} from "@/domain/teaching/types";

const NOW = new Date("2026-12-29T12:00:00.000Z");
const clock = { now: () => NOW };

const UUID_A = "01950900-0000-7000-8000-000000000201";
const UUID_B = "01950900-0000-7000-8000-000000000202";
const UUID_C = "01950900-0000-7000-8000-000000000203";

function makeActor(role: UserRole, twoFactorVerified = true): AuthenticatedActor {
  return {
    sessionId: "session",
    twoFactorEnabled: role === "ADMIN",
    twoFactorVerifiedAt: twoFactorVerified ? NOW : null,
    user: {
      id: "01950900-0000-7000-8000-000000000299",
      name: `Ator ${role}`,
      email: `${role.toLowerCase()}@juliapontes.test`,
      passwordHash: null,
      emailVerifiedAt: NOW,
      role,
      preferredLocale: "pt",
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

const ADMIN = makeActor("ADMIN");
const EDITOR = makeActor("EDITOR");
const STUDENT = makeActor("STUDENT");

function formation(overrides: Partial<FormationRecord> = {}): FormationRecord {
  return {
    id: UUID_A,
    slug: "formacao-a1",
    status: "DRAFT",
    position: 0,
    isFreeArea: false,
    freeAreaUntil: null,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    translations: {
      pt: { locale: "pt", title: "Formação A1", summary: "Resumo", description: "" },
    },
    courses: [],
    ...overrides,
  };
}

function moduleRecord(overrides: Partial<ModuleRecord> = {}): ModuleRecord {
  return {
    id: UUID_A,
    slug: "modulo-1",
    status: "DRAFT",
    position: 1,
    titlePt: "Módulo 1",
    titleIt: "Modulo 1",
    isFreeArea: false,
    freeAreaUntil: null,
    createdAt: NOW,
    deletedAt: null,
    lessons: [],
    courses: [],
    ...overrides,
  };
}

function contentLink(overrides: Partial<ContentLinkRecord> = {}): ContentLinkRecord {
  return {
    id: UUID_C,
    parentType: "COURSE",
    parentId: UUID_A,
    childType: "SUPPORT_MATERIAL",
    childId: UUID_B,
    position: 1,
    createdAt: NOW,
    ...overrides,
  };
}

function prerequisite(overrides: Partial<PrerequisiteRecord> = {}): PrerequisiteRecord {
  return {
    id: UUID_C,
    entityType: "LESSON",
    entityId: UUID_A,
    prerequisiteType: "LESSON",
    prerequisiteId: UUID_B,
    blocksAccess: true,
    ...overrides,
  };
}

function makeRepo(overrides: Partial<TeachingRepositoryPort> = {}): TeachingRepositoryPort {
  return {
    listFormations: vi.fn(async () => []),
    findFormationById: vi.fn(async () => null),
    upsertFormation: vi.fn(async () => ok(formation())),
    deleteFormation: vi.fn(async () => false),
    addFormationCourse: vi.fn(async () => ok(formation())),
    removeFormationCourse: vi.fn(async () => ok(formation())),
    reorderFormationCourses: vi.fn(async () => ok(formation())),
    publishFormation: vi.fn(async () => ok(formation({ status: "PUBLISHED" }))),
    listModules: vi.fn(async () => []),
    findModuleById: vi.fn(async () => null),
    upsertModule: vi.fn(async () => ok(moduleRecord())),
    deleteModule: vi.fn(async () => false),
    linkLessonToModule: vi.fn(async () => ok(undefined)),
    unlinkLessonFromModule: vi.fn(async () => ok(undefined)),
    linkModuleToCourse: vi.fn(async () => ok(undefined)),
    unlinkModuleFromCourse: vi.fn(async () => ok(undefined)),
    linkContent: vi.fn(async () => ok(contentLink())),
    unlinkContent: vi.fn(async () => false),
    listContentLinks: vi.fn(async () => []),
    listPrerequisites: vi.fn(async () => []),
    findPrerequisiteById: vi.fn(async () => null),
    addPrerequisite: vi.fn(async () => ok(prerequisite())),
    removePrerequisite: vi.fn(async () => false),
    listAllPrerequisiteEdges: vi.fn(async () => []),
    entityExists: vi.fn(async () => true),
    findUnmetBlockingPrerequisites: vi.fn(async () => []),
    ...overrides,
  };
}

describe("FormationsService (Estúdio IA v2, M2 — #115)", () => {
  it("exige lms:manage_curriculum: EDITOR/STUDENT → 403 e ADMIN sem 2FA → TWO_FACTOR_REQUIRED", async () => {
    const repo = makeRepo();
    const service = new FormationsService({ repo, clock });

    for (const actor of [EDITOR, STUDENT]) {
      const res = await service.list(actor);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe("FORBIDDEN");
    }
    const no2fa = await service.list(makeActor("ADMIN", false));
    expect(no2fa.ok).toBe(false);
    if (!no2fa.ok) expect(no2fa.error.code).toBe("TWO_FACTOR_REQUIRED");
    expect(repo.listFormations).not.toHaveBeenCalled();
  });

  it("upsert gera id e mapeia traduções PT/IT para o repositório", async () => {
    const repo = makeRepo();
    const service = new FormationsService({ repo, clock });
    const res = await service.upsert(ADMIN, {
      slug: "formacao-b1",
      position: 2,
      pt: { title: "Formação B1", summary: "Intermediário", description: "" },
      it: { title: "Formazione B1", summary: "Intermedio", description: "Dettagli" },
    });
    expect(res.ok).toBe(true);
    expect(repo.upsertFormation).toHaveBeenCalledTimes(1);
    const [input, actorId] = vi.mocked(repo.upsertFormation).mock.calls[0]!;
    expect(input.id).toMatch(/^[0-9a-f-]{36}$/u);
    expect(input.slug).toBe("formacao-b1");
    expect(input.position).toBe(2);
    expect(input.translations).toEqual([
      { locale: "pt", title: "Formação B1", summary: "Intermediário", description: "" },
      { locale: "it", title: "Formazione B1", summary: "Intermedio", description: "Dettagli" },
    ]);
    expect(actorId).toBe(ADMIN.user.id);
  });

  it("publish com menos de 2 cursos → 422 FORMATION_MIN_COURSES sem chamar o repositório", async () => {
    const repo = makeRepo({
      findFormationById: vi.fn(async () =>
        formation({ courses: [{ courseId: UUID_B, position: 1, title: "Curso 1" }] }),
      ),
    });
    const service = new FormationsService({ repo, clock });
    const res = await service.publish(ADMIN, UUID_A);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("FORMATION_MIN_COURSES");
      expect(res.error.httpStatus).toBe(422);
    }
    expect(repo.publishFormation).not.toHaveBeenCalled();
  });

  it("publish com 2 cursos delega ao repositório e devolve a formação publicada", async () => {
    const repo = makeRepo({
      findFormationById: vi.fn(async () =>
        formation({
          courses: [
            { courseId: UUID_B, position: 1, title: "Curso 1" },
            { courseId: UUID_C, position: 2, title: "Curso 2" },
          ],
        }),
      ),
    });
    const service = new FormationsService({ repo, clock });
    const res = await service.publish(ADMIN, UUID_A);
    expect(res.ok).toBe(true);
    expect(repo.publishFormation).toHaveBeenCalledWith(UUID_A, NOW, ADMIN.user.id);
  });

  it("publish/getById de formação inexistente ou excluída → 404", async () => {
    const repo = makeRepo({
      findFormationById: vi.fn(async () => formation({ deletedAt: NOW })),
    });
    const service = new FormationsService({ repo, clock });
    const pub = await service.publish(ADMIN, UUID_A);
    expect(pub.ok).toBe(false);
    if (!pub.ok) expect(pub.error.code).toBe("NOT_FOUND");
    const get = await service.getById(ADMIN, UUID_A);
    expect(get.ok).toBe(false);
    if (!get.ok) expect(get.error.code).toBe("NOT_FOUND");
  });

  it("addCourse sem posição envia position null; removeCourse inexistente → 404", async () => {
    const repo = makeRepo({ deleteFormation: vi.fn(async () => false) });
    const service = new FormationsService({ repo, clock });
    await service.addCourse(ADMIN, UUID_A, UUID_B);
    expect(repo.addFormationCourse).toHaveBeenCalledWith(UUID_A, UUID_B, null, NOW, ADMIN.user.id);

    const remove = await service.remove(ADMIN, UUID_A);
    expect(remove.ok).toBe(false);
    if (!remove.ok) expect(remove.error.code).toBe("NOT_FOUND");
  });
});

describe("ModulesService (Estúdio IA v2, M2 — #115)", () => {
  it("upsert standalone: slug ausente vira null e status/posição do contrato são preservados", async () => {
    const repo = makeRepo();
    const service = new ModulesService({ repo, clock });
    const res = await service.upsert(ADMIN, {
      titlePt: "Módulo 1",
      titleIt: "Modulo 1",
      status: "DRAFT",
      position: 1,
    });
    expect(res.ok).toBe(true);
    const [input] = vi.mocked(repo.upsertModule).mock.calls[0]!;
    expect(input.slug).toBeNull();
    expect(input.status).toBe("DRAFT");
    expect(input.position).toBe(1);
  });

  it("linkLesson/linkToCourse delegam com position null quando omitida", async () => {
    const repo = makeRepo();
    const service = new ModulesService({ repo, clock });
    const lessonRes = await service.linkLesson(ADMIN, UUID_A, UUID_B);
    expect(lessonRes.ok).toBe(true);
    expect(repo.linkLessonToModule).toHaveBeenCalledWith(UUID_A, UUID_B, null, NOW, ADMIN.user.id);
    const courseRes = await service.linkToCourse(ADMIN, UUID_A, UUID_C, 3);
    expect(courseRes.ok).toBe(true);
    expect(repo.linkModuleToCourse).toHaveBeenCalledWith(UUID_A, UUID_C, 3, NOW, ADMIN.user.id);
  });

  it("getById de módulo excluído → 404 e remove inexistente → 404", async () => {
    const repo = makeRepo({
      findModuleById: vi.fn(async () => moduleRecord({ deletedAt: NOW })),
      deleteModule: vi.fn(async () => false),
    });
    const service = new ModulesService({ repo, clock });
    const get = await service.getById(ADMIN, UUID_A);
    expect(get.ok).toBe(false);
    if (!get.ok) expect(get.error.code).toBe("NOT_FOUND");
    const del = await service.remove(ADMIN, UUID_A);
    expect(del.ok).toBe(false);
    if (!del.ok) expect(del.error.code).toBe("NOT_FOUND");
  });
});

describe("ContentLinksService (Estúdio IA v2, M2 — #115)", () => {
  it("link valida existência do pai e do filho antes de inserir", async () => {
    const repo = makeRepo({ entityExists: vi.fn(async () => false) });
    const service = new ContentLinksService({ repo, clock });
    const res = await service.link(ADMIN, {
      parentType: "COURSE",
      parentId: UUID_A,
      childType: "SUPPORT_MATERIAL",
      childId: UUID_B,
      position: 1,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND");
    expect(repo.linkContent).not.toHaveBeenCalled();
  });

  it("link com pai e filho existentes gera id e chama o repositório", async () => {
    const repo = makeRepo();
    const service = new ContentLinksService({ repo, clock });
    const res = await service.link(ADMIN, {
      parentType: "LESSON",
      parentId: UUID_A,
      childType: "ASSESSMENT",
      childId: UUID_B,
      position: 2,
    });
    expect(res.ok).toBe(true);
    const [input, actorId] = vi.mocked(repo.linkContent).mock.calls[0]!;
    expect(input.id).toMatch(/^[0-9a-f-]{36}$/u);
    expect(input.parentType).toBe("LESSON");
    expect(input.position).toBe(2);
    expect(actorId).toBe(ADMIN.user.id);
  });

  it("unlink inexistente → 404 e list devolve os vínculos", async () => {
    const repo = makeRepo({
      unlinkContent: vi.fn(async () => false),
      listContentLinks: vi.fn(async () => [contentLink()]),
    });
    const service = new ContentLinksService({ repo, clock });
    const unlink = await service.unlink(ADMIN, UUID_C);
    expect(unlink.ok).toBe(false);
    if (!unlink.ok) expect(unlink.error.code).toBe("NOT_FOUND");

    const list = await service.list(ADMIN, "COURSE", UUID_A);
    expect(list.ok).toBe(true);
    if (list.ok) expect(list.data).toHaveLength(1);
  });
});

describe("PrerequisitesService (Estúdio IA v2, M2 — #115)", () => {
  it("rejeita auto-referência com 422 VALIDATION_ERROR sem consultar o repositório", async () => {
    const repo = makeRepo();
    const service = new PrerequisitesService({ repo, clock });
    const res = await service.add(ADMIN, {
      entityType: "LESSON",
      entityId: UUID_A,
      prerequisiteType: "LESSON",
      prerequisiteId: UUID_A,
      blocksAccess: true,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("VALIDATION_ERROR");
      expect(res.error.httpStatus).toBe(422);
      expect(res.error.messageKey).toBe("teaching.errors.prerequisiteSelf");
    }
    expect(repo.entityExists).not.toHaveBeenCalled();
    expect(repo.addPrerequisite).not.toHaveBeenCalled();
  });

  it("entidade ou pré-requisito inexistente → 404", async () => {
    const repo = makeRepo({
      entityExists: vi.fn(async (_type, id) => id !== UUID_B),
    });
    const service = new PrerequisitesService({ repo, clock });
    const res = await service.add(ADMIN, {
      entityType: "LESSON",
      entityId: UUID_A,
      prerequisiteType: "LESSON",
      prerequisiteId: UUID_B,
      blocksAccess: false,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND");
    expect(repo.addPrerequisite).not.toHaveBeenCalled();
  });

  it("rejeita ciclo (B exige A; adicionar A exige B) com 422 PREREQUISITE_CYCLE", async () => {
    const repo = makeRepo({
      listAllPrerequisiteEdges: vi.fn(async () => [
        {
          entityType: "LESSON",
          entityId: UUID_B,
          prerequisiteType: "LESSON",
          prerequisiteId: UUID_A,
        },
      ]),
    });
    const service = new PrerequisitesService({ repo, clock });
    const res = await service.add(ADMIN, {
      entityType: "LESSON",
      entityId: UUID_A,
      prerequisiteType: "LESSON",
      prerequisiteId: UUID_B,
      blocksAccess: true,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("PREREQUISITE_CYCLE");
      expect(res.error.httpStatus).toBe(422);
    }
    expect(repo.addPrerequisite).not.toHaveBeenCalled();
  });

  it("adiciona pré-requisito válido (DAG) com id gerado e blocksAccess", async () => {
    const repo = makeRepo();
    const service = new PrerequisitesService({ repo, clock });
    const res = await service.add(ADMIN, {
      entityType: "COURSE",
      entityId: UUID_A,
      prerequisiteType: "LESSON",
      prerequisiteId: UUID_B,
      blocksAccess: true,
    });
    expect(res.ok).toBe(true);
    const [input, actorId] = vi.mocked(repo.addPrerequisite).mock.calls[0]!;
    expect(input.id).toMatch(/^[0-9a-f-]{36}$/u);
    expect(input.blocksAccess).toBe(true);
    expect(actorId).toBe(ADMIN.user.id);
  });

  it("propaga 409 de duplicidade do repositório e 404 no remove inexistente", async () => {
    const repo = makeRepo({
      addPrerequisite: vi.fn(async () =>
        err(createAppError("VALIDATION_ERROR", 409, "teaching.errors.prerequisiteExists")),
      ),
      removePrerequisite: vi.fn(async () => false),
    });
    const service = new PrerequisitesService({ repo, clock });
    const dup = await service.add(ADMIN, {
      entityType: "LESSON",
      entityId: UUID_A,
      prerequisiteType: "LESSON",
      prerequisiteId: UUID_B,
      blocksAccess: false,
    });
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.error.httpStatus).toBe(409);

    const rm = await service.remove(ADMIN, UUID_C);
    expect(rm.ok).toBe(false);
    if (!rm.ok) expect(rm.error.code).toBe("NOT_FOUND");
  });

  it("checkAccess: anônimo libera; bloqueio não concluído → 403 PREREQUISITE_NOT_MET; concluído → ok", async () => {
    const unmetRepo = makeRepo({
      findUnmetBlockingPrerequisites: vi.fn(async () => [prerequisite()]),
    });
    const service = new PrerequisitesService({ repo: unmetRepo, clock });
    expect((await service.checkAccess(null, "LESSON", UUID_A)).ok).toBe(true);

    const blocked = await service.checkAccess(STUDENT, "LESSON", UUID_A);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe("PREREQUISITE_NOT_MET");
      expect(blocked.error.httpStatus).toBe(403);
    }
    expect(unmetRepo.findUnmetBlockingPrerequisites).toHaveBeenCalledWith({
      userId: STUDENT.user.id,
      entityType: "LESSON",
      entityId: UUID_A,
    });

    const okRepo = makeRepo({ findUnmetBlockingPrerequisites: vi.fn(async () => []) });
    const okService = new PrerequisitesService({ repo: okRepo, clock });
    expect((await okService.checkAccess(STUDENT, "LESSON", UUID_A)).ok).toBe(true);
  });
});
