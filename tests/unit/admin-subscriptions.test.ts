import { describe, expect, it, vi } from "vitest";
import { AdminService, type AdminServiceDeps } from "@/application/admin/admin.service";
import type { AdminSubscriptionRecord } from "@/domain/admin/types";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { AdminRepositoryPort } from "@/domain/ports/admin.ports";
import type { SecretCipherPort } from "@/domain/ports/security.ports";

const NOW = new Date("2026-12-28T12:00:00.000Z");

function makeActor(
  role: "ADMIN" | "EDITOR" | "STUDENT",
  twoFactorVerified = true,
): AuthenticatedActor {
  return {
    sessionId: "sessao-teste",
    twoFactorEnabled: true,
    twoFactorVerifiedAt: twoFactorVerified ? NOW : null,
    user: {
      id: "01950800-0000-7000-8000-000000000010",
      name: "Admin Teste",
      email: "admin@juliapontes.test",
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

const SUBSCRIPTION: AdminSubscriptionRecord = {
  id: "01950800-0000-7000-8000-000000000001",
  userId: "01950800-0000-7000-8000-000000000002",
  userName: "Maria Aluna",
  userEmail: "maria@juliapontes.test",
  productId: "01950800-0000-7000-8000-000000000003",
  productTitlePt: "Clube Mensal",
  productTitleIt: "Club Mensile",
  status: "ACTIVE",
  priceCents: 9_970,
  billingInterval: "MONTHLY",
  currentPeriodStart: "2026-12-01T00:00:00.000Z",
  currentPeriodEnd: "2027-01-01T00:00:00.000Z",
  cancelAtPeriodEnd: false,
  createdAt: "2026-11-10T09:00:00.000Z",
  updatedAt: "2026-11-10T09:00:00.000Z",
};

const cipherStub = {
  encrypt: (value: string) => `enc:${value}`,
  decrypt: () => ({ ok: false, error: { code: "INTERNAL_ERROR" } }),
  generateOpaqueToken: () => "token-opaco-de-teste",
  sha256Hex: (value: string) => `sha:${value}`,
  hmacHex: () => "hmac",
} as unknown as SecretCipherPort;

function makeService(listSubscriptions: AdminRepositoryPort["listSubscriptions"]): AdminService {
  const deps: AdminServiceDeps = {
    repo: { listSubscriptions } as unknown as AdminRepositoryPort,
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

describe("AdminService.listSubscriptions — lista de assinaturas no admin (T11.2 — ADR-0015)", () => {
  it("ADMIN com 2FA delega ao repositório e devolve a página", async () => {
    const page = { items: [SUBSCRIPTION], total: 1, page: 1, pageSize: 20 };
    const repoFn = vi.fn(async () => page);
    const service = makeService(repoFn);

    const res = await service.listSubscriptions(makeActor("ADMIN"), {
      search: "maria",
      status: "ACTIVE",
      page: 1,
      pageSize: 20,
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual(page);
    expect(repoFn).toHaveBeenCalledWith({
      search: "maria",
      status: "ACTIVE",
      page: 1,
      pageSize: 20,
    });

    const defaults = await service.listSubscriptions(makeActor("ADMIN"));
    expect(defaults.ok).toBe(true);
    expect(repoFn).toHaveBeenLastCalledWith({});
  });

  it("exige reports:view_commercial: sem ator 401, STUDENT/EDITOR 403, ADMIN sem 2FA 403", async () => {
    const repoFn = vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 20 }));
    const service = makeService(repoFn);

    const anonymous = await service.listSubscriptions(null, {});
    expect(anonymous.ok).toBe(false);
    if (!anonymous.ok) expect(anonymous.error.code).toBe("UNAUTHORIZED");

    for (const actor of [makeActor("STUDENT"), makeActor("EDITOR")]) {
      const res = await service.listSubscriptions(actor, {});
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe("FORBIDDEN");
    }

    const no2fa = await service.listSubscriptions(makeActor("ADMIN", false), {});
    expect(no2fa.ok).toBe(false);
    if (!no2fa.ok) expect(no2fa.error.code).toBe("TWO_FACTOR_REQUIRED");

    expect(repoFn).not.toHaveBeenCalled();
  });
});
