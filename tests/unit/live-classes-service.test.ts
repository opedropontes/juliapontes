import { describe, expect, it, vi } from "vitest";
import { LiveClassesService } from "@/application/teaching/live-classes.service";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import type { LiveClassesRepositoryPort } from "@/domain/ports/live-classes.ports";
import { createAppError, err, ok } from "@/domain/shared/result";
import type { LiveClassRecord } from "@/domain/teaching/types";

const NOW = new Date("2026-12-29T12:00:00.000Z");
const clock = { now: () => NOW };

const LIVE_CLASS_ID = "01950900-0000-7000-8000-000000000401";
const COURSE_ID = "01950900-0000-7000-8000-000000000402";
const FORMATION_ID = "01950900-0000-7000-8000-000000000403";
const PRODUCT_ID = "01950900-0000-7000-8000-000000000404";

function makeActor(role: UserRole, twoFactorVerified = true): AuthenticatedActor {
  return {
    sessionId: "session",
    twoFactorEnabled: role === "ADMIN",
    twoFactorVerifiedAt: twoFactorVerified ? NOW : null,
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

const ADMIN = makeActor("ADMIN");
const ADMIN_NO_2FA = makeActor("ADMIN", false);
const EDITOR = makeActor("EDITOR");
const STUDENT = makeActor("STUDENT");

function liveClass(overrides: Partial<LiveClassRecord> = {}): LiveClassRecord {
  return {
    id: LIVE_CLASS_ID,
    titlePt: "Aula aberta: pronúncia",
    titleIt: "Lezione aperta: pronuncia",
    descriptionPt: "Encontro ao vivo.",
    descriptionIt: "Incontro dal vivo.",
    startsAt: new Date("2027-02-10T22:30:00.000Z"),
    endsAt: new Date("2027-02-10T23:59:00.000Z"),
    meetingProvider: "ZOOM",
    meetingUrl: "https://zoom.us/j/123456789",
    maxSeats: 30,
    enrolledCount: 0,
    productId: null,
    status: "DRAFT",
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    links: [],
    ...overrides,
  };
}

function makeRepo(overrides: Partial<LiveClassesRepositoryPort> = {}): LiveClassesRepositoryPort {
  return {
    listLiveClasses: vi.fn(async () => [liveClass()]),
    listLiveClassesInRange: vi.fn(async () => [liveClass()]),
    findLiveClassById: vi.fn(async () => liveClass()),
    createLiveClass: vi.fn(async () => ok(liveClass())),
    updateLiveClass: vi.fn(async () => ok(liveClass())),
    deleteLiveClass: vi.fn(async () => true),
    setLiveClassProduct: vi.fn(async () => ok(liveClass())),
    linkLiveClass: vi.fn(async () => ok(liveClass())),
    unlinkLiveClass: vi.fn(async () => ok(liveClass())),
    ...overrides,
  };
}

function makeService(repo: LiveClassesRepositoryPort): LiveClassesService {
  return new LiveClassesService({ repo, clock });
}

const CREATE_INPUT = {
  titlePt: "Aula aberta: pronúncia",
  titleIt: "Lezione aperta: pronuncia",
  descriptionPt: "Encontro ao vivo.",
  descriptionIt: "Incontro dal vivo.",
  startsAt: "2027-02-10T22:30:00.000Z",
  endsAt: "2027-02-10T23:59:00.000Z",
  meetingProvider: "ZOOM" as const,
  meetingUrl: "https://zoom.us/j/123456789",
  maxSeats: 30,
  status: "DRAFT" as const,
};

describe("LiveClassesService (Estúdio IA v2, fase 7 — #119)", () => {
  it("exige booking:manage_schedule (ADMIN + 2FA) em todas as operações — RBAC documentado", async () => {
    const repo = makeRepo();
    const service = makeService(repo);

    const calls: Array<(actor: AuthenticatedActor | null) => Promise<{ ok: boolean; error?: { code: string } }>> = [
      (actor) => service.list(actor),
      (actor) => service.getById(actor, LIVE_CLASS_ID),
      (actor) => service.create(actor, CREATE_INPUT),
      (actor) => service.update(actor, LIVE_CLASS_ID, { titlePt: "Novo título" }),
      (actor) => service.setProduct(actor, LIVE_CLASS_ID, PRODUCT_ID),
      (actor) => service.remove(actor, LIVE_CLASS_ID),
      (actor) => service.linkCourse(actor, LIVE_CLASS_ID, COURSE_ID),
      (actor) => service.linkFormation(actor, LIVE_CLASS_ID, FORMATION_ID),
      (actor) => service.unlink(actor, LIVE_CLASS_ID, "COURSE", COURSE_ID),
    ];

    for (const call of calls) {
      const anonymous = await call(null);
      expect(anonymous.ok).toBe(false);
      expect(anonymous.error?.code).toBe("UNAUTHORIZED");

      for (const blocked of [STUDENT, EDITOR]) {
        const res = await call(blocked);
        expect(res.ok).toBe(false);
        expect(res.error?.code).toBe("FORBIDDEN");
      }

      const no2fa = await call(ADMIN_NO_2FA);
      expect(no2fa.ok).toBe(false);
      expect(no2fa.error?.code).toBe("TWO_FACTOR_REQUIRED");
    }

    for (const fn of Object.values(repo)) {
      expect(fn).not.toHaveBeenCalled();
    }
  });

  it("list devolve os registros do repositório", async () => {
    const repo = makeRepo();
    const res = await makeService(repo).list(ADMIN);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual([liveClass()]);
  });

  it("getById devolve 404 quando não existe ou está soft-deleted", async () => {
    const missing = await makeService(makeRepo({ findLiveClassById: vi.fn(async () => null) })).getById(
      ADMIN,
      LIVE_CLASS_ID,
    );
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.code).toBe("NOT_FOUND");
      expect(missing.error.httpStatus).toBe(404);
    }

    const deleted = await makeService(
      makeRepo({ findLiveClassById: vi.fn(async () => liveClass({ deletedAt: NOW })) }),
    ).getById(ADMIN, LIVE_CLASS_ID);
    expect(deleted.ok).toBe(false);
    if (!deleted.ok) expect(deleted.error.code).toBe("NOT_FOUND");
  });

  it("create gera id UUIDv7, converte datas ISO e repassa o ator ao repositório", async () => {
    const repo = makeRepo();
    const res = await makeService(repo).create(ADMIN, CREATE_INPUT);
    expect(res.ok).toBe(true);
    expect(repo.createLiveClass).toHaveBeenCalledWith(
      expect.objectContaining({
        id: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
        ),
        titlePt: CREATE_INPUT.titlePt,
        startsAt: new Date(CREATE_INPUT.startsAt),
        endsAt: new Date(CREATE_INPUT.endsAt),
        maxSeats: 30,
        status: "DRAFT",
        productId: null,
        now: NOW,
      }),
      ADMIN.user.id,
    );
  });

  it("create propaga o erro de produto inválido vindo da transação do repositório", async () => {
    const repo = makeRepo({
      createLiveClass: vi.fn(async () =>
        err(createAppError("VALIDATION_ERROR", 422, "teaching.errors.liveClassProductInvalid")),
      ),
    });
    const res = await makeService(repo).create(ADMIN, { ...CREATE_INPUT, productId: PRODUCT_ID });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.httpStatus).toBe(422);
      expect(res.error.messageKey).toBe("teaching.errors.liveClassProductInvalid");
    }
  });

  it("update converte as datas informadas e mantém os campos ausentes fora do payload", async () => {
    const repo = makeRepo();
    const res = await makeService(repo).update(ADMIN, LIVE_CLASS_ID, {
      endsAt: "2027-02-11T01:00:00.000Z",
      maxSeats: 50,
    });
    expect(res.ok).toBe(true);
    expect(repo.updateLiveClass).toHaveBeenCalledWith(
      LIVE_CLASS_ID,
      { endsAt: new Date("2027-02-11T01:00:00.000Z"), maxSeats: 50, now: NOW },
      ADMIN.user.id,
    );
  });

  it("setProduct vincula (produto LIVE_CLASS validado no repositório) e desvincula com null", async () => {
    const repo = makeRepo();
    const service = makeService(repo);
    await service.setProduct(ADMIN, LIVE_CLASS_ID, PRODUCT_ID);
    expect(repo.setLiveClassProduct).toHaveBeenCalledWith(
      LIVE_CLASS_ID,
      PRODUCT_ID,
      NOW,
      ADMIN.user.id,
    );

    await service.setProduct(ADMIN, LIVE_CLASS_ID, null);
    expect(repo.setLiveClassProduct).toHaveBeenLastCalledWith(LIVE_CLASS_ID, null, NOW, ADMIN.user.id);
  });

  it("setProduct propaga 422 quando o produto não é um LIVE_CLASS coerente", async () => {
    const repo = makeRepo({
      setLiveClassProduct: vi.fn(async () =>
        err(createAppError("VALIDATION_ERROR", 422, "teaching.errors.liveClassProductInvalid")),
      ),
    });
    const res = await makeService(repo).setProduct(ADMIN, LIVE_CLASS_ID, PRODUCT_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("VALIDATION_ERROR");
      expect(res.error.httpStatus).toBe(422);
      expect(res.error.messageKey).toBe("teaching.errors.liveClassProductInvalid");
    }
  });

  it("linkCourse/linkFormation/unlink chamam o repositório com o tipo correto", async () => {
    const repo = makeRepo();
    const service = makeService(repo);

    await service.linkCourse(ADMIN, LIVE_CLASS_ID, COURSE_ID);
    expect(repo.linkLiveClass).toHaveBeenCalledWith(
      LIVE_CLASS_ID,
      "COURSE",
      COURSE_ID,
      NOW,
      ADMIN.user.id,
    );

    await service.linkFormation(ADMIN, LIVE_CLASS_ID, FORMATION_ID);
    expect(repo.linkLiveClass).toHaveBeenLastCalledWith(
      LIVE_CLASS_ID,
      "FORMATION",
      FORMATION_ID,
      NOW,
      ADMIN.user.id,
    );

    await service.unlink(ADMIN, LIVE_CLASS_ID, "FORMATION", FORMATION_ID);
    expect(repo.unlinkLiveClass).toHaveBeenCalledWith(
      LIVE_CLASS_ID,
      "FORMATION",
      FORMATION_ID,
      NOW,
      ADMIN.user.id,
    );
  });

  it("remove devolve 404 quando o repositório não encontra a aula ativa", async () => {
    const repo = makeRepo({ deleteLiveClass: vi.fn(async () => false) });
    const res = await makeService(repo).remove(ADMIN, LIVE_CLASS_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("NOT_FOUND");
      expect(res.error.httpStatus).toBe(404);
    }

    const okRepo = makeRepo();
    const okRes = await makeService(okRepo).remove(ADMIN, LIVE_CLASS_ID);
    expect(okRes.ok).toBe(true);
    expect(okRepo.deleteLiveClass).toHaveBeenCalledWith(LIVE_CLASS_ID, NOW, ADMIN.user.id);
  });
});
