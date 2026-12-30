import { describe, expect, it, vi } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import type { AdminRepositoryPort } from "@/domain/ports/admin.ports";

const now = new Date("2026-12-29T12:00:00.000Z");

/**
 * Monta um ator autenticado sintético com o papel e o estado de 2FA desejados.
 *
 * @param role Papel RBAC do usuário.
 * @param twoFactorVerified `true` grava `twoFactorVerifiedAt` na sessão.
 * @returns Ator pronto para chamar métodos do `AdminService`.
 * @throws Nunca lança.
 * @example
 * const admin = actorOf("ADMIN", true);
 */
function actorOf(role: UserRole, twoFactorVerified: boolean): AuthenticatedActor {
  return {
    sessionId: "01950000-0000-7000-8000-000000000010",
    twoFactorEnabled: role === "ADMIN",
    twoFactorVerifiedAt: twoFactorVerified ? now : null,
    user: {
      id: "01950000-0000-7000-8000-000000000011",
      name: "Júlia Pontes",
      email: "julia@juliapontes.test",
      passwordHash: "hash",
      emailVerifiedAt: now,
      role,
      preferredLocale: "pt",
      phone: null,
      birthDate: null,
      guardianName: null,
      guardianEmail: null,
      guardianConsentAt: null,
      acceptedTermsAt: now,
      marketingConsentAt: null,
      anonymizedAt: null,
      createdAt: now,
      updatedAt: now,
    },
  };
}

/**
 * Cria um `AdminService` com repositório mockado devolvendo a contagem informada.
 *
 * @param count Total de mensagens não lidas que o repositório deve retornar.
 * @returns Serviço e espia do método `countUnreadContactMessages` do repositório.
 * @throws Nunca lança.
 * @example
 * const { service } = createService(4);
 */
function createService(count: number) {
  const countUnreadContactMessages = vi.fn().mockResolvedValue(count);
  const service = new AdminService({
    repo: { countUnreadContactMessages } as unknown as AdminRepositoryPort,
    storage: {} as never,
    optimizer: {} as never,
    stockMedia: {} as never,
    cipher: {} as never,
    clock: { now: () => now },
    envMediaKeys: {},
    resendConfigured: false,
  });
  return { service, countUnreadContactMessages };
}

describe("AdminService.countUnreadContactMessages — chip de não lidas do menu Mensagens (Fase B2, #122)", () => {
  it("retorna a contagem do repositório para ADMIN com 2FA verificada", async () => {
    const { service, countUnreadContactMessages } = createService(7);

    const res = await service.countUnreadContactMessages(actorOf("ADMIN", true));

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toBe(7);
    expect(countUnreadContactMessages).toHaveBeenCalledTimes(1);
  });

  it("permite EDITOR (admin:access_studio sem exigência de 2FA)", async () => {
    const { service } = createService(3);

    const res = await service.countUnreadContactMessages(actorOf("EDITOR", false));

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toBe(3);
  });

  it("bloqueia ADMIN sem 2FA verificada (TWO_FACTOR_REQUIRED) sem consultar o repositório", async () => {
    const { service, countUnreadContactMessages } = createService(5);

    const res = await service.countUnreadContactMessages(actorOf("ADMIN", false));

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe("TWO_FACTOR_REQUIRED");
    expect(countUnreadContactMessages).not.toHaveBeenCalled();
  });

  it("bloqueia STUDENT (FORBIDDEN) e ator ausente (UNAUTHORIZED) sem consultar o repositório", async () => {
    const { service, countUnreadContactMessages } = createService(1);

    const student = await service.countUnreadContactMessages(actorOf("STUDENT", false));
    expect(student.ok).toBe(false);
    if (!student.ok) expect(student.error.code).toBe("FORBIDDEN");

    const anonymous = await service.countUnreadContactMessages(null);
    expect(anonymous.ok).toBe(false);
    if (!anonymous.ok) expect(anonymous.error.code).toBe("UNAUTHORIZED");

    expect(countUnreadContactMessages).not.toHaveBeenCalled();
  });
});
