import { describe, expect, it, vi } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import type { UpsertProductInput } from "@/application/contracts/admin.contracts";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import type { AdminRepositoryPort } from "@/domain/ports/admin.ports";
import { err, ok } from "@/domain/shared/result";

const NOW = new Date("2026-12-29T01:00:00.000Z");
const PRODUCT_ID = "01950700-0000-7000-8000-000000000301";
const COURSE_ID = "01950700-0000-7000-8000-0000000000c1";

function makeActor(role: UserRole, twoFactor = true): AuthenticatedActor {
  return {
    sessionId: "session-hash",
    twoFactorEnabled: role === "ADMIN",
    twoFactorVerifiedAt: twoFactor ? NOW : null,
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

const admin = makeActor("ADMIN");
const editor = makeActor("EDITOR");

const baseInput: UpsertProductInput = {
  productType: "RECORDED_COURSE",
  discipline: "ITALIAN",
  level: "ALL",
  cefrLevels: [],
  commercialRuleId: null,
  priceCents: 19900,
  billingInterval: "ONE_TIME",
  maxInstallments: 1,
  creditsGranted: 0,
  includesAiTutor: false,
  status: "PUBLISHED",
  coverImagePath: null,
  slugPt: "curso-base",
  titlePt: "Curso Base",
  subtitlePt: "Subtítulo válido do curso.",
  slugIt: "corso-base",
  titleIt: "Corso Base",
  subtitleIt: "Sottotitolo valido del corso.",
  workloadHours: 10,
  certificateEnabled: true,
};

function makeRepo(overrides: Partial<AdminRepositoryPort> = {}): AdminRepositoryPort {
  return {
    upsertProductAndCourse: vi.fn(async () => ok(PRODUCT_ID)),
    sellableTargetExists: vi.fn(async () => true),
    findProductIdBySellable: vi.fn(async () => null),
    listSellableOptions: vi.fn(async () => ({ courses: [], materials: [], lessons: [] })),
    appendAuditLog: vi.fn(async () => undefined),
    ...overrides,
  } as unknown as AdminRepositoryPort;
}

function makeService(repo: AdminRepositoryPort): AdminService {
  return new AdminService({
    repo,
    storage: {} as never,
    optimizer: {} as never,
    stockMedia: {} as never,
    cipher: {} as never,
    clock: { now: () => NOW },
    envMediaKeys: {},
    resendConfigured: false,
  });
}

describe("AdminService.upsertProductAndCourse — casca comercial sellable (issue #111)", () => {
  it("exige lms:manage_courses (EDITOR recebe FORBIDDEN)", async () => {
    const repo = makeRepo();
    const service = makeService(repo);
    const res = await service.upsertProductAndCourse(editor, baseInput);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe("FORBIDDEN");
    expect(repo.upsertProductAndCourse).not.toHaveBeenCalled();
  });

  it("valida existência da entidade alvo e devolve 422 quando não existe", async () => {
    const repo = makeRepo({ sellableTargetExists: vi.fn(async () => false) });
    const service = makeService(repo);
    const res = await service.upsertProductAndCourse(admin, {
      ...baseInput,
      sellableType: "COURSE",
      sellableId: COURSE_ID,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.httpStatus).toBe(422);
      expect(res.error.messageKey).toBe("adminStudio.errors.sellableNotFound");
    }
    expect(repo.sellableTargetExists).toHaveBeenCalledWith("COURSE", COURSE_ID);
    expect(repo.upsertProductAndCourse).not.toHaveBeenCalled();
  });

  it("recusa duplicidade com 409 PRODUCT_ALREADY_EXISTS (1 produto por entidade vendável)", async () => {
    const repo = makeRepo({
      findProductIdBySellable: vi.fn(async () => "01950700-0000-7000-8000-000000000399"),
    });
    const service = makeService(repo);
    const res = await service.upsertProductAndCourse(admin, {
      ...baseInput,
      sellableType: "COURSE",
      sellableId: COURSE_ID,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("PRODUCT_ALREADY_EXISTS");
      expect(res.error.httpStatus).toBe(409);
      expect(res.error.messageKey).toBe("adminStudio.errors.productAlreadyExists");
    }
    expect(repo.upsertProductAndCourse).not.toHaveBeenCalled();
  });

  it("aceita alvo existente e sem dono: repassa sellableType/sellableId ao repositório", async () => {
    const repo = makeRepo();
    const service = makeService(repo);
    const res = await service.upsertProductAndCourse(admin, {
      ...baseInput,
      sellableType: "MATERIAL",
      sellableId: COURSE_ID,
    });
    expect(res.ok).toBe(true);
    expect(repo.upsertProductAndCourse).toHaveBeenCalledWith(
      expect.objectContaining({ sellableType: "MATERIAL", sellableId: COURSE_ID, id: expect.any(String) }),
    );
  });

  it("falha fechado em FORMATION (pendente) e valida LIVE_CLASS pelo repositório (liberado na fase 7)", async () => {
    const repo = makeRepo();
    const service = makeService(repo);
    const pending = await service.upsertProductAndCourse(admin, {
      ...baseInput,
      sellableType: "FORMATION",
      sellableId: COURSE_ID,
    });
    expect(pending.ok).toBe(false);
    if (!pending.ok) {
      expect(pending.error.httpStatus).toBe(422);
      expect(pending.error.messageKey).toBe("adminStudio.errors.sellableTypeUnavailable");
    }
    expect(repo.sellableTargetExists).not.toHaveBeenCalled();

    const liveClass = await service.upsertProductAndCourse(admin, {
      ...baseInput,
      sellableType: "LIVE_CLASS",
      sellableId: COURSE_ID,
    });
    expect(liveClass.ok).toBe(true);
    expect(repo.sellableTargetExists).toHaveBeenCalledWith("LIVE_CLASS", COURSE_ID);
    expect(repo.findProductIdBySellable).toHaveBeenCalledWith(
      "LIVE_CLASS",
      COURSE_ID,
      expect.any(String),
    );

    const config = await service.upsertProductAndCourse(admin, {
      ...baseInput,
      sellableType: "SUBSCRIPTION_PLAN",
    });
    expect(config.ok).toBe(true);
    expect(repo.upsertProductAndCourse).toHaveBeenCalledWith(
      expect.objectContaining({ sellableType: "SUBSCRIPTION_PLAN", sellableId: null }),
    );
  });

  it("sellableType: null limpa a casca; ausente mantém o comportamento legado (sem chave)", async () => {
    const repo = makeRepo();
    const service = makeService(repo);
    await service.upsertProductAndCourse(admin, { ...baseInput, sellableType: null });
    expect(repo.upsertProductAndCourse).toHaveBeenLastCalledWith(
      expect.objectContaining({ sellableType: null, sellableId: null }),
    );

    await service.upsertProductAndCourse(admin, baseInput);
    const legacyArg = (repo.upsertProductAndCourse as ReturnType<typeof vi.fn>).mock.calls[1]?.[0];
    expect("sellableType" in legacyArg).toBe(false);
    expect("sellableId" in legacyArg).toBe(false);
  });

  it("listSellableOptions exige permissão e devolve as opções do repositório", async () => {
    const options = {
      courses: [{ id: COURSE_ID, labelPt: "Curso A", labelIt: "Corso A" }],
      materials: [],
      lessons: [],
    };
    const repo = makeRepo({ listSellableOptions: vi.fn(async () => options) });
    const service = makeService(repo);
    expect((await service.listSellableOptions(editor)).ok).toBe(false);
    const res = await service.listSellableOptions(admin);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual(options);
  });

  it("propaga erro do repositório sem alterar o Result", async () => {
    const repo = makeRepo({
      upsertProductAndCourse: vi.fn(async () =>
        err({ code: "PRODUCT_ALREADY_EXISTS" as const, httpStatus: 409, messageKey: "adminStudio.errors.productAlreadyExists" }),
      ),
    });
    const service = makeService(repo);
    const res = await service.upsertProductAndCourse(admin, baseInput);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe("PRODUCT_ALREADY_EXISTS");
  });
});
