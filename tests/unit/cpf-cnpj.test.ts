import { describe, expect, it } from "vitest";
import { formatCpf, isValidCpfOrCnpj, maskCpf, stripDocumentDigits } from "@/domain/billing/cpf-cnpj";

describe("CPF/CNPJ — formatação e máscara para certificados (item 8 do PO)", () => {
  it("formatCpf formata 11 dígitos como 000.000.000-00 e ignora pontuação prévia", () => {
    expect(formatCpf("52998224725")).toBe("529.982.247-25");
    expect(formatCpf("529.982.247-25")).toBe("529.982.247-25");
    expect(formatCpf("123")).toBe("123");
  });

  it("maskCpf mantém apenas os 2 últimos dígitos", () => {
    expect(maskCpf("52998224725")).toBe("***.***.***-25");
    expect(maskCpf("529.982.247-25")).toBe("***.***.***-25");
  });

  it("isValidCpfOrCnpj rejeita CPF com dígitos errados e aceita CPF/CNPJ válidos", () => {
    expect(isValidCpfOrCnpj("529.982.247-25")).toBe(true);
    expect(isValidCpfOrCnpj("52998224725")).toBe(true);
    expect(isValidCpfOrCnpj("123.456.789-00")).toBe(false);
    expect(stripDocumentDigits("529.982.247-25")).toBe("52998224725");
  });
});
