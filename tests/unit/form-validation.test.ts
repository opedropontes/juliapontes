import { describe, expect, it } from "vitest";
import { STRICT_EMAIL_HTML_PATTERN } from "@/components/ui/form-validation";

describe("Validação rigorosa de e-mail para HTML5 pattern (modo Unicode v)", () => {
  const regex = new RegExp(`^(?:${STRICT_EMAIL_HTML_PATTERN})$`, "v");

  it("aceita endereços de e-mail reais com domínio e TLD válidos", () => {
    expect(regex.test("nome@exemplo.com")).toBe(true);
    expect(regex.test("julia.pontes+curso@usp.br")).toBe(true);
    expect(regex.test("aluno_01@sub.dominio.it")).toBe(true);
    expect(regex.test("x@y.io")).toBe(true);
  });

  it("rejeita domínios sem TLD, pontos duplicados ou rótulos malformados", () => {
    expect(regex.test("fasdf@asd")).toBe(false);
    expect(regex.test("sdfa")).toBe(false);
    expect(regex.test("fasdf@asd.c")).toBe(false);
    expect(regex.test("fasdf@.com")).toBe(false);
    expect(regex.test("fasdf@-asd.com")).toBe(false);
    expect(regex.test("fasdf@asd-.com")).toBe(false);
    expect(regex.test("a..b@exemplo.com")).toBe(false);
    expect(regex.test("nome@exemplo..com")).toBe(false);
  });
});
