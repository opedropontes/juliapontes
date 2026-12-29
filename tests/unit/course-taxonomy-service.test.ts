import { describe, expect, it, vi } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import type { UpsertProductInput } from "@/application/contracts/admin.contracts";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { AdminRepositoryPort } from "@/domain/ports/admin.ports";
import { ok } from "@/domain/shared/result";

const NOW = new Date("2026-12-29T01:00:00.000Z");
const PRODUCT_ID = "01950700-0000-7000-8000-000000000301";
const CAT_A = "01950700-0000-7000-8000-0000000000c1";
const CAT_B = "01950700-0000-7000-8000-0000000000c2";
const DISC_A = "01950700-0000-7000-8000-0000000000d1";
const TAG_A = "01950700-0000-7000-8000-0000000000e1";

const admin: AuthenticatedActor = {
  sessionId: "session-hash",
  twoFactorEnabled: true,
  twoFactorVerifiedAt: NOW,
  user: {
    id: "01950000-0000-7000-8000-000000000001",
    email: "admin@juliapontes.test",
    name: "Júlia Pontes",
    passwordHash: "hash",
    role: "ADMIN",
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

function makeService() {
  const upsertProductAndCourse = vi.fn(async () => ok(PRODUCT_ID));
  const repo = {
    upsertProductAndCourse,
    appendAuditLog: vi.fn(async () => undefined),
  } as unknown as AdminRepositoryPort;
  const service = new AdminService({
    repo,
    storage: {} as never,
    optimizer: {} as never,
    stockMedia: {} as never,
    cipher: {} as never,
    clock: { now: () => NOW },
    envMediaKeys: {},
    resendConfigured: false,
  });
  return { service, upsertProductAndCourse };
}

describe("AdminService.upsertProductAndCourse — taxonomia N-N do curso (issue #117)", () => {
  it("repassa categoryIds/disciplineIds/tagIds deduplicados quando informados", async () => {
    const { service, upsertProductAndCourse } = makeService();
    const res = await service.upsertProductAndCourse(admin, {
      ...baseInput,
      categoryIds: [CAT_A, CAT_B, CAT_A],
      disciplineIds: [DISC_A, DISC_A],
      tagIds: [TAG_A, TAG_A],
    });
    expect(res.ok).toBe(true);
    expect(upsertProductAndCourse).toHaveBeenCalledWith(
      expect.objectContaining({
        categoryIds: [CAT_A, CAT_B],
        disciplineIds: [DISC_A],
        tagIds: [TAG_A],
      }),
    );
  });

  it("não envia as chaves de taxonomia quando ausentes (mantém os vínculos atuais)", async () => {
    const { service, upsertProductAndCourse } = makeService();
    await service.upsertProductAndCourse(admin, baseInput);
    const calls = upsertProductAndCourse.mock.calls as unknown as [Record<string, unknown>][];
    const arg = calls[0]?.[0] ?? {};
    expect("categoryIds" in arg).toBe(false);
    expect("disciplineIds" in arg).toBe(false);
    expect("tagIds" in arg).toBe(false);
  });

  it("envia arrays vazios quando o cliente quer limpar os vínculos", async () => {
    const { service, upsertProductAndCourse } = makeService();
    await service.upsertProductAndCourse(admin, {
      ...baseInput,
      categoryIds: [],
      disciplineIds: [],
      tagIds: [],
    });
    expect(upsertProductAndCourse).toHaveBeenCalledWith(
      expect.objectContaining({ categoryIds: [], disciplineIds: [], tagIds: [] }),
    );
  });
});
