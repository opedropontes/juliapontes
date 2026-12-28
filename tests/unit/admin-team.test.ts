import { describe, expect, it } from "vitest";
import { AdminService, type AdminServiceDeps } from "@/application/admin/admin.service";
import type { AdminTeamMemberRecord } from "@/domain/admin/types";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { AdminRepositoryPort } from "@/domain/ports/admin.ports";
import type { SecretCipherPort } from "@/domain/ports/security.ports";

const NOW = new Date("2026-12-28T12:00:00.000Z");
const CTX = { clientIp: "127.0.0.1", origin: "http://localhost:3001", userAgent: "vitest" };

function makeActor(role: "ADMIN" | "EDITOR", id: string): AuthenticatedActor {
  return {
    sessionId: "sessao-teste",
    twoFactorEnabled: true,
    twoFactorVerifiedAt: NOW,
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

function member(id: string, role: "ADMIN" | "EDITOR"): AdminTeamMemberRecord {
  return {
    id,
    name: "Membro",
    email: `${id}@juliapontes.test`,
    role,
    preferredLocale: "pt",
    disabledAt: null,
    emailVerifiedAt: NOW.toISOString(),
    createdAt: NOW.toISOString(),
  };
}

const cipherStub = {
  generateOpaqueToken: () => "token-opaco-de-teste",
  sha256Hex: (v: string) => `sha:${v}`,
  hmacHex: () => "hmac",
} as unknown as SecretCipherPort;

function makeService(repo: Partial<AdminRepositoryPort>): AdminService {
  const deps: AdminServiceDeps = {
    repo: {
      appendAuditLog: async () => undefined,
      revokeAllSessionsForUser: async () => undefined,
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

describe("AdminService — regras de usuários do admin (item 5 do PO)", () => {
  it("não permite desativar a si mesmo (422 cannotDisableSelf)", async () => {
    const actor = makeActor("ADMIN", "admin-1");
    const service = makeService({
      findAdminUserById: async () => member("admin-1", "ADMIN"),
    });
    const res = await service.updateAdminUser(actor, "admin-1", { disabled: true }, CTX);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.httpStatus).toBe(422);
      expect(res.error.messageKey).toBe("adminStudio.team.errors.cannotDisableSelf");
    }
  });

  it("não remove o último ADMIN ativo (409 lastAdmin)", async () => {
    const actor = makeActor("ADMIN", "admin-1");
    const service = makeService({
      findAdminUserById: async () => member("admin-2", "ADMIN"),
      countActiveAdmins: async () => 1,
    });
    const res = await service.updateAdminUser(actor, "admin-2", { role: "EDITOR" }, CTX);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.httpStatus).toBe(409);
      expect(res.error.messageKey).toBe("adminStudio.team.errors.lastAdmin");
    }
  });

  it("desativar ADMIN quando há outro ADMIN ativo revoga sessões e grava auditoria", async () => {
    const actor = makeActor("ADMIN", "admin-1");
    let revokedFor: string | null = null;
    let audited: string | null = null;
    const disabled = { ...member("admin-2", "ADMIN"), disabledAt: NOW.toISOString() };
    const service = makeService({
      findAdminUserById: async () => member("admin-2", "ADMIN"),
      countActiveAdmins: async () => 2,
      updateAdminUser: async (input) => {
        expect(input.disabledAt?.toISOString()).toBe(NOW.toISOString());
        return disabled;
      },
      revokeAllSessionsForUser: async (userId) => {
        revokedFor = userId;
      },
      appendAuditLog: async (entry) => {
        audited = entry.action;
      },
    });
    const res = await service.updateAdminUser(actor, "admin-2", { disabled: true }, CTX);
    expect(res.ok).toBe(true);
    expect(revokedFor).toBe("admin-2");
    expect(audited).toBe("ADMIN_USER_UPDATED");
  });

  it("convite exige e-mail não duplicado (409 emailTaken)", async () => {
    const actor = makeActor("ADMIN", "admin-1");
    const service = makeService({ findUserIdByEmail: async () => "existente" });
    const res = await service.createAdminUser(actor, {
      name: "Novo Editor",
      email: "dup@juliapontes.test",
      role: "EDITOR",
      locale: "pt",
    }, CTX);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.httpStatus).toBe(409);
      expect(res.error.messageKey).toBe("adminStudio.team.errors.emailTaken");
    }
  });
});
