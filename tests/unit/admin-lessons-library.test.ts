import { describe, expect, it } from "vitest";
import { AdminService, type AdminServiceDeps } from "@/application/admin/admin.service";
import type {
  AdminLibraryLessonRecord,
  AdminPagedResult,
} from "@/domain/admin/types";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { AdminRepositoryPort } from "@/domain/ports/admin.ports";
import type { SecretCipherPort } from "@/domain/ports/security.ports";
import { ok } from "@/domain/shared/result";

const NOW = new Date("2026-12-28T12:00:00.000Z");
const CTX = { clientIp: "127.0.0.1", origin: "http://localhost:3001", userAgent: "vitest" };
const LESSON_ID = "01950600-0000-7000-8000-000000000101";
const MODULE_ID = "01950600-0000-7000-8000-000000000102";

function makeActor(role: "ADMIN" | "EDITOR" | "STUDENT", id: string, twoFactorVerified = true): AuthenticatedActor {
  return {
    sessionId: "sessao-teste",
    twoFactorEnabled: true,
    twoFactorVerifiedAt: twoFactorVerified ? NOW : null,
    user: {
      id,
      name: "Admin Teste",
      email: `${id}@juliapontes.test`,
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

function lessonRecord(overrides: Partial<AdminLibraryLessonRecord> = {}): AdminLibraryLessonRecord {
  return {
    id: LESSON_ID,
    titlePt: "Aula 1 · Vogais",
    titleIt: "Lezione 1 · Vocali",
    summaryPt: "Resumo da aula",
    summaryIt: "Riassunto della lezione",
    contentNotesPt: "Notas didáticas",
    contentNotesIt: "Note didattiche",
    videoProvider: "YOUTUBE",
    videoExternalId: "M7lc1UVf-VE",
    durationSeconds: 840,
    isFreePreview: true,
    isFreeArea: false,
    freeAreaUntil: null,
    indexInTutor: false,
    usageCount: 2,
    courses: [
      {
        courseId: "curso-a",
        productId: "produto-a",
        titlePt: "Curso A",
        titleIt: "Corso A",
      },
      {
        courseId: "curso-b",
        productId: "produto-b",
        titlePt: "Curso B",
        titleIt: "Corso B",
      },
    ],
    categoryIds: [],
    tagIds: [],
    disciplineIds: [],
    ...overrides,
  };
}

const lessonInput = {
  videoProvider: "YOUTUBE" as const,
  videoExternalId: "M7lc1UVf-VE",
  durationSeconds: 840,
  isFreePreview: false,
  titlePt: "Aula de Vogais",
  titleIt: "Lezione di Vocali",
  summaryPt: "Resumo",
  summaryIt: "Riassunto",
  contentNotesPt: "Notas da aula",
  contentNotesIt: "Note della lezione",
  indexInTutor: true,
  categoryIds: [],
  tagIds: [],
  disciplineIds: [],
};

const cipherStub = {
  encrypt: (value: string) => `enc:${value}`,
  decrypt: () => ok(""),
  generateOpaqueToken: () => "token-opaco-de-teste",
  sha256Hex: (value: string) => `sha:${value}`,
  hmacHex: () => "hmac",
} as unknown as SecretCipherPort;

function makeService(repo: Partial<AdminRepositoryPort>): AdminService {
  const deps: AdminServiceDeps = {
    repo: {
      appendAuditLog: async () => undefined,
      ...repo,
    } as unknown as AdminRepositoryPort,
    storage: {} as never,
    optimizer: {} as never,
    stockMedia: {} as never,
    cipher: cipherStub,
    clock: { now: () => NOW },
    envMediaKeys: {},
    resendConfigured: false,
  };
  return new AdminService(deps);
}

describe("AdminService — biblioteca de aulas reutilizáveis (item 9 do PO)", () => {
  it("exige lms:manage_lessons: STUDENT → 403, ADMIN sem 2FA → 403 TWO_FACTOR_REQUIRED", async () => {
    const service = makeService({
      listLibraryLessons: async () => ({ items: [lessonRecord()], total: 1, page: 1, pageSize: 10 }),
      deleteLibraryLesson: async () => "DELETED",
      libraryLessonExists: async () => true,
      upsertLesson: async () => ok(undefined),
    });

    for (const call of [
      (actor: AuthenticatedActor | null) => service.listLibraryLessons(actor, {}),
      (actor: AuthenticatedActor | null) => service.deleteLibraryLesson(actor, LESSON_ID, CTX),
      (actor: AuthenticatedActor | null) =>
        service.upsertLesson(actor, { ...lessonInput, moduleId: null, position: 1 }, CTX),
      (actor: AuthenticatedActor | null) =>
        service.updateLibraryLesson(actor, LESSON_ID, lessonInput, CTX),
    ]) {
      const student = await call(makeActor("STUDENT", "aluno-1"));
      expect(student.ok).toBe(false);
      if (!student.ok) expect(student.error.httpStatus).toBe(403);

      const no2fa = await call(makeActor("ADMIN", "admin-1", false));
      expect(no2fa.ok).toBe(false);
      if (!no2fa.ok) {
        expect(no2fa.error.httpStatus).toBe(403);
        expect(no2fa.error.code).toBe("TWO_FACTOR_REQUIRED");
      }
    }
  });

  it("EDITOR com 2FA pode listar, criar, atualizar e excluir aulas da biblioteca", async () => {
    const auditActions: string[] = [];
    const service = makeService({
      listLibraryLessons: async () => ({ items: [lessonRecord()], total: 1, page: 1, pageSize: 10 }),
      libraryLessonExists: async () => true,
      upsertLesson: async () => ok(undefined),
      deleteLibraryLesson: async () => "DELETED",
      appendAuditLog: async (entry) => {
        auditActions.push(entry.action);
      },
    });
    const editor = makeActor("EDITOR", "editor-1");

    expect((await service.listLibraryLessons(editor)).ok).toBe(true);
    expect((await service.upsertLesson(editor, { ...lessonInput, moduleId: null, position: 1 })).ok).toBe(true);
    expect((await service.updateLibraryLesson(editor, LESSON_ID, lessonInput)).ok).toBe(true);
    expect((await service.deleteLibraryLesson(editor, LESSON_ID)).ok).toBe(true);
    expect(auditActions).toEqual(["LESSON_CREATED", "LESSON_UPDATED", "LESSON_DELETED"]);
  });

  it("listLibraryLessons delega a query paginada e devolve a página do repositório", async () => {
    let received: unknown = null;
    const page: AdminPagedResult<AdminLibraryLessonRecord> = {
      items: [lessonRecord()],
      total: 1,
      page: 2,
      pageSize: 10,
    };
    const service = makeService({
      listLibraryLessons: async (query) => {
        received = query;
        return page;
      },
    });

    const res = await service.listLibraryLessons(makeActor("ADMIN", "admin-1"), {
      q: "vogais",
      page: 2,
      pageSize: 10,
    });
    expect(received).toEqual({ q: "vogais", page: 2, pageSize: 10 });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual(page);
  });

  it("upsertLesson sem moduleId cria aula da biblioteca (moduleId null, position 1) e audita LESSON_CREATED", async () => {
    let repoInput: Record<string, unknown> | null = null;
    let auditAction = "";
    const service = makeService({
      upsertLesson: async (input) => {
        repoInput = input as unknown as Record<string, unknown>;
        return ok(undefined);
      },
      appendAuditLog: async (entry) => {
        auditAction = entry.action;
      },
    });

    const res = await service.upsertLesson(
      makeActor("ADMIN", "admin-1"),
      { ...lessonInput, moduleId: null, position: 1 },
      CTX,
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toMatch(/^[0-9a-f-]{36}$/u);
    expect(repoInput).toMatchObject({
      moduleId: null,
      position: 1,
      titlePt: "Aula de Vogais",
      titleIt: "Lezione di Vocali",
      videoProvider: "YOUTUBE",
      durationSeconds: 840,
      isFreePreview: false,
      indexInTutor: true,
      now: NOW,
    });
    expect(auditAction).toBe("LESSON_CREATED");
  });

  it("upsertLesson com moduleId vincula ao módulo e audita com o moduleId", async () => {
    let repoInput: Record<string, unknown> | null = null;
    let auditMeta: Readonly<Record<string, unknown>> | null = null;
    const service = makeService({
      upsertLesson: async (input) => {
        repoInput = input as unknown as Record<string, unknown>;
        return ok(undefined);
      },
      appendAuditLog: async (entry) => {
        auditMeta = entry.metadataSafe;
      },
    });

    const res = await service.upsertLesson(
      makeActor("ADMIN", "admin-1"),
      { ...lessonInput, moduleId: MODULE_ID, position: 3 },
    );
    expect(res.ok).toBe(true);
    expect(repoInput).toMatchObject({ moduleId: MODULE_ID, position: 3 });
    expect(auditMeta).toMatchObject({ moduleId: MODULE_ID, indexInTutor: true });
  });

  it("upsertLesson propaga erro do repositório (404 de módulo inexistente) sem auditar", async () => {
    let audited = false;
    const service = makeService({
      upsertLesson: async () => {
        const { err, createAppError } = await import("@/domain/shared/result");
        return err(createAppError("NOT_FOUND", 404, "lms.errors.lessonNotFound"));
      },
      appendAuditLog: async () => {
        audited = true;
      },
    });
    const res = await service.upsertLesson(makeActor("ADMIN", "admin-1"), {
      ...lessonInput,
      moduleId: MODULE_ID,
      position: 1,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.httpStatus).toBe(404);
    expect(audited).toBe(false);
  });

  it("updateLibraryLesson devolve 404 quando a aula não existe e não chama o upsert", async () => {
    let upserted = false;
    const service = makeService({
      libraryLessonExists: async () => false,
      upsertLesson: async () => {
        upserted = true;
        return ok(undefined);
      },
    });
    const res = await service.updateLibraryLesson(makeActor("ADMIN", "admin-1"), LESSON_ID, lessonInput);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.httpStatus).toBe(404);
      expect(res.error.code).toBe("NOT_FOUND");
    }
    expect(upserted).toBe(false);
  });

  it("updateLibraryLesson atualiza a aula existente com id do path e moduleId null", async () => {
    let repoInput: Record<string, unknown> | null = null;
    let auditAction = "";
    const service = makeService({
      libraryLessonExists: async () => true,
      upsertLesson: async (input) => {
        repoInput = input as unknown as Record<string, unknown>;
        return ok(undefined);
      },
      appendAuditLog: async (entry) => {
        auditAction = entry.action;
      },
    });
    const res = await service.updateLibraryLesson(
      makeActor("ADMIN", "admin-1"),
      LESSON_ID,
      lessonInput,
      CTX,
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toBe(LESSON_ID);
    expect(repoInput).toMatchObject({ id: LESSON_ID, moduleId: null, position: 1 });
    expect(auditAction).toBe("LESSON_UPDATED");
  });

  it("deleteLibraryLesson mapeia NOT_FOUND → 404, IN_USE → 409 LESSON_IN_USE e DELETED → ok + auditoria", async () => {
    const deleted = makeService({ deleteLibraryLesson: async () => "DELETED" });
    const res = await deleted.deleteLibraryLesson(makeActor("ADMIN", "admin-1"), LESSON_ID, CTX);
    expect(res.ok).toBe(true);

    const missing = makeService({ deleteLibraryLesson: async () => "NOT_FOUND" });
    const notFound = await missing.deleteLibraryLesson(makeActor("ADMIN", "admin-1"), LESSON_ID, CTX);
    expect(notFound.ok).toBe(false);
    if (!notFound.ok) expect(notFound.error.httpStatus).toBe(404);

    let auditAction = "";
    const inUse = makeService({
      deleteLibraryLesson: async () => "IN_USE",
      appendAuditLog: async (entry) => {
        auditAction = entry.action;
      },
    });
    const conflict = await inUse.deleteLibraryLesson(makeActor("ADMIN", "admin-1"), LESSON_ID, CTX);
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) {
      expect(conflict.error.httpStatus).toBe(409);
      expect(conflict.error.code).toBe("LESSON_IN_USE");
      expect(conflict.error.messageKey).toBe("adminStudio.lessons.errors.inUse");
    }
    expect(auditAction).toBe("");
  });
});
