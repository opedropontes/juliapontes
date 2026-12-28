import { describe, expect, it } from "vitest";
import { AdminService, type AdminServiceDeps } from "@/application/admin/admin.service";
import type {
  AdminClientDetailRecord,
  AdminClientRecord,
  AdminPagedResult,
} from "@/domain/admin/types";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { AdminRepositoryPort } from "@/domain/ports/admin.ports";
import type { EmailProviderPort, SecretCipherPort } from "@/domain/ports/security.ports";
import { ok } from "@/domain/shared/result";

const NOW = new Date("2026-12-28T12:00:00.000Z");
const CTX = { clientIp: "127.0.0.1", origin: "http://localhost:3001", userAgent: "vitest" };

function makeActor(role: "ADMIN" | "EDITOR", id: string, twoFactorVerified = true): AuthenticatedActor {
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

function clientRecord(overrides: Partial<AdminClientRecord> = {}): AdminClientRecord {
  return {
    id: "cliente-1",
    name: "Cliente Teste",
    email: "cliente@juliapontes.test",
    phone: null,
    preferredLocale: "pt",
    kind: "FREE",
    activeEntitlementsCount: 0,
    creditBalance: 0,
    createdAt: NOW.toISOString(),
    ...overrides,
  };
}

const cipherStub = {
  encrypt: (value: string) => `enc:${value}`,
  decrypt: () => ok(""),
  generateOpaqueToken: () => "token-opaco-de-teste",
  sha256Hex: (value: string) => `sha:${value}`,
  hmacHex: () => "hmac",
} as unknown as SecretCipherPort;

function makeService(
  repo: Partial<AdminRepositoryPort>,
  extra: Partial<AdminServiceDeps> = {},
): AdminService {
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
    ...extra,
  };
  return new AdminService(deps);
}

