import { describe, expect, it, vi } from "vitest";
import { AdminService, type AdminServiceDeps } from "@/application/admin/admin.service";
import {
  DEFAULT_CORRECTION_DEADLINE_DAYS,
  DEFAULT_GENERAL_SETTINGS,
  GENERAL_SETTINGS_KEY,
  parseStoredGeneralSettings,
} from "@/domain/admin/general-settings";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { AdminRepositoryPort } from "@/domain/ports/admin.ports";
import type { SecretCipherPort } from "@/domain/ports/security.ports";

const NOW = new Date("2026-12-30T12:00:00.000Z");
const CTX = { clientIp: "127.0.0.1", userAgent: "vitest" };

function makeActor(
  role: "ADMIN" | "EDITOR",
  options: { twoFactorVerified?: boolean; id?: string } = {},
): AuthenticatedActor {
  const twoFactorVerified = options.twoFactorVerified ?? role === "ADMIN";
  return {
    sessionId: "sessao-teste",
    twoFactorEnabled: role === "ADMIN",
    twoFactorVerifiedAt: twoFactorVerified ? NOW : null,
    user: {
      id: options.id ?? `${role.toLowerCase()}-1`,
      name: "Admin Teste",
      email: `${role.toLowerCase()}-1@juliapontes.test`,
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

const cipherStub = {
  generateOpaqueToken: () => "token-opaco-de-teste",
  sha256Hex: (v: string) => `sha:${v}`,
  hmacHex: () => "hmac",
} as unknown as SecretCipherPort;

function makeService(repo: Partial<AdminRepositoryPort>): AdminService {
  const deps: AdminServiceDeps = {
    repo: {
      appendAuditLog: vi.fn(async () => undefined),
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

describe("domain/admin/general-settings — parseStoredGeneralSettings", () => {
  it("usa a chave 'general' e o default de 7 dias", () => {
    expect(GENERAL_SETTINGS_KEY).toBe("general");
    expect(DEFAULT_CORRECTION_DEADLINE_DAYS).toBe(7);
    expect(DEFAULT_GENERAL_SETTINGS).toEqual({ correctionDeadlineDays: 7 });
  });

  it("devolve o default quando o valor persistido está ausente ou malformado", () => {
    for (const raw of [undefined, null, {}, "7", 7, [], { correctionDeadlineDays: "7" }, { correctionDeadlineDays: 2.5 }, { correctionDeadlineDays: 0 }, { correctionDeadlineDays: 91 }]) {
      expect(parseStoredGeneralSettings(raw)).toEqual(DEFAULT_GENERAL_SETTINGS);
    }
  });

  it("aceita inteiros entre 1 e 90 persistidos", () => {
    expect(parseStoredGeneralSettings({ correctionDeadlineDays: 1 })).toEqual({ correctionDeadlineDays: 1 });
    expect(parseStoredGeneralSettings({ correctionDeadlineDays: 15 })).toEqual({ correctionDeadlineDays: 15 });
    expect(parseStoredGeneralSettings({ correctionDeadlineDays: 90 })).toEqual({ correctionDeadlineDays: 90 });
  });
});

describe("AdminService — setting Gerais (prazo de correção em dias)", () => {
  it("getGeneralSettings devolve o default 7 quando não há override em site_settings", async () => {
    const getGeneralSettingsValue = vi.fn(async () => undefined);
    const service = makeService({ getGeneralSettingsValue });

    const res = await service.getGeneralSettings(makeActor("ADMIN"));

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual({ correctionDeadlineDays: 7 });
    expect(getGeneralSettingsValue).toHaveBeenCalledTimes(1);
  });

  it("getGeneralSettings devolve o valor persistido quando válido", async () => {
    const service = makeService({
      getGeneralSettingsValue: async () => ({ correctionDeadlineDays: 21 }),
    });

    const res = await service.getGeneralSettings(makeActor("ADMIN"));

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual({ correctionDeadlineDays: 21 });
  });

  it("getGeneralSettings exige ADMIN com 2FA (EDITOR → FORBIDDEN; ADMIN sem 2FA → TWO_FACTOR_REQUIRED)", async () => {
    const service = makeService({ getGeneralSettingsValue: async () => undefined });

    const editor = await service.getGeneralSettings(makeActor("EDITOR"));
    expect(editor.ok).toBe(false);
    if (!editor.ok) expect(editor.error.code).toBe("FORBIDDEN");

    const adminNo2fa = await service.getGeneralSettings(makeActor("ADMIN", { twoFactorVerified: false }));
    expect(adminNo2fa.ok).toBe(false);
    if (!adminNo2fa.ok) expect(adminNo2fa.error.code).toBe("TWO_FACTOR_REQUIRED");

    const anon = await service.getGeneralSettings(null);
    expect(anon.ok).toBe(false);
    if (!anon.ok) expect(anon.error.code).toBe("UNAUTHORIZED");
  });

  it("updateGeneralSettings persiste em site_settings ('general'), audita e devolve o valor salvo", async () => {
    const saveGeneralSettingsValue = vi.fn(async () => undefined);
    const appendAuditLog = vi.fn(async () => undefined);
    const service = makeService({ saveGeneralSettingsValue, appendAuditLog });
    const admin = makeActor("ADMIN", { id: "admin-42" });

    const res = await service.updateGeneralSettings(admin, { correctionDeadlineDays: 21 }, CTX);

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual({ correctionDeadlineDays: 21 });
    expect(saveGeneralSettingsValue).toHaveBeenCalledWith(
      { correctionDeadlineDays: 21 },
      "admin-42",
      NOW,
    );
    expect(appendAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: "admin-42",
        action: "GENERAL_SETTINGS_UPDATED",
        resourceType: "site_settings",
        resourceId: "general",
        metadataSafe: { correctionDeadlineDays: 21 },
        ipHash: "hmac",
      }),
    );
  });

  it("updateGeneralSettings nega EDITOR e ADMIN sem 2FA sem gravar nem auditar", async () => {
    const saveGeneralSettingsValue = vi.fn(async () => undefined);
    const appendAuditLog = vi.fn(async () => undefined);
    const service = makeService({ saveGeneralSettingsValue, appendAuditLog });

    const editor = await service.updateGeneralSettings(makeActor("EDITOR"), { correctionDeadlineDays: 10 }, CTX);
    expect(editor.ok).toBe(false);
    if (!editor.ok) expect(editor.error.code).toBe("FORBIDDEN");

    const adminNo2fa = await service.updateGeneralSettings(
      makeActor("ADMIN", { twoFactorVerified: false }),
      { correctionDeadlineDays: 10 },
      CTX,
    );
    expect(adminNo2fa.ok).toBe(false);
    if (!adminNo2fa.ok) expect(adminNo2fa.error.code).toBe("TWO_FACTOR_REQUIRED");

    expect(saveGeneralSettingsValue).not.toHaveBeenCalled();
    expect(appendAuditLog).not.toHaveBeenCalled();
  });
});
