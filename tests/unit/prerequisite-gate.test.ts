import { describe, expect, it, vi } from "vitest";
import { AssessmentsService } from "@/application/assessments/assessments.service";
import { ContentService } from "@/application/content/content.service";
import { LmsService } from "@/application/lms/lms.service";
import type { AssessmentRecord, QuestionBankItemRecord } from "@/domain/assessments/types";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import type { CourseWorkspaceView } from "@/domain/lms/types";
import type { AssessmentsRepositoryPort } from "@/domain/ports/assessments.ports";
import type { ContentRepositoryPort, ObjectStoragePort } from "@/domain/ports/content.ports";
import type { LmsRepositoryPort, PdfProcessorPort } from "@/domain/ports/lms.ports";
import type { BotProtectionPort, RateLimiterPort, SecretCipherPort } from "@/domain/ports/security.ports";
import type { PrerequisiteGatePort } from "@/domain/ports/teaching.ports";
import { createAppError, ok } from "@/domain/shared/result";
import type { PrerequisiteRecord } from "@/domain/teaching/types";

const NOW = new Date("2026-12-29T12:00:00.000Z");
const clock = { now: () => NOW };
const LESSON_ID = "01950900-0000-7000-8000-000000000401";
const ASSESSMENT_ID = "01950900-0000-7000-8000-000000000402";
const MATERIAL_ID = "01950900-0000-7000-8000-000000000403";
const PRODUCT_ID = "01950900-0000-7000-8000-000000000404";
const COURSE_ID = "01950900-0000-7000-8000-000000000405";

