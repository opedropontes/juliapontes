import { describe, expect, it } from "vitest";
import { contrastRatio, parseHex, relativeLuminance } from "@/domain/design/color";

/**
 * Utilitários de cor do tema configurável (ADR-0011 §4 — item 4 do PO): parsing de hex
 * `#RRGGBB`, luminância relativa WCAG 2.x e razão de contraste. Base dos testes de
 * contraste AA do `/admin/aparencia` e do cálculo exibido na tela.
 */
describe("design/color — parseHex, luminância e contraste WCAG", () => {
  it("parseHex aceita #RRGGBB (maiúsculo/minúsculo, com espaços) e rejeita formatos inválidos", () => {
    expect(parseHex("#1c1917")).toEqual({ r: 28, g: 25, b: 23 });
    expect(parseHex("  #FFFFFF  ")).toEqual({ r: 255, g: 255, b: 255 });
    for (const invalid of ["#fff", "1c1917", "#GGGGGG", "rgb(0,0,0)", "", "#1234567"]) {
      expect(parseHex(invalid), `deveria rejeitar ${JSON.stringify(invalid)}`).toBeNull();
    }
  });

  it("relativeLuminance segue a curva WCAG (preto = 0, branco = 1)", () => {
    expect(relativeLuminance({ r: 0, g: 0, b: 0 })).toBe(0);
    expect(relativeLuminance({ r: 255, g: 255, b: 255 })).toBeCloseTo(1, 5);
  });

  it("contrastRatio(#000000, #ffffff) ≈ 21 e o par do design system atual passa AA (≥ 4.5)", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#000000", "#000000")).toBeCloseTo(1, 5);
    // Texto primário do tema claro (tokens.css): #1C1917 sobre #F6F2EA.
    expect(contrastRatio("#1C1917", "#F6F2EA")).toBeGreaterThanOrEqual(4.5);
    // Ordem dos argumentos é irrelevante para a razão.
    expect(contrastRatio("#F6F2EA", "#1C1917")).toBe(contrastRatio("#1C1917", "#F6F2EA"));
  });

  it("contrastRatio devolve null quando alguma cor é inválida", () => {
    expect(contrastRatio("#12345", "#ffffff")).toBeNull();
    expect(contrastRatio("#000000", "not-a-color")).toBeNull();
  });
});
