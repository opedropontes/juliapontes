import { describe, expect, it } from "vitest";
import {
  lgpdDeleteAccountSchema,
  loginWithPasswordSchema,
  registerUserSchema,
  verifyTotpSchema,
} from "@/application/contracts/identity.contracts";

describe("Contratos Schema-First do módulo identity (Zod strict)", () => {
  it("rejeita campos extras inesperados e termos não aceitos no cadastro", () => {
    const withRoleEscalation = registerUserSchema.safeParse({
      name: "Aluno Teste",
      email: "aluno@exemplo.com",
      password: "SenhaForte2026!",
      preferredLocale: "pt",
      acceptedTerms: true,
      role: "ADMIN", // Tentativa de escalonamento de privilégio via payload
    });
    expect(withRoleEscalation.success).toBe(false);

    const withoutTerms = registerUserSchema.safeParse({
      name: "Aluno Teste",
      email: "aluno@exemplo.com",
      password: "SenhaForte2026!",
      preferredLocale: "pt",
      acceptedTerms: false,
    });
    expect(withoutTerms.success).toBe(false);
  });

  it("valida payloads canônicos de login, 2FA e exclusão LGPD", () => {
    expect(
      loginWithPasswordSchema.safeParse({
        email: "aluno@exemplo.com",
        password: "x",
      }).success,
    ).toBe(true);

    expect(verifyTotpSchema.safeParse({ code: "123456" }).success).toBe(true);
    expect(verifyTotpSchema.safeParse({ code: "123" }).success).toBe(false);

    expect(
      lgpdDeleteAccountSchema.safeParse({
        confirmationPhrase: "EXCLUIR",
        currentPassword: "SenhaForte2026!",
      }).success,
    ).toBe(true);
  });
});