function makeActor(role: UserRole): AuthenticatedActor {
  return {
    sessionId: "session",
    twoFactorEnabled: role === "ADMIN",
    twoFactorVerifiedAt: role === "ADMIN" ? NOW : null,
    user: {
      id: "01950900-0000-7000-8000-000000000499",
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

const STUDENT = makeActor("STUDENT");
const ADMIN = makeActor("ADMIN");

const unmetPrerequisite: PrerequisiteRecord = {
  id: "01950900-0000-7000-8000-000000000498",
  entityType: "LESSON",
  entityId: LESSON_ID,
  prerequisiteType: "LESSON",
  prerequisiteId: "01950900-0000-7000-8000-000000000497",
  blocksAccess: true,
};

function gate(unmet: readonly PrerequisiteRecord[]): PrerequisiteGatePort {
  return {
    findUnmetBlockingPrerequisites: vi.fn(async () => unmet),
  };
}

describe("Gate de pré-requisitos do aluno (Estúdio IA v2, M2 — #115)", () => {
  it("LmsService.getCourseWorkspace: aluno com pré-requisito bloqueante não concluído → 403 PREREQUISITE_NOT_MET", async () => {
    const repo = {
      findCourseProductId: vi.fn(async () => PRODUCT_ID),
      hasActiveProductEntitlement: vi.fn(async () => true),
      getCourseWorkspace: vi.fn(async () => workspace()),
    } as unknown as LmsRepositoryPort;
    const prerequisiteGate = gate([unmetPrerequisite]);
    const service = new LmsService({
      repo,
      cipher: {} as SecretCipherPort,
      storage: {} as ObjectStoragePort,
      pdfProcessor: {} as PdfProcessorPort,
      clock,
      appUrl: "http://localhost:3000",
      prerequisiteGate,
    });

    const blocked = await service.getCourseWorkspace(STUDENT, COURSE_ID, LESSON_ID, "pt");
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe("PREREQUISITE_NOT_MET");
      expect(blocked.error.httpStatus).toBe(403);
      expect(blocked.error.messageKey).toBe("teaching.errors.prerequisiteNotMet");
    }
    expect(prerequisiteGate.findUnmetBlockingPrerequisites).toHaveBeenCalledWith({
      userId: STUDENT.user.id,
      entityType: "LESSON",
      entityId: LESSON_ID,
    });

    // ADMIN em preview não é bloqueado pelo gate.
    const adminRepo = {
      findCourseProductId: vi.fn(async () => PRODUCT_ID),
      hasActiveProductEntitlement: vi.fn(async () => true),
      getCourseWorkspace: vi.fn(async () => workspace()),
    } as unknown as LmsRepositoryPort;
    const adminService = new LmsService({
      repo: adminRepo,
      cipher: {} as SecretCipherPort,
      storage: {} as ObjectStoragePort,
      pdfProcessor: {} as PdfProcessorPort,
      clock,
      appUrl: "http://localhost:3000",
      prerequisiteGate,
    });
    const adminRes = await adminService.getCourseWorkspace(ADMIN, COURSE_ID, LESSON_ID, "pt");
    expect(adminRes.ok).toBe(true);
  });

  it("LmsService.getCourseWorkspace: pré-requisito advisory (sem bloqueio) → 200", async () => {
    const repo = {
      findCourseProductId: vi.fn(async () => PRODUCT_ID),
      hasActiveProductEntitlement: vi.fn(async () => true),
      getCourseWorkspace: vi.fn(async () => workspace()),
    } as unknown as LmsRepositoryPort;
    const service = new LmsService({
      repo,
      cipher: {} as SecretCipherPort,
      storage: {} as ObjectStoragePort,
      pdfProcessor: {} as PdfProcessorPort,
      clock,
      appUrl: "http://localhost:3000",
      prerequisiteGate: gate([]),
    });
    const res = await service.getCourseWorkspace(STUDENT, COURSE_ID, LESSON_ID, "pt");
    expect(res.ok).toBe(true);
  });

  it("AssessmentsService.startAssessment: aluno com pré-requisito bloqueante não concluído → 403; sem bloqueio → inicia", async () => {
    const repo = {
      findAssessmentById: vi.fn(async () => assessment()),
      createAttempt: vi.fn(async () => undefined),
      listQuestions: vi.fn(async () => []),
    } as unknown as AssessmentsRepositoryPort;

    const blocked = await new AssessmentsService(repo, clock, gate([unmetPrerequisite])).startAssessment(
      ASSESSMENT_ID,
      STUDENT,
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe("PREREQUISITE_NOT_MET");
      expect(blocked.error.httpStatus).toBe(403);
    }
    expect(repo.createAttempt).not.toHaveBeenCalled();

    const allowed = await new AssessmentsService(repo, clock, gate([])).startAssessment(
      ASSESSMENT_ID,
      STUDENT,
    );
    expect(allowed.ok).toBe(true);
    expect(repo.createAttempt).toHaveBeenCalledTimes(1);
  });

  it("ContentService.downloadFreeResource: aluno com pré-requisito bloqueante → 403; ADMIN e anônimo passam", async () => {
    const repo = {
      findFreeResourceForDownload: vi.fn(async () => ({
        id: MATERIAL_ID,
        accessGate: "PUBLIC" as const,
        r2ObjectKey: "materials/guia.pdf",
        downloadFileName: "guia.pdf",
        title: "Guia de estudo",
      })),
      incrementFreeResourceDownloadCount: vi.fn(async () => undefined),
    } as unknown as ContentRepositoryPort;
    const storage = {
      resolveFileDownload: vi.fn(async () => ok({ kind: "bytes" as const, bytes: new Uint8Array([1]), contentType: "application/pdf", fileName: "guia.pdf" })),
    } as unknown as ObjectStoragePort;
    const deps = {
      repo,
      storage,
      botProtection: {} as BotProtectionPort,
      rateLimiter: {} as RateLimiterPort,
      cipher: {} as SecretCipherPort,
      clock,
      prerequisiteGate: gate([unmetPrerequisite]),
    };

    const blocked = await new ContentService(deps).downloadFreeResource(MATERIAL_ID, "pt", STUDENT);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe("PREREQUISITE_NOT_MET");
      expect(blocked.error.httpStatus).toBe(403);
    }
    expect(repo.incrementFreeResourceDownloadCount).not.toHaveBeenCalled();

    const admin = await new ContentService(deps).downloadFreeResource(MATERIAL_ID, "pt", ADMIN);
    expect(admin.ok).toBe(true);
    const anonymous = await new ContentService(deps).downloadFreeResource(MATERIAL_ID, "pt", null);
    expect(anonymous.ok).toBe(true);
  });

  it("ContentService.downloadFreeResource: erro de gate do repositório propaga 403 sem chamar storage", async () => {
    const repo = {
      findFreeResourceForDownload: vi.fn(async () => ({
        id: MATERIAL_ID,
        accessGate: "PUBLIC" as const,
        r2ObjectKey: "materials/guia.pdf",
        downloadFileName: "guia.pdf",
        title: "Guia de estudo",
      })),
      incrementFreeResourceDownloadCount: vi.fn(async () => undefined),
    } as unknown as ContentRepositoryPort;
    const storage = {
      resolveFileDownload: vi.fn(async () => ok({ kind: "bytes" as const, bytes: new Uint8Array([1]), contentType: "application/pdf", fileName: "guia.pdf" })),
    } as unknown as ObjectStoragePort;
    const failingGate: PrerequisiteGatePort = {
      findUnmetBlockingPrerequisites: vi.fn(async () => {
        throw createAppError("INTERNAL_ERROR", 500, "errors.generic");
      }),
    };
    const service = new ContentService({
      repo,
      storage,
      botProtection: {} as BotProtectionPort,
      rateLimiter: {} as RateLimiterPort,
      cipher: {} as SecretCipherPort,
      clock,
      prerequisiteGate: failingGate,
    });
    await expect(service.downloadFreeResource(MATERIAL_ID, "pt", STUDENT)).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
    });
    expect(storage.resolveFileDownload).not.toHaveBeenCalled();
  });
});

