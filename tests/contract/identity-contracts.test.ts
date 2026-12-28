import { describe, expect, it } from "vitest";
import {
  lgpdDeleteAccountSchema,
  loginWithPasswordSchema,
  registerUserSchema,
  updateProfileContractSchema,
  verifyTotpSchema,
} from "@/application/contracts/identity.contracts";

describe("Contratos Schema-First do módulo identity (Zod strict)", () => {
  it("rejeita campos extras inesperados e termos não aceitos no cadastro", () => {
    const withRoleEscalation = registerUserSchema.safeParse({
      name: "Aluno Teste",
      email: "aluno@exemplo.com",
      password: "SenhaForte2026!",
      preferredLocale: "pt",
      birthDate: "1990-05-10",
      acceptedTerms: true,
      role: "ADMIN", // Tentativa de escalonamento de privilégio via payload
    });
    expect(withRoleEscalation.success).toBe(false);

    const withoutTerms = registerUserSchema.safeParse({
      name: "Aluno Teste",
      email: "aluno@exemplo.com",
      password: "SenhaForte2026!",
      preferredLocale: "pt",
      birthDate: "1990-05-10",
      acceptedTerms: false,
    });
    expect(withoutTerms.success).toBe(false);
  });

  it("exige data de nascimento válida e consentimento completo de responsável quando declarado (LGPD art. 14)", () => {
    const base = {
      name: "Aluno Teste",
      email: "aluno@exemplo.com",
      password: "SenhaForte2026!",
      preferredLocale: "pt",
      acceptedTerms: true,
      cpf: "529.982.247-25",
    };

    // Adulto: data válida dispensa dados de responsável.
    expect(registerUserSchema.safeParse({ ...base, birthDate: "1990-05-10" }).success).toBe(true);

    // CPF é obrigatório no cadastro (decisão do PO 28/12/2026) e precisa ser válido.
    expect(registerUserSchema.safeParse({ ...base, birthDate: "1990-05-10", cpf: undefined }).success).toBe(
      false,
    );
    expect(
      registerUserSchema.safeParse({ ...base, birthDate: "1990-05-10", cpf: "123.456.789-00" }).success,
    ).toBe(false);
    expect(
      registerUserSchema.safeParse({ ...base, birthDate: "1990-05-10", cpf: "52998224725" }).success,
    ).toBe(true);

    // Sem data ou data impossível/formato inválido → rejeita.
    expect(registerUserSchema.safeParse(base).success).toBe(false);
    expect(registerUserSchema.safeParse({ ...base, birthDate: "2026-02-31" }).success).toBe(false);
    expect(registerUserSchema.safeParse({ ...base, birthDate: "27/12/1990" }).success).toBe(false);

    // Menor: consentimento + nome + e-mail do responsável completos.
    expect(
      registerUserSchema.safeParse({
        ...base,
        birthDate: "2012-01-15",
        guardianConsent: true,
        guardianName: "Maria Souza",
        guardianEmail: "maria@exemplo.com",
      }).success,
    ).toBe(true);

    // Qualquer campo de responsável incompleto → rejeita (nunca consentimento parcial).
    expect(
      registerUserSchema.safeParse({ ...base, birthDate: "2012-01-15", guardianConsent: true })
        .success,
    ).toBe(false);
    expect(
      registerUserSchema.safeParse({ ...base, birthDate: "2012-01-15", guardianName: "Maria Souza" })
        .success,
    ).toBe(false);
    expect(
      registerUserSchema.safeParse({
        ...base,
        birthDate: "2012-01-15",
        guardianConsent: true,
        guardianName: "Maria Souza",
      }).success,
    ).toBe(false);
    expect(
      registerUserSchema.safeParse({
        ...base,
        birthDate: "2012-01-15",
        guardianConsent: false,
        guardianName: "Maria Souza",
        guardianEmail: "maria@exemplo.com",
      }).success,
    ).toBe(false);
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


describe("Contrato do perfil de contato — PATCH /api/account/profile (item 7 do PO)", () => {
  it("aceita nome + contactEmail + phone; aceita null/ausente e rejeita inválidos/chaves extras", () => {
    expect(
      updateProfileContractSchema.safeParse({
        name: "Ana Souza",
        contactEmail: "contato@ana.com",
        phone: "+55 11 99999-0000",
      }).success,
    ).toBe(true);
    expect(updateProfileContractSchema.safeParse({ name: "Ana Souza" }).success).toBe(true);
    expect(
      updateProfileContractSchema.safeParse({ name: "Ana Souza", contactEmail: null, phone: null }).success,
    ).toBe(true);

    expect(updateProfileContractSchema.safeParse({ name: "A" }).success).toBe(false);
    expect(updateProfileContractSchema.safeParse({ name: "Ana Souza", contactEmail: "invalido" }).success).toBe(
      false,
    );
    expect(updateProfileContractSchema.safeParse({ name: "Ana Souza", phone: "abc" }).success).toBe(false);
    expect(
      updateProfileContractSchema.safeParse({ name: "Ana Souza", role: "ADMIN" }).success,
    ).toBe(false);
  });
});
