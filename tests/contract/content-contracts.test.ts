import { describe, expect, it } from "vitest";
import {
  contactFormSchema,
  cookieConsentInputSchema,
  editorialBlockSchema,
} from "@/application/contracts/content.contracts";

describe("Contratos Schema-First do módulo content (Zod strict)", () => {
  it("valida decisão de consentimento e rejeita campos desconhecidos", () => {
    expect(
      cookieConsentInputSchema.safeParse({
        locale: "pt",
        externalMedia: false,
        analytics: false,
        marketing: false,
      }).success,
    ).toBe(true);

    expect(
      cookieConsentInputSchema.safeParse({
        locale: "pt",
        externalMedia: true,
        unexpectedField: true,
      }).success,
    ).toBe(false);
  });

  it("valida blocos editoriais seguros e rejeita tipos de HTML arbitrário", () => {
    expect(
      editorialBlockSchema.safeParse({
        type: "paragraph",
        text: "Texto didático seguro",
        marginalNote: { label: "Nota", text: "Explicação gramatical" },
      }).success,
    ).toBe(true);

    expect(
      editorialBlockSchema.safeParse({
        type: "rawHtml",
        html: "<script>alert(1)</script>",
      }).success,
    ).toBe(false);
  });

  it("valida formulário de contato na fronteira", () => {
    expect(
      contactFormSchema.safeParse({
        name: "Carla Mendes",
        email: "carla@exemplo.com",
        locale: "pt",
        subject: "Turma A1 online",
        message: "Olá Júlia, quando abre a próxima turma de italiano?",
      }).success,
    ).toBe(true);

    expect(
      contactFormSchema.safeParse({
        name: "A",
        email: "invalido",
        subject: "Oi",
        message: "Curta",
      }).success,
    ).toBe(false);
  });
});