function workspace(): CourseWorkspaceView {
  return {
    courseId: COURSE_ID,
    productId: PRODUCT_ID,
    discipline: "ITALIAN",
    title: "Curso de Italiano",
    workloadHours: 10,
    certificateEnabled: true,
    totalLessons: 1,
    completedLessons: 0,
    progressPct: 0,
    certificate: null,
    modules: [],
    activeLesson: {
      id: LESSON_ID,
      moduleId: "01950900-0000-7000-8000-000000000406",
      position: 1,
      title: "Aula 1",
      durationSeconds: 600,
      isFreePreview: false,
      completed: false,
      summary: "Resumo",
      contentNotes: "Notas",
      videoProvider: null,
      videoExternalId: null,
      attachments: [],
      quiz: null,
      assignment: null,
      comments: [],
    },
    resolvedLocale: "pt",
  };
}

function assessment(): AssessmentRecord {
  const question: QuestionBankItemRecord = {
    id: "01950900-0000-7000-8000-000000000407",
    disciplineId: null,
    questionType: "TRUE_FALSE",
    cefrLevel: "A1",
    difficulty: "EASY",
    promptPt: "Pergunta",
    promptIt: null,
    options: [],
    correctAnswer: "TRUE",
    explanationPt: null,
    explanationIt: null,
    isActive: true,
    media: [],
    categoryIds: [],
    tagIds: [],
    disciplineIds: [],
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    deletedAt: null,
  };
  return {
    id: ASSESSMENT_ID,
    kind: "QUIZ",
    selectionMode: "MANUAL",
    disciplineId: null,
    cefrLevel: null,
    difficulty: null,
    slug: "quiz-gate",
    titlePt: "Quiz de gate",
    titleIt: null,
    descriptionPt: null,
    descriptionIt: null,
    passingScorePct: 70,
    showModelAnswerImmediately: true,
    isFreeArea: true,
    freeAreaUntil: null,
    freeAccessGate: "PUBLIC",
    status: "PUBLISHED",
    items: [{ id: "item-1", questionId: question.id, position: 1, points: 1, question }],
    randomRules: [],
    categoryIds: [],
    tagIds: [],
    disciplineIds: [],
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    deletedAt: null,
  };
}