describe("AdminService — clientes: alunos e gratuitos (item 6 do PO)", () => {
  it("listClients exige clients:manage (EDITOR → 403; ADMIN sem 2FA → 403 TWO_FACTOR_REQUIRED)", async () => {
    const repo: Partial<AdminRepositoryPort> = {
      listClients: async () => ({ items: [clientRecord()], total: 1, page: 1, pageSize: 20 }),
    };
    const service = makeService(repo);

    const editor = await service.listClients(makeActor("EDITOR", "editor-1"), {});
    expect(editor.ok).toBe(false);
    if (!editor.ok) expect(editor.error.httpStatus).toBe(403);

    const no2fa = await service.listClients(makeActor("ADMIN", "admin-1", false), {});
    expect(no2fa.ok).toBe(false);
    if (!no2fa.ok) {
      expect(no2fa.error.httpStatus).toBe(403);
      expect(no2fa.error.code).toBe("TWO_FACTOR_REQUIRED");
    }
  });

  it("listClients delega ao repositório e devolve a página paginada", async () => {
    let received: unknown = null;
    const page: AdminPagedResult<AdminClientRecord> = {
      items: [clientRecord({ kind: "STUDENT", activeEntitlementsCount: 1 })],
      total: 1,
      page: 2,
      pageSize: 10,
    };
    const service = makeService({
      listClients: async (query) => {
        received = query;
        return page;
      },
    });
    const res = await service.listClients(makeActor("ADMIN", "admin-1"), {
      search: "maria",
      type: "STUDENT",
      page: 2,
      pageSize: 10,
    });
    expect(received).toEqual({ search: "maria", type: "STUDENT", page: 2, pageSize: 10 });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual(page);
  });

  it("createClient rejeita CPF inválido (400) sem inserir o usuário", async () => {
    let inserted = false;
    const service = makeService({
      findUserIdByEmail: async () => null,
      insertClient: async () => {
        inserted = true;
        return clientRecord();
      },
    });
    const res = await service.createClient(
      makeActor("ADMIN", "admin-1"),
      { name: "Cliente X", email: "x@juliapontes.test", cpf: "111.111.111-11", locale: "pt" },
      CTX,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.httpStatus).toBe(400);
      expect(res.error.messageKey).toBe("auth.errors.cpfInvalid");
    }
    expect(inserted).toBe(false);
  });

  it("createClient recusa e-mail já cadastrado (409 emailTaken)", async () => {
    const service = makeService({ findUserIdByEmail: async () => "existente" });
    const res = await service.createClient(
      makeActor("ADMIN", "admin-1"),
      { name: "Cliente X", email: "Dup@Juliapontes.test", cpf: "529.982.247-25", locale: "pt" },
      CTX,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.httpStatus).toBe(409);
      expect(res.error.messageKey).toBe("adminStudio.clients.errors.emailTaken");
    }
  });

  it("createClient cria STUDENT sem senha, cifra o CPF, gera token de 24h, envia convite e audita CLIENT_CREATED", async () => {
    let insertInput: Record<string, unknown> | null = null;
    let tokenUserId: string | null = null;
    let tokenHash: string | null = null;
    let tokenExpiresAt: string | null = null;
    let auditAction: string | null = null;
    const sent: Array<{ toEmail: string; recipientName: string; resetUrl: string; locale: string }> = [];
    const emailProvider = {
      sendPasswordResetEmail: async (input: {
        readonly toEmail: string;
        readonly recipientName: string;
        readonly resetUrl: string;
        readonly locale: "pt" | "it";
      }) => {
        sent.push(input);
        return ok(undefined);
      },
    } as unknown as EmailProviderPort;

    const created = clientRecord({
      id: "novo-cliente",
      name: "Maria Cliente",
      email: "maria@juliapontes.test",
      phone: "+55 (11) 99999-0000",
    });
    const service = makeService(
      {
        findUserIdByEmail: async () => null,
        insertClient: async (input) => {
          insertInput = input as unknown as Record<string, unknown>;
          return created;
        },
        createPasswordResetToken: async (input) => {
          tokenUserId = input.userId;
          tokenHash = input.tokenHash;
          tokenExpiresAt = input.expiresAt.toISOString();
        },
        appendAuditLog: async (entry) => {
          auditAction = entry.action;
        },
      },
      { emailProvider, appUrl: "https://app.juliapontes.test/" },
    );

    const res = await service.createClient(
      makeActor("ADMIN", "admin-1"),
      {
        name: "  Maria Cliente ",
        email: "Maria@Juliapontes.test",
        phone: "+55 (11) 99999-0000",
        cpf: "529.982.247-25",
        locale: "pt",
      },
      CTX,
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual(created);

    expect(insertInput).not.toBeNull();
    expect(insertInput).toMatchObject({
      name: "Maria Cliente",
      email: "maria@juliapontes.test",
      phone: "+55 (11) 99999-0000",
      cpfCnpjEncrypted: "enc:52998224725",
      preferredLocale: "pt",
    });
    expect(tokenUserId).toBe("novo-cliente");
    expect(tokenHash).toBe("sha:token-opaco-de-teste");
    expect(tokenExpiresAt).toBe(new Date(NOW.getTime() + 24 * 60 * 60 * 1000).toISOString());
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      toEmail: "maria@juliapontes.test",
      recipientName: "Maria Cliente",
      resetUrl: "https://app.juliapontes.test/pt/redefinir-senha?token=token-opaco-de-teste",
      locale: "pt",
    });
    expect(auditAction).toBe("CLIENT_CREATED");
  });

  it("getClientDetail devolve 404 para id inválido ou cliente inexistente", async () => {
    let called = false;
    const service = makeService({
      getClientDetail: async () => {
        called = true;
        return null;
      },
    });

    const invalid = await service.getClientDetail(makeActor("ADMIN", "admin-1"), "nao-e-uuid", "pt");
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.error.httpStatus).toBe(404);
    expect(called).toBe(false);

    const missing = await service.getClientDetail(
      makeActor("ADMIN", "admin-1"),
      "01950600-0000-7000-8000-000000000001",
      "pt",
    );
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.httpStatus).toBe(404);
      expect(missing.error.messageKey).toBe("adminStudio.clients.errors.notFound");
    }
    expect(called).toBe(true);
  });

  it("getClientDetail devolve o detalhe com entitlements e pedidos", async () => {
    const detail: AdminClientDetailRecord = {
      ...clientRecord({ kind: "STUDENT", activeEntitlementsCount: 1 }),
      contactEmail: "contato@juliapontes.test",
      entitlements: [
        {
          id: "ent-1",
          productId: "prod-1",
          productTitle: "Curso de Italiano",
          cohortId: null,
          cohortName: null,
          sourceType: "MANUAL_GRANT",
          status: "ACTIVE",
          grantedAt: NOW.toISOString(),
          expiresAt: null,
        },
      ],
      orders: [],
    };
    const service = makeService({ getClientDetail: async () => detail });
    const res = await service.getClientDetail(
      makeActor("ADMIN", "admin-1"),
      "01950600-0000-7000-8000-000000000001",
      "pt",
    );
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual(detail);
  });
});
